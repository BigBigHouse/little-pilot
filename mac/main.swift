import AppKit
import WebKit

enum PilotError: Error { case unavailable }

final class Engine {
    private let process = Process()
    private let input = Pipe()
    private let output = Pipe()
    private var buffer = Data()

    func start(at directory: URL) throws -> Bool {
        process.executableURL = Bundle.main.executableURL!.deletingLastPathComponent().appendingPathComponent("PilotEngine")
        process.arguments = [directory.path]
        process.standardInput = input
        process.standardOutput = output
        try process.run()
        return try read()["setup"] as? Bool == true
    }

    private func read() throws -> [String: Any] {
        while !buffer.contains(10) {
            let chunk = output.fileHandleForReading.availableData
            guard !chunk.isEmpty else { throw PilotError.unavailable }
            buffer.append(chunk)
        }
        let end = buffer.firstIndex(of: 10)!
        let line = Data(buffer[..<end])
        buffer.removeSubrange(...end)
        guard let result = try JSONSerialization.jsonObject(with: line) as? [String: Any] else {
            throw PilotError.unavailable
        }
        return result
    }

    func request(_ body: [String: Any]) throws -> [String: Any] {
        guard process.isRunning else { throw PilotError.unavailable }
        var line = try JSONSerialization.data(withJSONObject: body)
        line.append(10)
        try input.fileHandleForWriting.write(contentsOf: line)
        return try read()
    }

    func stop() {
        try? input.fileHandleForWriting.close()
    }
}

final class Pilot: NSObject, NSApplicationDelegate, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    private let engine = Engine()
    private let queue = DispatchQueue(label: "littlepilot.engine")
    private var window: NSWindow!
    private var web: WKWebView!
    private let check = CommandLine.arguments.contains("--check")

    func applicationDidFinishLaunching(_ notification: Notification) {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("小小飞行家")
        do {
            if try engine.start(at: dir) {
                guard !check, try createPIN() else { NSApp.terminate(nil); return }
            }
            let page = Bundle.main.url(forResource: "board", withExtension: "html")!
            let html = try String(contentsOf: page, encoding: .utf8)
            let config = WKWebViewConfiguration()
            config.websiteDataStore = .nonPersistent()
            config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "littlePilot")
            web = WKWebView(frame: .zero, configuration: config)
            web.navigationDelegate = self
            let screen = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1200, height: 850)
            let size = NSSize(width: min(1160, screen.width - 42), height: min(860, screen.height - 60))
            window = NSWindow(contentRect: NSRect(origin: .zero, size: size),
                              styleMask: [.titled, .closable, .miniaturizable, .resizable],
                              backing: .buffered, defer: false)
            window.title = "小小飞行家 · 海岛大冒险"
            window.contentMinSize = NSSize(width: 720, height: 560)
            window.collectionBehavior = [.fullScreenPrimary]
            window.isReleasedWhenClosed = false
            window.contentView = web
            window.center()
            web.loadHTMLString(html, baseURL: nil)
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
            if check {
                DispatchQueue.main.asyncAfter(deadline: .now() + 12) { exit(2) }
            }
        } catch {
            if check { exit(1) }
            let alert = NSAlert()
            alert.messageText = "没能打开飞行存档"
            alert.informativeText = "请家长检查游戏数据目录是否可用，然后重新打开小小飞行家。"
            alert.runModal()
            NSApp.terminate(nil)
        }
    }

    private func createPIN() throws -> Bool {
        let alert = NSAlert()
        alert.messageText = "请家长设置管理密码"
        let stack = NSStackView()
        stack.orientation = .vertical
        let first = NSSecureTextField()
        let second = NSSecureTextField()
        first.placeholderString = "输入 4 到 12 位数字"
        second.placeholderString = "再次输入密码"
        for field in [first, second] {
            field.widthAnchor.constraint(equalToConstant: 250).isActive = true
            stack.addArrangedSubview(field)
        }
        stack.frame.size = stack.fittingSize
        alert.accessoryView = stack
        alert.window.initialFirstResponder = first
        alert.addButton(withTitle: "开始游戏")
        alert.addButton(withTitle: "退出")
        while alert.runModal() == .alertFirstButtonReturn {
            guard first.stringValue == second.stringValue else {
                alert.informativeText = "两次密码不一致，请再试一次。"
                continue
            }
            let response = try engine.request(["url": "/setup", "pin": first.stringValue])
            if response["ok"] as? Bool == true { return true }
            alert.informativeText = response["error"] as? String ?? "请重新输入密码。"
        }
        return false
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any],
              let path = body["url"] as? String, ["/api/flight", "/api/parent/auth"].contains(path) else {
            replyHandler(nil, "无效请求")
            return
        }
        queue.async { [engine] in
            let reply = try? engine.request(body)
            DispatchQueue.main.async {
                replyHandler(reply, reply == nil ? "请重新打开小小飞行家。" : nil)
            }
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.absoluteString == "about:blank" ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard check else { return }
        let script = """
        for(let i=0;i<40;i++){
          if(document.querySelectorAll('.tile').length===24 && document.querySelector('#remaining').textContent!=='…'){
            return document.querySelector('#pawn svg use').getBBox().width>0 &&
                document.querySelector('.island img').naturalWidth>0 &&
                !document.querySelector('.tools a') &&
                document.querySelector('#roll').offsetWidth>0;
          }
          await new Promise(resolve=>setTimeout(resolve,100));
        }
        return false;
        """
        webView.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
            let ok = (try? result.get() as? Bool) == true
            print("Board, game engine and graphics:", ok ? "PASS" : "FAIL")
            self.engine.stop()
            exit(ok ? 0 : 1)
        }
    }

    func applicationDidResignActive(_ notification: Notification) {
        web?.evaluateJavaScript("if (typeof screen === 'string' && ['login','parent'].includes(screen)) modal.close()")
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) { engine.stop() }
}

let app = NSApplication.shared
let pilot = Pilot()
app.setActivationPolicy(.regular)
app.delegate = pilot
let menu = NSMenu()
let main = NSMenu()
let appItem = NSMenuItem()
menu.addItem(appItem)
appItem.submenu = main
let fullscreen = main.addItem(withTitle: "切换全屏", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
fullscreen.keyEquivalentModifierMask = [.control, .command]
main.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
main.addItem(.separator())
main.addItem(withTitle: "退出小小飞行家", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
app.mainMenu = menu
app.run()
