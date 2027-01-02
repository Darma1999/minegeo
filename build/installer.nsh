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

# ---------------------------------------------------------------------------------------------------------------
# Perbaikan /D= untuk folder yang mengandung spasi (kegagalan lapangan v6.7.0 - v6.9.0)
#
# multiUser.nsh bawaan electron-builder membaca /D= dengan ${StdUtils.GetParameter} $R0 "D" "". StdUtils memecah
# baris perintah di setiap spasi, sehingga "/D=C:\Program Files\MineGeo" menjadi "C:\Program". Akibatnya setiap
# pembaruan in-app ke folder per-mesin (C:\Program Files\MineGeo) dipasang ke C:\Program, MineGeo.exe tidak ada di
# folder program, lalu updater memulihkan versi lama. Pemasangan pertama lewat dialog tidak terkena (tanpa /D=).
#
# Berkas ini dibaca SESUDAH StdUtils.nsh dan SEBELUM multiUser.nsh, jadi define StdUtils.GetParameter bisa diganti:
# untuk nama "D" nilainya diambil dari baris perintah utuh (GetCommandLineW, bukan $CMDLINE - lihat mgGetParamD;
# aturan NSIS: /D= adalah argumen terakhir, sisa baris termasuk spasi adalah path). Nama lain tetap diteruskan ke StdUtils. Karena perbaikan ada di installer BARU,
# helper versi lama (yang mengirim /D= tanpa tanda kutip, sesuai aturan NSIS) ikut tertolong.
!macro mgGetParamD OUT DEFAULT
  !ifndef MG_PARAMD_VAR
    !define MG_PARAMD_VAR
    Var /GLOBAL mgParamD
  !endif
  Push $R1
  Push $R2
  Push $R3
  Push $R4
  StrCpy $mgParamD "${DEFAULT}"
  # Baris perintah ASLI dari Windows (GetCommandLineW). JANGAN pakai $CMDLINE: NSIS sudah memotong $CMDLINE tepat
  # sebelum " /D=" (bagian itu dipindah ke $INSTDIR awal), jadi /D= tidak pernah terbaca dan installer memasang ke
  # folder bawaan - kegagalan lapangan v6.10.0: pembaruan dari C:\Program terpasang di AppData\Local\Programs.
  System::Call 'kernel32::GetCommandLineW() t .R1'
  StrCpy $R1 " $R1"
  StrLen $R4 $R1
  StrCpy $R3 0
  ${Do}
    ${If} $R3 >= $R4
      ${Break}
    ${EndIf}
    StrCpy $R2 $R1 4 $R3
    ${If} $R2 == " /D="
      IntOp $R3 $R3 + 4
      StrCpy $mgParamD $R1 "" $R3
      ${Break}
    ${EndIf}
    StrCpy $R2 $R1 5 $R3
    ${If} $R2 == ' "/D='
      IntOp $R3 $R3 + 5
      StrCpy $mgParamD $R1 "" $R3
      ${Break}
    ${EndIf}
    IntOp $R3 $R3 + 1
  ${Loop}
  # buang spasi / tanda kutip di akhir dan tanda kutip di awal
  ${Do}
    StrCpy $R2 $mgParamD 1 -1
    ${If} $R2 == " "
    ${OrIf} $R2 == '"'
      StrCpy $mgParamD $mgParamD -1
    ${Else}
      ${Break}
    ${EndIf}
  ${Loop}
  StrCpy $R2 $mgParamD 1
  ${If} $R2 == '"'
    StrCpy $mgParamD $mgParamD "" 1
  ${EndIf}
  Pop $R4
  Pop $R3
  Pop $R2
  Pop $R1
  StrCpy ${OUT} $mgParamD
!macroend

!macro mgGetParameter OUT NAME DEFAULT
  !if "${NAME}" == "D"
    !insertmacro mgGetParamD ${OUT} "${DEFAULT}"
  !else
    !insertmacro _StdU_GetParameter ${OUT} "${NAME}" "${DEFAULT}"
  !endif
!macroend

!undef StdUtils.GetParameter
!define StdUtils.GetParameter '!insertmacro mgGetParameter'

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
    # libEGL.dll / libGLESv2.dll tidak ada lagi sejak Electron 44 (ANGLE menyatu di dalam MineGeo.exe)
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
