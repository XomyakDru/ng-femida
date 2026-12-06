; Лише для поточного користувача, тож вибору «для всіх» немає
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; Стару версію вже прибрано, нову ще не записано. Папка може бути закрита для запису або зайнята: чекаємо, потім беремо стандартну.
!macro customUnInstallCheck
  ${ifNot} ${errors}
  ${andIf} $R0 != 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(uninstallFailed): $R0" /SD IDOK
    SetErrorLevel 2
    Quit
  ${endIf}

  StrCpy $R1 0
  ${do}
    CreateDirectory "$INSTDIR"
    ClearErrors
    FileOpen $R2 "$INSTDIR\femida-check.tmp" w
    ${ifNot} ${errors}
      FileClose $R2
      Delete "$INSTDIR\femida-check.tmp"
      ${break}
    ${endIf}
    IntOp $R1 $R1 + 1
    ${if} $R1 == 10
      StrCpy $R3 "$LocalAppData\Programs\${APP_FILENAME}"
      ${if} $INSTDIR != $R3
        MessageBox MB_OK|MB_ICONINFORMATION "Windows не дозволяє записати файли в папку:$\n$INSTDIR$\n$\nЗастосунок буде встановлено сюди:$\n$R3" /SD IDOK
        StrCpy $INSTDIR $R3
        StrCpy $appExe "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      ${endIf}
      ${break}
    ${endIf}
    Sleep 300
  ${loop}
  ClearErrors
!macroend

; Під час оновлення автозапуск лишається
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "NG Femida"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "NG Femida"
  ${endIf}
!macroend
