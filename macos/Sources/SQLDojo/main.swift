import AppKit
import WebKit

// SQL Dojo — Mac 앱 껍데기.
// 번들 안의 웹 파일(Contents/Resources/web)을 앱 안의 로컬 서버로 띄우고 WKWebView 로 보여 줍니다.
// 학습 진도는 ~/Library/Application Support/SQL Dojo/progress.json 에 저장됩니다.

// MARK: - 실행 옵션 (개발·검증용. 평소에는 아무 옵션 없이 실행됩니다)

struct Options {
    var selfTest: URL?      // --selftest <결과.json>  : 앱 안에서 점검 스크립트를 돌리고 결과를 쓴 뒤 종료
    var script: URL?        // --script <파일.js>      : 기본 점검 대신 실행할 스크립트(함수 본문)
    var snapshot: URL?      // --snapshot <그림.png>   : 화면을 그림으로 저장한 뒤 종료
    var route: String?      // --route "#/review"      : 처음 열 화면
    var dataDir: URL?       // --data-dir <폴더>       : 진도를 저장할 폴더
    var webRoot: URL?       // --web-root <폴더>       : 번들 대신 이 폴더의 웹 파일 사용
    var port: UInt16?       // --port <번호>           : 내부 서버 포트 (기본 4456, 점검 실행은 빈 포트)
    var size = NSSize(width: 1280, height: 860)
    var quitTest = false    // --quit-test             : 점검 스크립트 뒤에 일반 종료 절차(진도 마저 저장)를 그대로 밟음

    var isTestRun: Bool { selfTest != nil || snapshot != nil || script != nil }

    static func parse(_ arguments: [String]) -> Options {
        var options = Options()
        var index = 1
        func next() -> String? {
            index += 1
            return index < arguments.count ? arguments[index] : nil
        }
        while index < arguments.count {
            switch arguments[index] {
            case "--selftest": if let v = next() { options.selfTest = URL(fileURLWithPath: v) }
            case "--script": if let v = next() { options.script = URL(fileURLWithPath: v) }
            case "--snapshot": if let v = next() { options.snapshot = URL(fileURLWithPath: v) }
            case "--route": options.route = next()
            case "--data-dir": if let v = next() { options.dataDir = URL(fileURLWithPath: v, isDirectory: true) }
            case "--web-root": if let v = next() { options.webRoot = URL(fileURLWithPath: v, isDirectory: true) }
            case "--quit-test": options.quitTest = true
            case "--port": if let v = next(), let p = UInt16(v) { options.port = p }
            case "--size":
                if let v = next() {
                    let parts = v.split(separator: "x").compactMap { Double($0) }
                    if parts.count == 2 { options.size = NSSize(width: parts[0], height: parts[1]) }
                }
            default: break
            }
            index += 1
        }
        return options
    }
}

// MARK: - 앱

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate {
    private let options: Options
    private var window: NSWindow!
    private var webView: WKWebView!
    private var server: LocalServer!
    private var baseURL: URL!
    private var dataDir: URL!
    private let pg = PgBridge()
    private var testStarted = false
    private var loadFailures = 0
    private var didFlush = false

    init(options: Options) {
        self.options = options
        super.init()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        // SQL 편집기에서 자동 수정·둥근 따옴표·긴 줄표로 바뀌면 쿼리가 깨집니다. 맞춤법 밑줄(영어 답안 칸)은 그대로 둡니다.
        UserDefaults.standard.register(defaults: [
            "WebAutomaticSpellingCorrectionEnabled": false,
            "WebAutomaticQuoteSubstitutionEnabled": false,
            "WebAutomaticDashSubstitutionEnabled": false,
            "WebAutomaticTextReplacementEnabled": false,
        ])

        let webRoot = options.webRoot ?? Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true)
        if options.isTestRun {
            // 점검 실행은 실제 학습 진도를 절대 건드리지 않습니다.
            dataDir = options.dataDir ?? FileManager.default.temporaryDirectory.appendingPathComponent("sql-dojo-selftest-\(ProcessInfo.processInfo.processIdentifier)", isDirectory: true)
        } else {
            dataDir = options.dataDir ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("SQL Dojo", isDirectory: true)
        }

        guard FileManager.default.fileExists(atPath: webRoot.appendingPathComponent("index.html").path) else {
            fatal("앱 안에서 학습 파일을 찾지 못했습니다.", detail: webRoot.path)
        }
        server = LocalServer(webRoot: webRoot, progressDir: dataDir)
        do {
            try server.start(preferredPort: options.port ?? (options.isTestRun ? 0 : 4456))
        } catch {
            fatal("앱 내부 서버를 시작하지 못했습니다.", detail: "127.0.0.1 에서 포트를 열 수 없습니다.")
        }
        baseURL = URL(string: "http://127.0.0.1:\(server.port)/")!

        buildMenu()
        buildWindow()
        loadHome()

        if options.isTestRun {
            window.orderFrontRegardless()
            DispatchQueue.main.asyncAfter(deadline: .now() + 240) { [weak self] in
                self?.finishTest(result: "{\"error\":\"timeout: 240초 안에 끝나지 않았습니다\"}", code: 3)
            }
        } else {
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }

    /// 종료 직전: 아직 파일로 보내지 않은 진도(저장 대기 0.8초)를 마저 저장합니다.
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        pg.shutdown()
        guard !options.isTestRun || options.quitTest, !didFlush, webView != nil, webView.url != nil else { return .terminateNow }
        didFlush = true
        var replied = false
        let reply = {
            guard !replied else { return }
            replied = true
            NSApp.reply(toApplicationShouldTerminate: true)
        }
        let js = """
        const m = await import('/app/store.js');
        if (m.store && m.store.pushTimer) { clearTimeout(m.store.pushTimer); m.store.pushTimer = null; await m.store.push(); }
        return true;
        """
        webView.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { _ in reply() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { reply() }
        return .terminateLater
    }

    private func fatal(_ message: String, detail: String) -> Never {
        if options.isTestRun {
            FileHandle.standardError.write(Data("\(message) \(detail)\n".utf8))
            exit(2)
        }
        let alert = NSAlert()
        alert.alertStyle = .critical
        alert.messageText = message
        alert.informativeText = detail
        alert.runModal()
        exit(1)
    }

    // MARK: 창과 웹 화면

    private func buildWindow() {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = options.isTestRun ? .nonPersistent() : .default()
        configuration.mediaTypesRequiringUserActionForPlayback = []
        let content = WKUserContentController()
        content.add(self, name: "dojo")
        // 웹 화면의 "인쇄" 버튼(window.print)을 Mac 인쇄 대화상자로 연결합니다.
        content.addUserScript(WKUserScript(
            source: "window.print = function () { window.webkit.messageHandlers.dojo.postMessage({ type: 'print' }); }; window.__dojoApp = { twin: true };",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        if options.isTestRun {
            content.addUserScript(WKUserScript(source: """
                window.__dojoErrors = [];
                window.addEventListener('error', (e) => window.__dojoErrors.push(String(e.message || e.error) + ' @' + (e.filename || '') + ':' + (e.lineno || '')));
                window.addEventListener('unhandledrejection', (e) => window.__dojoErrors.push('unhandledrejection: ' + String((e.reason && e.reason.message) || e.reason)));
                """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        configuration.userContentController = content

        webView = WKWebView(frame: NSRect(origin: .zero, size: options.size), configuration: configuration)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        pg.webView = webView
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsMagnification = false
        if #available(macOS 13.3, *) { webView.isInspectable = true }
        let zoom = UserDefaults.standard.double(forKey: "pageZoom")
        if zoom >= 0.5 && zoom <= 3 { webView.pageZoom = zoom }

        window = NSWindow(contentRect: NSRect(origin: .zero, size: options.size),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "SQL Dojo"
        window.minSize = NSSize(width: 720, height: 520)
        window.isReleasedWhenClosed = false
        window.tabbingMode = .disallowed
        window.contentView = webView
        window.center()
        if !options.isTestRun { window.setFrameAutosaveName("SQLDojoMainWindow") }
    }

    private func loadHome() {
        var url = baseURL!
        if let route = options.route, let withRoute = URL(string: baseURL.absoluteString + route) { url = withRoute }
        webView.load(URLRequest(url: url))
    }

    private func isOurPage(_ url: URL) -> Bool {
        guard url.scheme == "http", let host = url.host else { return false }
        return (host == "127.0.0.1" || host == "localhost") && url.port == Int(server.port)
    }

    // MARK: 메뉴

    private func buildMenu() {
        let main = NSMenu()
        func add(_ title: String, _ build: (NSMenu) -> Void) {
            let item = NSMenuItem()
            let menu = NSMenu(title: title)
            build(menu)
            item.submenu = menu
            main.addItem(item)
            if title == "윈도우" { NSApp.windowsMenu = menu }
        }
        func item(_ menu: NSMenu, _ title: String, _ action: Selector?, _ key: String = "", _ modifiers: NSEvent.ModifierFlags = .command, target: AnyObject? = nil, tag: Int = 0) {
            let entry = NSMenuItem(title: title, action: action, keyEquivalent: key)
            entry.keyEquivalentModifierMask = modifiers
            entry.target = target
            entry.tag = tag
            menu.addItem(entry)
        }

        add("SQL Dojo") { menu in
            item(menu, "SQL Dojo에 관하여", #selector(NSApplication.orderFrontStandardAboutPanel(_:)))
            menu.addItem(.separator())
            item(menu, "SQL Dojo 가리기", #selector(NSApplication.hide(_:)), "h")
            item(menu, "기타 가리기", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option])
            item(menu, "모두 보기", #selector(NSApplication.unhideAllApplications(_:)))
            menu.addItem(.separator())
            item(menu, "SQL Dojo 종료", #selector(NSApplication.terminate(_:)), "q")
        }
        add("파일") { menu in
            item(menu, "인쇄…", #selector(printPage(_:)), "p", target: self)
            item(menu, "진도 저장 폴더 열기", #selector(revealData(_:)), target: self)
            menu.addItem(.separator())
            item(menu, "창 닫기", #selector(NSWindow.performClose(_:)), "w")
        }
        add("편집") { menu in
            item(menu, "실행 취소", Selector(("undo:")), "z")
            item(menu, "실행 복귀", Selector(("redo:")), "z", [.command, .shift])
            menu.addItem(.separator())
            item(menu, "잘라내기", #selector(NSText.cut(_:)), "x")
            item(menu, "복사", #selector(NSText.copy(_:)), "c")
            item(menu, "붙여넣기", #selector(NSText.paste(_:)), "v")
            item(menu, "전체 선택", #selector(NSText.selectAll(_:)), "a")
        }
        add("보기") { menu in
            item(menu, "새로 고침", #selector(reloadPage(_:)), "r", target: self)
            menu.addItem(.separator())
            item(menu, "확대", #selector(zoom(_:)), "+", target: self, tag: 1)
            item(menu, "축소", #selector(zoom(_:)), "-", target: self, tag: -1)
            item(menu, "실제 크기", #selector(zoom(_:)), "0", target: self, tag: 0)
            menu.addItem(.separator())
            item(menu, "전체 화면", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])
        }
        add("이동") { menu in
            item(menu, "뒤로", #selector(goBack(_:)), "[", target: self)
            item(menu, "앞으로", #selector(goForward(_:)), "]", target: self)
            menu.addItem(.separator())
            for (index, entry) in [("홈", "#/"), ("플랜", "#/plan"), ("쉬운 문제", "#/easy"), ("스키마 지도", "#/schema"), ("복습", "#/review"), ("영어 드릴", "#/speak"), ("놀이터", "#/play"), ("학습법", "#/method"), ("실험실", "#/lab")].enumerated() {
                let menuItem = NSMenuItem(title: entry.0, action: #selector(go(_:)), keyEquivalent: "\(index + 1)")
                menuItem.target = self
                menuItem.representedObject = entry.1
                menu.addItem(menuItem)
            }
        }
        add("윈도우") { menu in
            item(menu, "최소화", #selector(NSWindow.performMiniaturize(_:)), "m")
            item(menu, "확대/축소", #selector(NSWindow.performZoom(_:)))
            menu.addItem(.separator())
            item(menu, "SQL Dojo 창 보기", #selector(showWindow(_:)), "0", [.command, .shift], target: self)
        }
        NSApp.mainMenu = main
    }

    @objc private func showWindow(_ sender: Any?) { window.makeKeyAndOrderFront(nil) }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { window.makeKeyAndOrderFront(nil) }
        return true
    }

    @objc private func reloadPage(_ sender: Any?) { webView.reload() }
    @objc private func goBack(_ sender: Any?) { webView.goBack() }
    @objc private func goForward(_ sender: Any?) { webView.goForward() }
    @objc private func go(_ sender: NSMenuItem) {
        guard let hash = sender.representedObject as? String else { return }
        webView.evaluateJavaScript("location.hash = '\(hash)'")
    }
    @objc private func zoom(_ sender: NSMenuItem) {
        let steps: [Double] = [0.75, 0.85, 1.0, 1.1, 1.25, 1.5, 1.75, 2.0]
        let current = Double(webView.pageZoom)
        var next = 1.0
        if sender.tag > 0 { next = steps.first(where: { $0 > current + 0.001 }) ?? steps.last! }
        if sender.tag < 0 { next = steps.last(where: { $0 < current - 0.001 }) ?? steps.first! }
        webView.pageZoom = next
        UserDefaults.standard.set(next, forKey: "pageZoom")
    }
    @objc private func revealData(_ sender: Any?) {
        try? FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
        NSWorkspace.shared.open(dataDir)
    }

    @objc private func printPage(_ sender: Any?) {
        let info = NSPrintInfo.shared.copy() as! NSPrintInfo
        info.horizontalPagination = .fit
        info.verticalPagination = .automatic
        info.isHorizontallyCentered = true
        info.isVerticallyCentered = false
        info.topMargin = 36
        info.bottomMargin = 36
        info.leftMargin = 36
        info.rightMargin = 36
        if options.isTestRun {
            try? FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
            info.jobDisposition = .save
            info.dictionary().setObject(dataDir.appendingPathComponent("print.pdf"), forKey: NSPrintInfo.AttributeKey.jobSavingURL as NSCopying)
        }
        let operation = webView.printOperation(with: info)
        operation.showsPrintPanel = !options.isTestRun
        operation.showsProgressPanel = !options.isTestRun
        operation.view?.frame = webView.bounds
        operation.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any] else { return }
        // 앱에 들어 있는 화면에서 온 요청만 받습니다.
        guard message.frameInfo.isMainFrame, let url = message.frameInfo.request.url, isOurPage(url) else { return }
        switch body["type"] as? String {
        case "print": printPage(nil)
        case "pg": pg.handle(body)
        default: break
        }
    }

    // MARK: 탐색

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if navigationAction.shouldPerformDownload { return decisionHandler(.download) }
        guard let url = navigationAction.request.url else { return decisionHandler(.cancel) }
        if isOurPage(url) || ["blob", "about", "data"].contains(url.scheme ?? "") { return decisionHandler(.allow) }
        // 바깥 링크(참고 자료)는 기본 브라우저에서 엽니다.
        if navigationAction.navigationType == .linkActivated, ["http", "https"].contains(url.scheme ?? "") { NSWorkspace.shared.open(url) }
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(navigationResponse.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, ["http", "https"].contains(url.scheme ?? ""), !isOurPage(url) { NSWorkspace.shared.open(url) }
        return nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loadFailures = 0
        guard options.isTestRun, !testStarted else { return }
        testStarted = true
        runTest()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { retryLoad(error) }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { retryLoad(error) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    private func retryLoad(_ error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }
        loadFailures += 1
        if loadFailures <= 3 {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in self?.loadHome() }
        } else if options.isTestRun {
            finishTest(result: "{\"error\":\"page failed to load\"}", code: 2)
        } else {
            let alert = NSAlert()
            alert.messageText = "화면을 불러오지 못했습니다."
            alert.informativeText = error.localizedDescription
            alert.addButton(withTitle: "다시 시도")
            alert.addButton(withTitle: "닫기")
            loadFailures = 0
            if alert.runModal() == .alertFirstButtonReturn { loadHome() }
        }
    }

    // MARK: 대화상자·파일·마이크

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        if options.isTestRun { return completionHandler() }
        let alert = NSAlert()
        alert.messageText = "SQL Dojo"
        alert.informativeText = message
        alert.addButton(withTitle: "확인")
        alert.beginSheetModal(for: window) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        if options.isTestRun { return completionHandler(true) }
        let alert = NSAlert()
        alert.messageText = "SQL Dojo"
        alert.informativeText = message
        alert.addButton(withTitle: "확인")
        alert.addButton(withTitle: "취소")
        alert.beginSheetModal(for: window) { response in completionHandler(response == .alertFirstButtonReturn) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        if options.isTestRun { return completionHandler(defaultText) }
        let alert = NSAlert()
        alert.messageText = "SQL Dojo"
        alert.informativeText = prompt
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24))
        field.stringValue = defaultText ?? ""
        alert.accessoryView = field
        alert.addButton(withTitle: "확인")
        alert.addButton(withTitle: "취소")
        alert.beginSheetModal(for: window) { response in completionHandler(response == .alertFirstButtonReturn ? field.stringValue : nil) }
    }

    /// "백업 불러오기"의 파일 선택
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: window) { response in completionHandler(response == .OK ? panel.urls : nil) }
    }

    /// 영어 답 녹음: 이 앱의 화면에서 요청한 마이크만 허용합니다. (처음 한 번은 macOS가 따로 묻습니다)
    @available(macOS 12.0, *)
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        let ours = (origin.host == "127.0.0.1" || origin.host == "localhost") && origin.port == Int(server.port)
        decisionHandler(ours && type == .microphone ? .grant : .deny)
    }

    // MARK: 내려받기 ("백업 내보내기")

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        if options.isTestRun {
            try? FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
            let target = dataDir.appendingPathComponent(suggestedFilename)
            try? FileManager.default.removeItem(at: target)
            return completionHandler(target)
        }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        panel.beginSheetModal(for: window) { response in
            guard response == .OK, let url = panel.url else { return completionHandler(nil) }
            try? FileManager.default.removeItem(at: url) // 저장 대화상자에서 "대치"를 고른 경우
            completionHandler(url)
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if (error as NSError).code == NSURLErrorCancelled { return }
        let alert = NSAlert()
        alert.messageText = "파일을 저장하지 못했습니다."
        alert.informativeText = error.localizedDescription
        alert.beginSheetModal(for: window)
    }

    // MARK: 점검 실행 (--selftest / --snapshot)

    private static let builtInSelfTest = """
    const out = { ua: navigator.userAgent, secure: window.isSecureContext };
    const { engine } = await import('/app/engine.js');
    const { TRACKS } = await import('/content/index.js');
    const started = performance.now();
    await engine.readyPromise;
    out.engine = { version: engine.status.version, bootMs: engine.status.bootMs, initMs: engine.status.initMs };
    let lessons = 0, problems = 0, pass = 0, slowest = 0, quiz = 0, cards = 0;
    const failed = [];
    for (const t of TRACKS) for (const L of t.lessons) {
      lessons++;
      cards += (L.cards || []).length;
      for (const p of L.problems) {
        if (p.kind) { quiz++; continue; } // 개념 문제는 SQL 채점 대상이 아님
        problems++;
        const s = performance.now();
        let r;
        try { r = await engine.grade(p, p.solution); } catch (e) { r = { pass: false, message: String(e) }; }
        slowest = Math.max(slowest, performance.now() - s);
        if (r.pass) pass++; else failed.push({ id: p.id, message: r.message || (r.error && r.error.message) || r.reason || 'unknown' });
      }
    }
    const { EASY_GROUPS } = await import('/content/easy.js');
    let easy = 0, easyPass = 0;
    for (const g of EASY_GROUPS) for (const p of g.problems) {
      easy++;
      let r;
      try { r = await engine.grade(p, p.solution); } catch (e) { r = { pass: false, message: String(e) }; }
      if (r.pass) easyPass++; else failed.push({ id: p.id, message: r.message || (r.error && r.error.message) || r.reason || 'unknown' });
    }
    out.grade = { tracks: TRACKS.length, lessons, problems, pass, quiz, cards, easy, easyPass, failed, slowestMs: Math.round(slowest), totalMs: Math.round(performance.now() - started) };
    const doc = { version: 1, updatedAt: new Date().toISOString(), selftest: true };
    const put = await fetch('api/progress', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(doc) });
    const get = await fetch('api/progress', { cache: 'no-store' });
    out.progress = { put: put.status, get: get.status, roundtrip: get.ok ? (await get.json()).selftest === true : false };
    out.features = {
      speech: 'speechSynthesis' in window,
      voices: 'speechSynthesis' in window ? speechSynthesis.getVoices().length : 0,
      getUserMedia: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
      mediaRecorder: typeof MediaRecorder !== 'undefined',
      clipboard: !!(navigator.clipboard && navigator.clipboard.writeText),
      printToMac: !/native code/.test(String(window.print)),
    };
    out.dom = { nav: document.querySelectorAll('#nav a').length, engineBadge: (document.getElementById('engine') || {}).textContent };
    out.errors = window.__dojoErrors || [];
    return JSON.stringify(out);
    """

    private func runTest() {
        let waitReady = "const { engine } = await import('/app/engine.js'); await engine.readyPromise; return '{\"ready\":true}';"
        var body = waitReady
        if let script = options.script {
            guard let text = try? String(contentsOf: script, encoding: .utf8) else { return finishTest(result: "{\"error\":\"script not readable\"}", code: 2) }
            body = text
        } else if options.selfTest != nil {
            body = Self.builtInSelfTest
        }
        webView.callAsyncJavaScript(body, arguments: [:], in: nil, in: .page) { [weak self] result in
            guard let self else { return }
            switch result {
            case .success(let value):
                let text = (value as? String) ?? String(describing: value)
                self.snapshotThenFinish(result: text, code: 0)
            case .failure(let error):
                let detail = (error as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? error.localizedDescription
                let escaped = detail.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"").replacingOccurrences(of: "\n", with: " ")
                self.snapshotThenFinish(result: "{\"error\":\"\(escaped)\"}", code: 1)
            }
        }
    }

    private func snapshotThenFinish(result: String, code: Int32) {
        guard let target = options.snapshot else { return finishTest(result: result, code: code) }
        // 화면이 마지막 상태로 그려질 시간을 조금 줍니다.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { [weak self] in
            guard let self else { return }
            self.webView.takeSnapshot(with: nil) { image, _ in
                if let tiff = image?.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff), let png = rep.representation(using: .png, properties: [:]) {
                    try? png.write(to: target)
                }
                self.finishTest(result: result, code: code)
            }
        }
    }

    private func finishTest(result: String, code: Int32) {
        if let out = options.selfTest { try? Data(result.utf8).write(to: out) } else { print(result) }
        if options.dataDir == nil { try? FileManager.default.removeItem(at: dataDir) }
        if options.quitTest { return NSApp.terminate(nil) }
        exit(code)
    }
}

MainActor.assumeIsolated {
    let options = Options.parse(CommandLine.arguments)
    let app = NSApplication.shared
    let delegate = AppDelegate(options: options)
    app.delegate = delegate
    app.setActivationPolicy(options.isTestRun ? .accessory : .regular)
    withExtendedLifetime(delegate) { app.run() }
}
