!include LogicLib.nsh

Function logWebView2Check
  SetDetailsPrint both
  DetailPrint "WebView2 [$4] 返回码：$0"
  DetailPrint "$1"
  ClearErrors
  FileOpen $3 "$TEMP\omniflowWebView2Check.log" a
  ${IfNot} ${Errors}
    FileWriteUTF16LE $3 "stage=$4; result=$0$\r$\n$1$\r$\n$\r$\n"
    FileClose $3
  ${EndIf}
  ClearErrors
FunctionEnd

Function runWebView2Check
  SetDetailsPrint textonly
  DetailPrint "正在读取微软 WebView2 Runtime 注册版本…"
  SetDetailsPrint none
  nsExec::ExecToStack /TIMEOUT=15000 '"$PLUGINSDIR\checkWebView2.exe"'
  Pop $0
  Pop $1
  ${If} $0 == "timeout"
    StrCpy $0 5
    StrCpy $1 "WebView2 registry check exceeded the 15-second timeout."
  ${EndIf}
  Call logWebView2Check
FunctionEnd

Function ensureWebView2
  InitPluginsDir
  File "/oname=$PLUGINSDIR\checkWebView2.exe" "${webView2Dir}\checkWebView2.exe"
  StrCpy $4 "initial"
  Call runWebView2Check
  ${If} $0 == 0
    Return
  ${EndIf}
  ${If} $0 != 1
  ${AndIf} $0 != 3
    Goto webView2Abort
  ${EndIf}

  File "/oname=$PLUGINSDIR\MicrosoftEdgeWebView2RuntimeInstallerX64.exe" "${webView2Dir}\MicrosoftEdgeWebView2RuntimeInstallerX64.exe"
  SetDetailsPrint textonly
  DetailPrint "WebView2 Runtime 缺失或版本过旧，正在运行微软官方离线安装器…"
  SetDetailsPrint none
  nsExec::ExecToStack /TIMEOUT=900000 '"$PLUGINSDIR\MicrosoftEdgeWebView2RuntimeInstallerX64.exe" /silent /install'
  Pop $0
  Pop $1
  ${If} $0 != 0
    StrCpy $installDetail "微软 WebView2 Runtime 安装器返回：$0$\r$\n$1"
    Goto webView2Abort
  ${EndIf}

  StrCpy $4 "recheck"
  Call runWebView2Check
  ${If} $0 != 0
    ${IfNot} ${Silent}
      MessageBox MB_OK|MB_ICONSTOP "WebView2 Runtime 安装后仍未通过微软注册表版本检查。$\r$\n返回码：$0$\r$\n$1" /SD IDOK
    ${EndIf}
    Goto webView2Abort
  ${EndIf}
  SetDetailsPrint both
  Return

webView2Abort:
  SetDetailsPrint both
  DetailPrint "WebView2 Runtime 检查未通过，应用安装已停止。返回码：$0"
  SetErrorLevel 2
  Abort
FunctionEnd
