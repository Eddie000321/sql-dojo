import Foundation

/// 앱 안에서만 쓰는 아주 작은 HTTP 서버.
/// - 127.0.0.1 에만 열립니다(다른 기기에서 접속할 수 없음).
/// - 앱 번들 안의 웹 파일을 읽기 전용으로 제공하고, 학습 진도 파일 하나만 읽고 씁니다.
/// sql-dojo/server.py 와 같은 규칙을 따릅니다.
final class LocalServer: @unchecked Sendable {
    enum StartError: Error { case cannotListen }

    let webRoot: URL
    let progressDir: URL
    private(set) var port: UInt16 = 0

    private var listenFD: Int32 = -1
    private let fileLock = NSLock()
    private let maxBody = 8 * 1024 * 1024
    private let rootPath: String

    init(webRoot: URL, progressDir: URL) {
        self.webRoot = webRoot
        self.progressDir = progressDir
        self.rootPath = webRoot.resolvingSymlinksInPath().path
    }

    /// 원하는 포트가 이미 쓰이고 있으면 빈 포트를 하나 받습니다.
    func start(preferredPort: UInt16) throws {
        for candidate in [preferredPort, 0] {
            let fd = socket(AF_INET, SOCK_STREAM, 0)
            guard fd >= 0 else { continue }
            var yes: Int32 = 1
            setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &yes, socklen_t(MemoryLayout<Int32>.size))

            var addr = sockaddr_in()
            addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
            addr.sin_family = sa_family_t(AF_INET)
            addr.sin_port = candidate.bigEndian
            addr.sin_addr = in_addr(s_addr: inet_addr("127.0.0.1"))
            let bound = withUnsafePointer(to: &addr) {
                $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) }
            }
            guard bound == 0, listen(fd, 64) == 0 else { close(fd); continue }

            var actual = sockaddr_in()
            var length = socklen_t(MemoryLayout<sockaddr_in>.size)
            _ = withUnsafeMutablePointer(to: &actual) {
                $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { getsockname(fd, $0, &length) }
            }
            port = UInt16(bigEndian: actual.sin_port)
            listenFD = fd
            break
        }
        guard listenFD >= 0 else { throw StartError.cannotListen }
        let fd = listenFD
        Thread.detachNewThread { [weak self] in
            while true {
                let client = accept(fd, nil, nil)
                if client < 0 {
                    if errno == EINTR { continue }
                    return
                }
                DispatchQueue.global(qos: .userInitiated).async { self?.serve(client) }
            }
        }
    }

    // MARK: - 요청 하나 처리

    private struct Request {
        var method: String
        var path: String
        var headers: [String: String]
        var body: Data
    }

    private func serve(_ fd: Int32) {
        defer { close(fd) }
        var yes: Int32 = 1
        setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &yes, socklen_t(MemoryLayout<Int32>.size))
        var timeout = timeval(tv_sec: 15, tv_usec: 0)
        setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &timeout, socklen_t(MemoryLayout<timeval>.size))
        setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &timeout, socklen_t(MemoryLayout<timeval>.size))

        guard let request = readRequest(fd) else { return }
        let head = request.method == "HEAD"

        // 다른 사이트가 이름만 바꿔 이 서버를 호출하는 것을 막습니다.
        let allowedHosts: Set<String> = ["127.0.0.1:\(port)", "localhost:\(port)"]
        guard let host = request.headers["host"], allowedHosts.contains(host) else {
            return send(fd, status: 403, text: "forbidden")
        }

        switch (request.method, request.path) {
        case ("GET", "/api/progress"):
            getProgress(fd)
        case ("PUT", "/api/progress"):
            if let origin = request.headers["origin"],
               !allowedHosts.contains(origin.components(separatedBy: "://").last ?? "") {
                return send(fd, status: 403, text: "forbidden")
            }
            putProgress(fd, body: request.body)
        case ("GET", _), ("HEAD", _):
            if request.path.hasPrefix("/api/") { return send(fd, status: 404, text: "not found", head: head) }
            sendFile(fd, path: request.path, head: head)
        default:
            send(fd, status: 405, text: "method not allowed")
        }
    }

    private func readRequest(_ fd: Int32) -> Request? {
        var buffer = Data()
        let separator = Data([13, 10, 13, 10])
        var headEnd: Range<Data.Index>?
        while headEnd == nil {
            guard buffer.count < 64 * 1024, let chunk = receive(fd) else { return nil }
            buffer.append(chunk)
            headEnd = buffer.range(of: separator)
        }
        guard let range = headEnd, let head = String(data: buffer.subdata(in: 0..<range.lowerBound), encoding: .utf8) else {
            send(fd, status: 400, text: "bad request")
            return nil
        }
        var lines = head.components(separatedBy: "\r\n")
        let parts = lines.removeFirst().split(separator: " ")
        guard parts.count == 3 else {
            send(fd, status: 400, text: "bad request")
            return nil
        }
        var headers: [String: String] = [:]
        for line in lines {
            guard let colon = line.firstIndex(of: ":") else { continue }
            headers[line[..<colon].lowercased()] = line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)
        }
        let length = Int(headers["content-length"] ?? "0") ?? 0
        guard length >= 0, length <= maxBody else {
            sendJSON(fd, status: 413, object: ["error": "bad size"])
            return nil
        }
        var body = buffer.subdata(in: range.upperBound..<buffer.count)
        while body.count < length {
            guard let chunk = receive(fd) else { return nil }
            body.append(chunk)
        }
        let target = String(parts[1])
        let path = target.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false).first.map(String.init) ?? "/"
        return Request(method: String(parts[0]), path: path, headers: headers, body: body)
    }

    // MARK: - 정적 파일

    private static let mimeTypes: [String: String] = [
        "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "mjs": "text/javascript; charset=utf-8",
        "css": "text/css; charset=utf-8", "json": "application/json; charset=utf-8", "wasm": "application/wasm",
        "svg": "image/svg+xml", "png": "image/png", "ico": "image/x-icon", "txt": "text/plain; charset=utf-8",
        "map": "application/json", "gz": "application/gzip", "data": "application/octet-stream",
    ]

    private func sendFile(_ fd: Int32, path: String, head: Bool) {
        guard let decoded = path.removingPercentEncoding, !decoded.contains("\0") else {
            return send(fd, status: 400, text: "bad request", head: head)
        }
        let parts = decoded.split(separator: "/", omittingEmptySubsequences: true).map(String.init)
        // 상위 폴더로 나가는 경로와 숨김 파일은 주지 않습니다.
        guard !parts.contains(where: { $0.hasPrefix(".") }) else { return send(fd, status: 404, text: "not found", head: head) }
        var url = webRoot
        for part in parts { url.appendPathComponent(part) }
        var isDirectory: ObjCBool = false
        guard FileManager.default.fileExists(atPath: url.path, isDirectory: &isDirectory) else {
            return send(fd, status: 404, text: "not found", head: head)
        }
        if isDirectory.boolValue { url.appendPathComponent("index.html") }
        let resolved = url.resolvingSymlinksInPath().path
        guard resolved == rootPath || resolved.hasPrefix(rootPath + "/"),
              let data = try? Data(contentsOf: url, options: .mappedIfSafe) else {
            return send(fd, status: 404, text: "not found", head: head)
        }
        let type = Self.mimeTypes[url.pathExtension.lowercased()] ?? "application/octet-stream"
        send(fd, status: 200, headers: [("Content-Type", type)], body: data, head: head)
    }

    // MARK: - 학습 진도

    private var progressFile: URL { progressDir.appendingPathComponent("progress.json") }
    private var previousFile: URL { progressDir.appendingPathComponent("progress.previous.json") }

    private func getProgress(_ fd: Int32) {
        fileLock.lock()
        let data = try? Data(contentsOf: progressFile)
        fileLock.unlock()
        guard let data else { return sendJSON(fd, status: 404, object: ["error": "no progress yet"]) }
        guard (try? JSONSerialization.jsonObject(with: data)) is [String: Any] else {
            return sendJSON(fd, status: 500, object: ["error": "progress file unreadable"])
        }
        send(fd, status: 200, headers: [("Content-Type", "application/json; charset=utf-8"), ("X-Dojo", "1")], body: data)
    }

    private func putProgress(_ fd: Int32, body: Data) {
        guard !body.isEmpty else { return sendJSON(fd, status: 413, object: ["error": "bad size"]) }
        guard let object = (try? JSONSerialization.jsonObject(with: body)) as? [String: Any],
              (object["version"] as? NSNumber)?.intValue == 1 else {
            return sendJSON(fd, status: 400, object: ["error": "invalid progress document"])
        }
        fileLock.lock()
        defer { fileLock.unlock() }
        do {
            try FileManager.default.createDirectory(at: progressDir, withIntermediateDirectories: true)
            let temp = progressDir.appendingPathComponent("progress.json.tmp")
            try body.write(to: temp)
            if FileManager.default.fileExists(atPath: progressFile.path) {
                _ = rename(progressFile.path, previousFile.path) // 직전 저장본을 한 벌 남겨 둡니다
            }
            guard rename(temp.path, progressFile.path) == 0 else { throw CocoaError(.fileWriteUnknown) }
            sendJSON(fd, status: 200, object: ["ok": true])
        } catch {
            sendJSON(fd, status: 500, object: ["error": "could not save progress"])
        }
    }

    // MARK: - 소켓 입출력

    private func receive(_ fd: Int32) -> Data? {
        var chunk = [UInt8](repeating: 0, count: 64 * 1024)
        while true {
            let count = recv(fd, &chunk, chunk.count, 0)
            if count > 0 { return Data(chunk[0..<count]) }
            if count < 0 && errno == EINTR { continue }
            return nil
        }
    }

    private static let statusText: [Int: String] = [
        200: "OK", 400: "Bad Request", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed",
        413: "Payload Too Large", 500: "Internal Server Error",
    ]

    private func sendJSON(_ fd: Int32, status: Int, object: [String: Any]) {
        let body = (try? JSONSerialization.data(withJSONObject: object)) ?? Data("{}".utf8)
        send(fd, status: status, headers: [("Content-Type", "application/json; charset=utf-8"), ("X-Dojo", "1")], body: body)
    }

    private func send(_ fd: Int32, status: Int, text: String, head: Bool = false) {
        send(fd, status: status, headers: [("Content-Type", "text/plain; charset=utf-8")], body: Data(text.utf8), head: head)
    }

    private func send(_ fd: Int32, status: Int, headers: [(String, String)], body: Data, head: Bool = false) {
        var lines = ["HTTP/1.1 \(status) \(Self.statusText[status] ?? "Status")"]
        for (name, value) in headers { lines.append("\(name): \(value)") }
        lines.append("Content-Length: \(body.count)")
        lines.append("Cache-Control: no-cache")
        lines.append("X-Content-Type-Options: nosniff")
        lines.append("Connection: close")
        write(fd, Data((lines.joined(separator: "\r\n") + "\r\n\r\n").utf8))
        if !head { write(fd, body) }
    }

    private func write(_ fd: Int32, _ data: Data) {
        guard !data.isEmpty else { return }
        data.withUnsafeBytes { (raw: UnsafeRawBufferPointer) in
            guard let base = raw.baseAddress else { return }
            var offset = 0
            while offset < raw.count {
                let sent = Darwin.send(fd, base + offset, raw.count - offset, 0)
                if sent > 0 { offset += sent } else if sent < 0 && errno == EINTR { continue } else { return }
            }
        }
    }
}
