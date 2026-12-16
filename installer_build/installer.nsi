Unicode true

!include "MUI2.nsh"
!include "x64.nsh"
!include "LogicLib.nsh"

!define APP_NAME "LINKBUS 485 控制器综合检测平台"
!define APP_SHORT "LINKBUS 485"
!define APP_VERSION "0.1.12"
!define APP_EXE "Linkbus485.exe"
!define DOTNET_INSTALLER "windowsdesktop-runtime-8.0.34-win-x64.exe"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\LINKBUS485"
!define WEBVIEW2_KEY "Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

Name "${APP_NAME}"
OutFile "LINKBUS485-Setup-${APP_VERSION}-x64.exe"
InstallDir "$PROGRAMFILES64\LINKBUS485"
InstallDirRegKey HKLM "${UNINST_KEY}" "InstallLocation"
RequestExecutionLevel admin
BrandingText "LINKBUS"
ShowInstDetails show
ShowUninstDetails show
SetCompressor /SOLID lzma
SetCompressorDictSize 32

VIProductVersion "0.1.12.0"
VIAddVersionKey /LANG=2052 "ProductName" "${APP_NAME}"
VIAddVersionKey /LANG=2052 "FileDescription" "${APP_NAME} 安装程序"
VIAddVersionKey /LANG=2052 "FileVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=2052 "ProductVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=2052 "CompanyName" "LINKBUS"
VIAddVersionKey /LANG=2052 "LegalCopyright" "LINKBUS"

!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "立即启动 ${APP_SHORT}"
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "本程序仅支持 64 位 Windows 系统。"
    Abort
  ${EndIf}
  SetRegView 64
FunctionEnd

Section "LINKBUS 485 主程序" SecMain
  SectionIn RO
  SetShellVarContext all

  DetailPrint "正在关闭已运行的 ${APP_SHORT}…"
  nsExec::Exec 'taskkill /F /IM "${APP_EXE}"'
  Pop $0

  DetailPrint "正在复制程序文件到 $INSTDIR…"
  SetOutPath "$INSTDIR"
  SetOverwrite on
  File /r "app_payload\*.*"

  ; 允许标准用户写入程序目录下的运行状态文件
  nsExec::ExecToLog 'icacls "$INSTDIR" /grant *S-1-5-32-545:(OI)(CI)M'
  Pop $0
SectionEnd

Section ".NET 8 Desktop Runtime" SecDotNet
  SetOutPath "$PLUGINSDIR"
  File "${DOTNET_INSTALLER}"

  DetailPrint "正在检查并安装 .NET 8 Desktop Runtime…"
  ExecWait '"$PLUGINSDIR\${DOTNET_INSTALLER}" /install /quiet /norestart' $0
  DetailPrint ".NET 8 Desktop Runtime 安装返回代码：$0"

  ${If} $0 != 0
  ${AndIf} $0 != 3010
  ${AndIf} $0 != 1638
    MessageBox MB_ICONEXCLAMATION|MB_OK ".NET 8 Desktop Runtime 安装返回代码：$0。$\r$\n程序可能无法启动，请稍后手动安装 .NET 8 Desktop Runtime。"
  ${EndIf}
SectionEnd

Section "WebView2 运行环境检测" SecWebView2
  SetRegView 64
  ReadRegStr $1 HKLM "SOFTWARE\WOW6432Node\${WEBVIEW2_KEY}" "pv"
  ${If} $1 == ""
    ReadRegStr $1 HKLM "SOFTWARE\${WEBVIEW2_KEY}" "pv"
  ${EndIf}
  ${If} $1 == ""
    ReadRegStr $1 HKCU "Software\${WEBVIEW2_KEY}" "pv"
  ${EndIf}

  ${If} $1 == ""
    MessageBox MB_ICONQUESTION|MB_YESNO "未检测到 Microsoft Edge WebView2 Runtime，程序界面可能无法显示。$\r$\n是否打开微软官方下载页面？" IDNO +2
    ExecShell "open" "https://go.microsoft.com/fwlink/p/?LinkId=2124703"
  ${Else}
    DetailPrint "已检测到 WebView2 Runtime：$1"
  ${EndIf}
SectionEnd

Section "快捷方式与卸载信息" SecShortcuts
  SetShellVarContext all

  CreateDirectory "$SMPROGRAMS\${APP_SHORT}"
  CreateShortCut "$SMPROGRAMS\${APP_SHORT}\${APP_SHORT}.lnk" "$INSTDIR\${APP_EXE}"
  CreateShortCut "$DESKTOP\${APP_SHORT}.lnk" "$INSTDIR\${APP_EXE}"

  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$SMPROGRAMS\${APP_SHORT}\卸载 ${APP_SHORT}.lnk" "$INSTDIR\Uninstall.exe"

  WriteRegStr HKLM "${UNINST_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKLM "${UNINST_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKLM "${UNINST_KEY}" "Publisher" "LINKBUS"
  WriteRegStr HKLM "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegStr HKLM "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKLM "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKLM "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINST_KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext all
  SetRegView 64

  nsExec::Exec 'taskkill /F /IM "${APP_EXE}"'
  Pop $0

  Delete "$DESKTOP\${APP_SHORT}.lnk"
  Delete "$SMPROGRAMS\${APP_SHORT}\${APP_SHORT}.lnk"
  Delete "$SMPROGRAMS\${APP_SHORT}\卸载 ${APP_SHORT}.lnk"
  RMDir "$SMPROGRAMS\${APP_SHORT}"

  RMDir /r "$INSTDIR"
  DeleteRegKey HKLM "${UNINST_KEY}"
SectionEnd
