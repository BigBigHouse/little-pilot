# 小小飞行家 · 海岛大冒险

一款可以离线玩的亲子飞行棋。孩子掷骰子，飞机在 24 格小岛上旅行。落在数学格，就拿出纸笔做一页题；落在家务格，可以去整理书桌。家长和孩子一起约定任务和奖励。

**[下载 Windows 安装包](https://github.com/BigBigHouse/little-pilot/releases/download/v1.2.0/LittlePilot-Setup-1.2.0-x64.exe)** · [查看发布说明和校验值](https://github.com/BigBigHouse/little-pilot/releases/tag/v1.2.0) · [MIT 许可证](LICENSE)

![小小飞行家的 24 格棋盘和骰子](docs/board.png)

## 第一次玩

1. 使用 Windows 10 或 11 的 x64 电脑。在 [Releases](https://github.com/BigBigHouse/little-pilot/releases) 的 **Assets** 中选择 `LittlePilot-Setup-1.2.0-x64.exe`，不是 Source code。安装包未做代码签名，请先核对来源和发布页上的 SHA-256。
2. 关闭旧版游戏，运行安装程序。安装完成后，从桌面或开始菜单打开「小小飞行家」。如提示缺少 WebView2，请安装[微软 WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) 后重试。不用另装 Python 或 SQLite。
3. 首次使用时，由家长输入两次相同的 4 至 12 位数字管理密码。请使用专门的游戏密码。点击「开始游戏」，默认每天能掷 3 次。
4. 孩子点击「掷骰子」，按落点完成任务，检查后点击「我完成了」。对于需要确认的任务，家长从右上角「家长入口」进入「待处理」，选择确认、重做或跳过。

## 一起定规则

- **按任务计时**：数学默认 10 分钟，阅读、英语和家务默认不计时。计时只是提醒，到点仍然可以继续做。实际作业在游戏外完成，不自动批改。
- **家长管理**：「待处理」可改每天的次数；「任务与奖励」可自定义分类、图标、计时、确认方式和星星；「棋盘编排」可替换单格。旧记录不随新规则改写。
- **奖励与记录**：星星、飞行距离和历史可在主界面查看。金额及实物奖励由家长线下兑现，游戏不收款、不转账。运动挑战请由家长陪同，必要时可跳过。

## 存档

单机单档，无需登录，不启动网络服务。请在游戏完全退出后备份 `flight.db`。Windows 卸载程序不会删除存档。存档包含本地明文管理密码，家长入口只用于区分操作，不提供加密保护。请勿上传存档、孩子照片或私人截图。

| 平台 | 存档路径 |
| --- | --- |
| Windows | `%LOCALAPPDATA%\LittlePilot\flight.db` |
| macOS | `~/Library/Application Support/小小飞行家/flight.db` |

## 开发与打包

`flight/` 包含界面与 SVG 素材，`flight.py` 实现回合规则，`mac/engine.py` 是两端共用的 Python / SQLite 引擎。桌面外壳通过标准输入输出和引擎通信；直接双击 HTML 不会启动引擎。

在仓库根目录执行（Python 3.12 已测试）：

```sh
python3 -m unittest discover -s tests -v
```

两个构建脚本都在 **macOS 主机** 上运行，依赖 zsh、Node.js、Python 3 和系统图像工具。首次构建需要网络。

- **Windows x64**：另外安装 Go 1.24+、NSIS（makensis）、Pillow。运行 `zsh windows/build.sh`，脚本校验并打包嵌入版 Python，交叉编译 Go / WebView2 外壳，输出至 `output/little-pilot/windows/`。安装包中附带第三方组件的许可文件。
- **界面测试**：安装 Node.js 版 Playwright 及 Chromium 后，运行 `node windows/smoke.cjs <构建日志中 Staging 对应的目录>`。也可通过环境变量 `CHROME` 指定 Chromium 可执行文件。测试使用临时存档。
- **macOS 源码构建**：Apple Silicon、macOS 14+、Swift 命令行工具、PyInstaller。运行 `zsh mac/build.sh`，输出 `output/little-pilot/小小飞行家.dmg`。这是本地构建，不含开发者签名和公证。

项目源码与自带美术素材以 [MIT](LICENSE) 许可发布。第三方运行时及库沿用各自的许可证。
