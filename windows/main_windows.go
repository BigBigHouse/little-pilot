package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"

	webview "github.com/jchv/go-webview2"
	"github.com/jchv/go-webview2/webviewloader"
)

const title = "小小飞行家 · 海岛大冒险"

func alert(message string) {
	box := syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW")
	msg, _ := syscall.UTF16PtrFromString(message)
	name, _ := syscall.UTF16PtrFromString(title)
	box.Call(0, uintptr(unsafe.Pointer(msg)), uintptr(unsafe.Pointer(name)), 0x30)
}

func main() {
	if version, err := webviewloader.GetInstalledVersion(); err != nil || version == "" {
		alert("请先安装 Microsoft Edge WebView2 运行时，再重新打开游戏。\n官网下载：https://developer.microsoft.com/microsoft-edge/webview2/")
		return
	}
	if err := run(); err != nil {
		alert("游戏未能启动。请检查安装文件和本机存档目录，或重新安装。")
	}
}

func run() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	local, err := os.UserCacheDir()
	if err != nil {
		return err
	}
	data := filepath.Join(local, "LittlePilot")
	root := filepath.Dir(exe)
	board, err := os.ReadFile(filepath.Join(root, "board.html"))
	if err != nil {
		return err
	}
	runtime := filepath.Join(root, "runtime")
	child := exec.Command(filepath.Join(runtime, "python.exe"), "-X", "utf8", "-B", "-u", "engine.py", data)
	child.Dir = runtime
	child.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
	input, err := child.StdinPipe()
	if err != nil {
		return err
	}
	output, err := child.StdoutPipe()
	if err != nil {
		return err
	}
	if err := child.Start(); err != nil {
		return err
	}
	defer func() { input.Close(); child.Wait() }()
	return show(board, data, input, output)
}

func show(board []byte, data string, input io.Writer, output io.Reader) error {
	reader := bufio.NewReader(output)
	hello, err := reader.ReadBytes('\n')
	if err != nil {
		return err
	}
	var startup struct {
		Setup bool `json:"setup"`
	}
	if err := json.Unmarshal(hello, &startup); err != nil {
		return err
	}
	view := webview.NewWithOptions(webview.WebViewOptions{
		DataPath: filepath.Join(data, "WebView2"), AutoFocus: true,
		WindowOptions: webview.WindowOptions{Title: title, Width: 1120, Height: 800, Center: true, IconId: 1},
	})
	if view == nil {
		return errors.New("WebView2")
	}
	defer view.Destroy()
	bridge := func(request map[string]any) (json.RawMessage, error) {
		switch request["url"] {
		case "/setup":
			if !startup.Setup {
				return nil, errors.New("已经设置家长密码")
			}
		case "/api/flight", "/api/parent/auth":
			if startup.Setup {
				return nil, errors.New("请先设置家长密码")
			}
		default:
			return nil, errors.New("无效请求")
		}
		if err := json.NewEncoder(input).Encode(request); err != nil {
			return nil, err
		}
		reply, err := reader.ReadBytes('\n')
		if err != nil {
			return nil, errors.New("请重新打开游戏")
		}
		if startup.Setup {
			var saved struct {
				Ok bool `json:"ok"`
			}
			if json.Unmarshal(reply, &saved) == nil && saved.Ok {
				startup.Setup = false
			}
		}
		return json.RawMessage(reply), nil
	}
	if err := view.Bind("pilotRequest", bridge); err != nil {
		return err
	}
	if err := view.Bind("pilotNeedsSetup", func() bool { return startup.Setup }); err != nil {
		return err
	}
	view.SetHtml(string(board))
	view.Run()
	return nil
}
