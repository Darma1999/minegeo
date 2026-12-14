# MineGeo - tambahan installer NSIS (dibaca otomatis oleh electron-builder dari build/installer.nsh)
#
# Masalah yang diperbaiki: installer bawaan electron-builder mengekstrak aplikasi ke folder TEMP lalu menyalinnya ke
# folder program. Bila penyalinan gagal (berkas sedang dipindai / dikunci antivirus, disk TEMP penuh), mode senyap
# (/S, dipakai pembaruan in-app) memilih "ekstrak langsung dan abaikan galat" lalu tetap keluar dengan kode 0 —
# MineGeo.exe bisa tidak terpasang padahal installer melapor berhasil.
#
# Di sini, sesudah semua berkas dipasang, installer memeriksa berkas inti aplikasi. Bila ada yang hilang:
# kosongkan sisa ekstrak TEMP (membebaskan ruang), tunggu sebentar (pemindaian antivirus selesai), ekstrak ulang
# langsung ke folder program, periksa lagi — sampai 6 kali. Bila tetap hilang, installer keluar dengan kode 3
# (updater lalu memulihkan versi lama) dan mencatat sebabnya. Catatan: %LOCALAPPDATA%\MineGeo-Updater\installer.log
#
# Bagian ini hanya untuk installer (tidak untuk uninstaller) — -WX membuat variabel / fungsi tak terpakai jadi galat.

!ifndef BUILD_UNINSTALLER
!include LogicLib.nsh
!include FileFunc.nsh

Var mgMissing
Var mgTry
Var mgLog

# tulis satu baris ke installer.log (nilai di atas stack)
Function mgLogLine
  Exch $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  Push $7
  ${GetTime} "" "L" $1 $2 $3 $4 $5 $6 $7
  ClearErrors
  FileOpen $4 "$mgLog" a
  ${IfNot} ${Errors}
    FileSeek $4 0 END
    FileWrite $4 "$3-$2-$1 $5:$6:$7 [installer ${VERSION}] $0$\r$\n"
    FileClose $4
  ${EndIf}
  Pop $7
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
FunctionEnd

!macro mgCheck REL
  ${IfNot} ${FileExists} "$INSTDIR\${REL}"
    StrCpy $mgMissing "$mgMissing ${REL};"
  ${EndIf}
!macroend

# berkas inti Electron + aplikasi; daftar yang hilang -> $mgMissing ("" = lengkap)
Function mgCheckFiles
  StrCpy $mgMissing ""
  !insertmacro mgCheck "${APP_EXECUTABLE_FILENAME}"
  !insertmacro mgCheck "resources\app.asar"
  !insertmacro mgCheck "ffmpeg.dll"
  !insertmacro mgCheck "icudtl.dat"
  !insertmacro mgCheck "resources.pak"
  !insertmacro mgCheck "v8_context_snapshot.bin"
  !insertmacro mgCheck "libEGL.dll"
  !insertmacro mgCheck "libGLESv2.dll"
  !insertmacro mgCheck "locales\en-US.pak"
FunctionEnd

# ruang kosong (MB) folder program & folder TEMP, untuk catatan
Function mgLogSpace
  Push $0
  Push $1
  StrCpy $1 $INSTDIR 3
  ${DriveSpace} "$1" "/D=F /S=M" $0
  Push "ruang kosong $1 = $0 MB"
  Call mgLogLine
  StrCpy $1 $PLUGINSDIR 3
  ${DriveSpace} "$1" "/D=F /S=M" $0
  Push "ruang kosong TEMP $1 = $0 MB"
  Call mgLogLine
  Pop $1
  Pop $0
FunctionEnd

# ekstrak ulang paket aplikasi langsung ke folder program
Function mgReExtract
  RMDir /r "$PLUGINSDIR\7z-out"
  SetOutPath $INSTDIR
  ${If} ${FileExists} "$PLUGINSDIR\app-64.7z"
    Nsis7z::Extract "$PLUGINSDIR\app-64.7z"
  ${ElseIf} ${FileExists} "$PLUGINSDIR\app-arm64.7z"
    Nsis7z::Extract "$PLUGINSDIR\app-arm64.7z"
  ${ElseIf} ${FileExists} "$PLUGINSDIR\app-32.7z"
    Nsis7z::Extract "$PLUGINSDIR\app-32.7z"
  ${Else}
    Push "paket aplikasi tidak ada di $PLUGINSDIR"
    Call mgLogLine
  ${EndIf}
FunctionEnd

!macro customInstall
  ExpandEnvStrings $mgLog "%LOCALAPPDATA%\MineGeo-Updater"
  CreateDirectory "$mgLog"
  StrCpy $mgLog "$mgLog\installer.log"
  StrCpy $mgTry 0
  Push "pasang ke $INSTDIR"
  Call mgLogLine
  mgVerifyLoop:
    Call mgCheckFiles
    ${If} $mgMissing == ""
      Push "periksa berkas: lengkap (ekstrak ulang $mgTry kali)"
      Call mgLogLine
      Goto mgVerifyDone
    ${EndIf}
    Push "berkas hilang setelah pemasangan:$mgMissing"
    Call mgLogLine
    Call mgLogSpace
    ${If} $mgTry >= 6
      Push "GAGAL: berkas tetap hilang setelah $mgTry kali ekstrak ulang"
      Call mgLogLine
      MessageBox MB_OK|MB_ICONSTOP "MineGeo tidak dapat dipasang lengkap: berkas$mgMissing tidak dapat ditulis ke $INSTDIR.$\r$\nPeriksa ruang disk dan antivirus, lalu coba lagi." /SD IDOK
      SetErrorLevel 3
      Quit
    ${EndIf}
    IntOp $mgTry $mgTry + 1
    Push $0
    IntOp $0 $mgTry * 2000
    Sleep $0
    Pop $0
    Push "ekstrak ulang ke folder program (percobaan $mgTry)"
    Call mgLogLine
    Call mgReExtract
    Goto mgVerifyLoop
  mgVerifyDone:
!macroend
!endif
