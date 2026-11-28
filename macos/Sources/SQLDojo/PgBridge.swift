import Foundation
import WebKit

/// 두 세션 콘솔의 Mac 쪽 절반.
/// 앱 안의 PostgreSQL(PGlite)은 접속이 하나뿐이라 락 대기나 데드락을 보여 줄 수 없습니다.
/// 그래서 Docker의 진짜 PostgreSQL 컨테이너(pg-dojo)에 psql 프로세스를 세션마다 하나씩 붙여 줍니다.
///
/// 화면(app/twin.js)이 보내는 요청: { type: "pg", id, op, … }
///   status · launchDocker · start · stop · open(session) · send(session, sql, n) · shell(cmd)
/// 화면으로 돌려주는 것: window.__dojoPg({ id, ok, … })  또는  { event: "out" | "exit", session, chunk }
///
/// 안전장치: 실행하는 것은 docker 뿐이고, 컨테이너 이름은 pg-dojo, 이미지는 postgres:18 로 고정합니다.
/// shell 요청은 셸을 거치지 않고, 허용한 docker 하위 명령만 인자 목록으로 실행합니다.
final class PgBridge: @unchecked Sendable {
    static let container = "pg-dojo"
    static let image = "postgres:18"

    weak var webView: WKWebView?
    private let queue = DispatchQueue(label: "dojo.pg", attributes: .concurrent)
    private let lock = NSLock()
    private var sessions: [String: (process: Process, input: FileHandle)] = [:]
    private var createdContainer = false   // 이 앱이 만든 컨테이너인지 (종료할 때 지웁니다)

    private lazy var dockerPath: String? = {
        let candidates = [
            "/usr/local/bin/docker", "/opt/homebrew/bin/docker",
            NSHomeDirectory() + "/.docker/bin/docker",
            "/Applications/Docker.app/Contents/Resources/bin/docker",
        ]
        return candidates.first { FileManager.default.isExecutableFile(atPath: $0) }
    }()

    private var environment: [String: String] {
        var env = ProcessInfo.processInfo.environment
        let extra = ["/usr/local/bin", "/opt/homebrew/bin", NSHomeDirectory() + "/.docker/bin", "/Applications/Docker.app/Contents/Resources/bin"]
        env["PATH"] = (extra + [env["PATH"] ?? "/usr/bin:/bin:/usr/sbin:/sbin"]).joined(separator: ":")
        return env
    }

    // MARK: 요청 처리

    func handle(_ body: [String: Any]) {
        let id = body["id"] as? Int ?? 0
        let op = body["op"] as? String ?? ""
        queue.async { [weak self] in
            guard let self else { return }
            var reply: [String: Any] = ["id": id]
            switch op {
            case "status": reply.merge(self.status()) { _, new in new }
            case "launchDocker": reply["ok"] = self.launchDocker()
            case "start": reply.merge(self.start()) { _, new in new }
            case "stop": reply.merge(self.stop()) { _, new in new }
            case "open": reply.merge(self.open(body["session"] as? String ?? "")) { _, new in new }
            case "send": reply["ok"] = self.send(body["session"] as? String ?? "", sql: body["sql"] as? String ?? "", marker: body["n"] as? Int ?? 0)
            case "shell": reply.merge(self.shell(body["cmd"] as? String ?? "")) { _, new in new }
            default: reply["ok"] = false; reply["error"] = "unknown op"
            }
            self.emit(reply)
        }
    }

    private func emit(_ payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload), let json = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript("window.__dojoPg && window.__dojoPg(\(json))")
        }
    }

    // MARK: docker 실행

    private func docker(_ arguments: [String], timeout: TimeInterval = 30) -> (code: Int32, out: String) {
        guard let path = dockerPath else { return (127, "docker 명령을 찾지 못했습니다.") }
        let process = Process()
        process.executableURL = URL(fileURLWithPath: path)
        process.arguments = arguments
        process.environment = environment
        let pipe = Pipe()
        process.standardOutput = pipe
        process.standardError = pipe
        process.standardInput = FileHandle.nullDevice
        do { try process.run() } catch { return (126, error.localizedDescription) }
        let killer = DispatchWorkItem { if process.isRunning { process.terminate() } }
        DispatchQueue.global().asyncAfter(deadline: .now() + timeout, execute: killer)
        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        killer.cancel()
        return (process.terminationStatus, String(data: data, encoding: .utf8) ?? "")
    }

    private func containerState() -> String {
        let r = docker(["ps", "-a", "--filter", "name=^\(Self.container)$", "--format", "{{.State}}"], timeout: 10)
        return r.code == 0 ? r.out.trimmingCharacters(in: .whitespacesAndNewlines) : ""
    }

    private func status() -> [String: Any] {
        guard dockerPath != nil else { return ["ok": true, "installed": false, "daemon": false, "container": "", "image": false] }
        let daemon = docker(["info", "--format", "{{.ServerVersion}}"], timeout: 8).code == 0
        guard daemon else { return ["ok": true, "installed": true, "daemon": false, "container": "", "image": false] }
        let image = docker(["image", "inspect", Self.image, "--format", "{{.Id}}"], timeout: 10).code == 0
        return ["ok": true, "installed": true, "daemon": true, "container": containerState(), "image": image]
    }

    private func launchDocker() -> Bool {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/open")
        process.arguments = ["-g", "-a", "Docker"]
        do { try process.run(); process.waitUntilExit(); return process.terminationStatus == 0 } catch { return false }
    }

    /// 컨테이너를 띄우고(없으면 만들고) 접속을 받을 때까지 기다립니다.
    private func start() -> [String: Any] {
        closeSessions()
        var created = false
        switch containerState() {
        case "running": break
        case "":
            let r = docker(["run", "--name", Self.container, "-e", "POSTGRES_PASSWORD=dojo", "-d", Self.image], timeout: 600)
            if r.code != 0 { return ["ok": false, "error": r.out] }
            created = true
            createdContainer = true
        default:
            let r = docker(["start", Self.container], timeout: 30)
            if r.code != 0 { return ["ok": false, "error": r.out] }
        }
        // 처음 만든 컨테이너는 초기화용 임시 서버가 한 번 떴다가 내려갑니다. 진짜 서버가 뜬 뒤에 접속해야 끊기지 않습니다.
        let deadline = Date().addingTimeInterval(60)
        while Date() < deadline {
            let logs = docker(["logs", Self.container], timeout: 10).out
            let ready = logs.components(separatedBy: "database system is ready to accept connections").count - 1
            if ready >= (created ? 2 : 1), docker(["exec", Self.container, "psql", "-U", "postgres", "-Atc", "select 1"], timeout: 10).code == 0 {
                return ["ok": true, "created": created]
            }
            Thread.sleep(forTimeInterval: 0.3)
        }
        return ["ok": false, "error": "PostgreSQL이 60초 안에 준비되지 않았습니다."]
    }

    private func stop() -> [String: Any] {
        closeSessions()
        let r = docker(["rm", "-fv", Self.container], timeout: 30)
        createdContainer = false
        return ["ok": r.code == 0 || containerState().isEmpty, "out": r.out]
    }

    // MARK: psql 세션

    private func open(_ name: String) -> [String: Any] {
        guard ["A", "B"].contains(name) else { return ["ok": false, "error": "bad session"] }
        guard let path = dockerPath else { return ["ok": false, "error": "docker 명령을 찾지 못했습니다."] }
        lock.lock()
        if let old = sessions.removeValue(forKey: name) { old.process.terminate() }
        lock.unlock()

        let process = Process()
        process.executableURL = URL(fileURLWithPath: path)
        process.arguments = ["exec", "-i", Self.container, "psql", "-U", "postgres", "-X"]
        process.environment = environment
        let input = Pipe(), output = Pipe()
        process.standardInput = input
        process.standardOutput = output
        process.standardError = output
        output.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            guard !data.isEmpty, let text = String(data: data, encoding: .utf8) else { return }
            self?.emit(["event": "out", "session": name, "chunk": text])
        }
        process.terminationHandler = { [weak self] _ in
            output.fileHandleForReading.readabilityHandler = nil
            self?.emit(["event": "exit", "session": name])
        }
        do { try process.run() } catch { return ["ok": false, "error": error.localizedDescription] }
        lock.lock()
        sessions[name] = (process, input.fileHandleForWriting)
        lock.unlock()
        return ["ok": true]
    }

    /// SQL을 세션의 psql에 보냅니다. 끝나면 psql이 표식 한 줄을 찍으므로, 화면은 그 줄이 오기 전까지를 "대기 중"으로 봅니다.
    private func send(_ name: String, sql: String, marker: Int) -> Bool {
        lock.lock()
        let session = sessions[name]
        lock.unlock()
        guard let session, session.process.isRunning else { return false }
        let text = sql + "\n\\echo __DOJO_DONE_\(marker)__\n"
        do { try session.input.write(contentsOf: Data(text.utf8)); return true } catch { return false }
    }

    private func closeSessions() {
        lock.lock()
        let all = sessions
        sessions.removeAll()
        lock.unlock()
        for (_, s) in all {
            try? s.input.close()
            if s.process.isRunning { s.process.terminate() }
        }
    }

    /// 앱이 끝날 때: 세션을 닫고, 이 앱이 만든 연습용 컨테이너는 남기지 않습니다.
    func shutdown() {
        closeSessions()
        guard createdContainer, let path = dockerPath else { return }
        createdContainer = false
        let process = Process()
        process.executableURL = URL(fileURLWithPath: path)
        process.arguments = ["rm", "-fv", Self.container]
        process.environment = environment
        process.standardOutput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        try? process.run()
        process.waitUntilExit()
    }

    // MARK: 레슨의 셸 단계 (docker kill / start / logs / exec …)

    /// 큰따옴표로 묶인 인자를 지원하는 최소한의 분해. 셸 문법(파이프, 변수, 리다이렉션)은 지원하지 않습니다.
    static func tokenize(_ command: String) -> [String]? {
        var args: [String] = []
        var current = ""
        var quoted = false, started = false
        for ch in command {
            if ch == "\"" { quoted.toggle(); started = true; continue }
            if !quoted, ch == " " || ch == "\t" {
                if started { args.append(current); current = ""; started = false }
                continue
            }
            if !quoted, "|&;<>$`\\".contains(ch) { return nil }
            current.append(ch)
            started = true
        }
        if quoted { return nil }
        if started { args.append(current) }
        return args
    }

    static func allowed(_ args: [String]) -> Bool {
        guard args.count >= 3, args[0] == "docker" else { return false }
        let rest = Array(args.dropFirst(2))
        switch args[1] {
        case "kill", "start": return rest == [container]
        case "rm": return rest.last == container && rest.dropLast().allSatisfy { ["-f", "-v", "-fv", "-vf"].contains($0) }
        case "logs":
            guard rest.last == container else { return false }
            let flags = Array(rest.dropLast())
            return flags.isEmpty || (flags.count == 2 && flags[0] == "--tail" && Int(flags[1]) != nil)
        case "exec":
            // 컨테이너 안에서 도는 명령만: docker exec pg-dojo <명령> …  (대화형 -it 는 세션이 대신합니다)
            guard rest.first == container, rest.count >= 2 else { return false }
            return ["psql", "pg_dump", "pg_restore", "pg_basebackup", "pg_isready", "ls"].contains(rest[1])
        default: return false
        }
    }

    private func shell(_ command: String) -> [String: Any] {
        guard let args = Self.tokenize(command.trimmingCharacters(in: .whitespaces)), Self.allowed(args) else {
            return ["ok": false, "error": "이 명령은 앱 안에서 실행하지 않습니다. 터미널에서 직접 실행하세요."]
        }
        if args[1] == "kill" || args[1] == "rm" { closeSessions() }
        let r = docker(Array(args.dropFirst()), timeout: 120)
        return ["ok": true, "code": Int(r.code), "out": r.out]
    }
}
