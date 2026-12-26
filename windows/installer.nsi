Unicode True
!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
Name "小小飞行家"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\LittlePilot"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "${BUILD}/Pilot.ico"
!define MUI_UNICON "${BUILD}/Pilot.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\LittlePilot.exe"
!define MUI_FINISHPAGE_RUN_TEXT "启动小小飞行家"
!define MUI_WELCOMEPAGE_TEXT "欢迎安装小小飞行家！$\r$\n$\r$\n请先关闭正在运行的游戏。安装后可从桌面启动，首次进入时请家长设置密码。$\r$\n$\r$\n本游戏使用 Microsoft Edge WebView2 运行时，存档保存在本机。"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"
!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\LittlePilot"

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP "请使用 64 位 Windows 10 或 Windows 11。"
    Abort
  ${EndIf}
FunctionEnd

Section
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "${BUILD}/app/*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\小小飞行家.lnk" "$INSTDIR\LittlePilot.exe"
  CreateShortcut "$SMPROGRAMS\小小飞行家.lnk" "$INSTDIR\LittlePilot.exe"
  WriteRegStr HKCU "${UNINST}" "DisplayName" "小小飞行家"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "1.2.0"
  WriteRegStr HKCU "${UNINST}" "DisplayIcon" "$INSTDIR\LittlePilot.exe"
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$DESKTOP\小小飞行家.lnk"
  Delete "$SMPROGRAMS\小小飞行家.lnk"
  Delete "$INSTDIR\LittlePilot.exe"
  Delete "$INSTDIR\board.html"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir /r "$INSTDIR\runtime"
  RMDir /r "$INSTDIR\licenses"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNINST}"
SectionEnd
