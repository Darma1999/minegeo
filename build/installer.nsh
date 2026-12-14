# MineGeo - tambahan installer NSIS (dibaca otomatis oleh electron-builder dari build/installer.nsh)
#
# Masalah yang diperbaiki: installer bawaan electron-builder mengekstrak aplikasi ke folder TEMP lalu menyalinnya ke
# folder program. Bila penyalinan gagal (berkas sedang dipindai / dikunci antivirus, disk TEMP penuh), mode senyap
# (/S, dipakai pembaruan in-app) memilih "ekstrak langsung dan abaikan galat" lalu tetap keluar dengan kode 0 -
# MineGeo.exe bisa tidak terpasang padahal installer melapor berhasil.
#
# Di sini, sesudah semua berkas dipasang, installer memeriksa berkas inti aplikasi. Bila ada yang hilang:
# kosongkan sisa ekstrak TEMP (membebaskan ruang), tunggu sebentar (pemindaian antivirus selesai), ekstrak ulang
# langsung ke folder program, periksa lagi - sampai 6 kali. Bila tetap hilang, installer keluar dengan kode 3
# (updater lalu memulihkan versi lama) dan mencatat sebabnya. Catatan: %LOCALAPPDATA%\MineGeo-Updater\installer.log
#
# Catatan teknis: makensis dijalankan dengan -WX (peringatan = galat) dan berkas ini juga dibaca saat membuat
# uninstaller. Karena itu semuanya berupa macro (variabel dideklarasikan di dalam macro dengan Var /GLOBAL), jadi
# tidak ada fungsi / variabel tak terpakai. Pakai ${PRODUCT_FILENAME} (define baris perintah), bukan
# ${APP_EXECUTABLE_FILENAME} yang baru didefinisikan sesudah berkas ini dibaca.

!include LogicLib.nsh
!include FileFunc.nsh

# tulis satu baris ke installer.log
!macro mgLog TEXT
  Push $R9
  ClearErrors
  FileOpen $R9 "$mgLogFile" a
  ${IfNot} ${Errors}
    FileSeek $R9 0 END
    FileWrite $R9 "[installer ${VERSION}] ${TEXT}$\r$\n"
    FileClose $R9
  ${EndIf}
  Pop $R9
!macroend

!macro mgCheck REL
  ${IfNot} ${FileExists} "$INSTDIR\${REL}"
    StrCpy $mgMissing "$mgMissing ${REL};"
  ${EndIf}
!macroend

!macro customInstall
  Var /GLOBAL mgMissing
  Var /GLOBAL mgTry
  Var /GLOBAL mgLogFile
  Var /GLOBAL mgFree
  Var /GLOBAL mgDrive
  ExpandEnvStrings $mgLogFile "%LOCALAPPDATA%\MineGeo-Updater"
  CreateDirectory "$mgLogFile"
  StrCpy $mgLogFile "$mgLogFile\installer.log"
  StrCpy $mgTry 0
  !insertmacro mgLog "pasang ke $INSTDIR"
  mgVerifyLoop:
    # berkas inti Electron + aplikasi
    StrCpy $mgMissing ""
    !insertmacro mgCheck "${PRODUCT_FILENAME}.exe"
    !insertmacro mgCheck "resources\app.asar"
    !insertmacro mgCheck "ffmpeg.dll"
    !insertmacro mgCheck "icudtl.dat"
    !insertmacro mgCheck "resources.pak"
    !insertmacro mgCheck "v8_context_snapshot.bin"
    !insertmacro mgCheck "libEGL.dll"
    !insertmacro mgCheck "libGLESv2.dll"
    !insertmacro mgCheck "locales\en-US.pak"
    ${If} $mgMissing == ""
      !insertmacro mgLog "periksa berkas: lengkap (ekstrak ulang $mgTry kali)"
      Goto mgVerifyDone
    ${EndIf}
    !insertmacro mgLog "berkas hilang setelah pemasangan:$mgMissing"
    StrCpy $mgDrive $INSTDIR 3
    ${DriveSpace} "$mgDrive" "/D=F /S=M" $mgFree
    !insertmacro mgLog "ruang kosong folder program $mgDrive = $mgFree MB"
    StrCpy $mgDrive $PLUGINSDIR 3
    ${DriveSpace} "$mgDrive" "/D=F /S=M" $mgFree
    !insertmacro mgLog "ruang kosong TEMP $mgDrive = $mgFree MB"
    ${If} $mgTry >= 6
      !insertmacro mgLog "GAGAL: berkas tetap hilang setelah $mgTry kali ekstrak ulang"
      MessageBox MB_OK|MB_ICONSTOP "MineGeo tidak dapat dipasang lengkap: berkas$mgMissing tidak dapat ditulis ke $INSTDIR.$\r$\nPeriksa ruang disk dan antivirus, lalu coba lagi." /SD IDOK
      SetErrorLevel 3
      Quit
    ${EndIf}
    IntOp $mgTry $mgTry + 1
    IntOp $mgFree $mgTry * 2000
    Sleep $mgFree
    !insertmacro mgLog "ekstrak ulang ke folder program (percobaan $mgTry)"
    # sisa ekstrak di TEMP dibuang dulu (bisa jadi penyebabnya: disk penuh), lalu ekstrak langsung ke folder program
    RMDir /r "$PLUGINSDIR\7z-out"
    SetOutPath $INSTDIR
    ${If} ${FileExists} "$PLUGINSDIR\app-64.7z"
      Nsis7z::Extract "$PLUGINSDIR\app-64.7z"
    ${ElseIf} ${FileExists} "$PLUGINSDIR\app-arm64.7z"
      Nsis7z::Extract "$PLUGINSDIR\app-arm64.7z"
    ${ElseIf} ${FileExists} "$PLUGINSDIR\app-32.7z"
      Nsis7z::Extract "$PLUGINSDIR\app-32.7z"
    ${Else}
      !insertmacro mgLog "paket aplikasi tidak ada di $PLUGINSDIR"
    ${EndIf}
    Goto mgVerifyLoop
  mgVerifyDone:
!macroend
