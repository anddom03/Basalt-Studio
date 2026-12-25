Unicode true
RequestExecutionLevel user
!include "MUI2.nsh"
!include "x64.nsh"
Name "Basalt Studio"
OutFile "../release/Basalt-Studio-1.0.9-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Basalt Studio"
SetCompressor /SOLID zlib
ShowInstDetails nevershow
VIProductVersion "1.0.9.0"
VIAddVersionKey "ProductName" "Basalt Studio"
VIAddVersionKey "FileDescription" "Basalt Studio Setup"
VIAddVersionKey "FileVersion" "1.0.9"
VIAddVersionKey "LegalCopyright" "Basalt Studio contributors"
!define MUI_ICON "..\.cache\mark.ico"
!define MUI_UNICON "..\.cache\mark.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Install Basalt Studio"
!define MUI_WELCOMEPAGE_TEXT "Run Basalt language models on your PC. Setup installs the desktop app for your Windows account. Close any running copy before continuing.$\r$\n$\r$\nYou need an NVIDIA Blackwell GPU (compute capability 12.0) and driver 580 or newer. The first run downloads the engine and its dependencies. Choose or import a model separately."
!define MUI_WELCOMEPAGE_BUTTON "Install"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Basalt Studio.exe"
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "This removes the desktop application. Your model files, chats and engine data will remain on this computer."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Basalt Studio requires 64-bit Windows."
    Abort
  ${EndIf}
FunctionEnd

!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\BasaltStudio"
Section
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "..\.cache\windows\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Basalt Studio.lnk" "$INSTDIR\Basalt Studio.exe"
  CreateShortcut "$DESKTOP\Basalt Studio.lnk" "$INSTDIR\Basalt Studio.exe"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "Basalt Studio"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\Basalt Studio.exe"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "1.0.9"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\Basalt Studio.lnk"
  Delete "$DESKTOP\Basalt Studio.lnk"
  DeleteRegKey HKCU "${UNKEY}"
  !ifdef NSIS_WIN32_MAKENSIS
    !include "..\.cache\uninstall.nsh"
  !else
    !include "../.cache/uninstall.nsh"
  !endif
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
