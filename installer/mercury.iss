; MERCURY installer (Inno Setup).
; Build: powershell -ExecutionPolicy Bypass -File installer\make-installer.ps1
; Per-user install (no admin): app to %LOCALAPPDATA%\Programs\MERCURY,
; profile seeded to %LOCALAPPDATA%\MERCURY\profile.

#define AppName "MERCURY"
#define AppVersion "0.1.0"
#define AppExe "firefox.exe"

[Setup]
AppId={{A7C3E9B2-4D6F-4A1E-9C2B-1F5E8D3A7B04}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=MERCURY
AppPublisherURL=https://github.com/sv8d/Mercury
AppSupportURL=https://github.com/sv8d/Mercury/issues
DefaultDirName={localappdata}\Programs\MERCURY
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=Output
OutputBaseFilename=MERCURY-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
UninstallDisplayIcon={app}\{#AppExe}
VersionInfoVersion=0.1.0.0
VersionInfoCompany=MERCURY
VersionInfoDescription=MERCURY Browser Setup
VersionInfoCopyright=See https://github.com/sv8d/Mercury

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
; Application (whole dist/bin tree, incl. bundled Sidebery distribution extension)
Source: "{#AppDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
; Profile template: seed only what is missing (preserves user data on upgrade)
Source: "{#TemplateDir}\*"; DestDir: "{localappdata}\MERCURY\profile"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs; Excludes: "chrome\*"
; Theme / chrome assets always refresh with the app version
Source: "{#TemplateDir}\chrome\*"; DestDir: "{localappdata}\MERCURY\profile\chrome"; Flags: recursesubdirs createallsubdirs
Source: "{#TemplateDir}\user.js"; DestDir: "{localappdata}\MERCURY\profile"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\MERCURY"; Filename: "{app}\{#AppExe}"; Parameters: "-profile ""{localappdata}\MERCURY\profile"""; WorkingDir: "{app}"; IconFilename: "{app}\{#AppExe}"; Comment: "MERCURY Browser"
Name: "{autodesktop}\MERCURY"; Filename: "{app}\{#AppExe}"; Parameters: "-profile ""{localappdata}\MERCURY\profile"""; WorkingDir: "{app}"; IconFilename: "{app}\{#AppExe}"; Comment: "MERCURY Browser"; Tasks: desktopicon

[Run]
Filename: "{app}\{#AppExe}"; Description: "{cm:LaunchProgram,{#AppName}}"; Parameters: "-profile ""{localappdata}\MERCURY\profile"""; WorkingDir: "{app}"; Flags: nowait postinstall skipifsilent

[Registry]
; Register MERCURY as a selectable default browser (per-user). Picking it in
; Settings > Default apps enables web + PDF associations; the ProgID commands
; carry the -profile argument so external launches land in the MERCURY profile.
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\MERCURY\Capabilities"; ValueType: string; ValueName: "ApplicationName"; ValueData: "MERCURY"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\MERCURY\Capabilities"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "MERCURY Browser"; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\MERCURY\Capabilities"; ValueType: string; ValueName: "ApplicationIcon"; ValueData: "{app}\{#AppExe},0"; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\MERCURY\Capabilities\FileAssociations"; ValueType: string; ValueName: ".pdf"; ValueData: "MERCURY.HTML"; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\MERCURY\Capabilities\FileAssociations"; ValueType: string; ValueName: ".htm"; ValueData: "MERCURY.HTML"; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\MERCURY\Capabilities\FileAssociations"; ValueType: string; ValueName: ".html"; ValueData: "MERCURY.HTML"; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\MERCURY\Capabilities\URLAssociations"; ValueType: string; ValueName: "http"; ValueData: "MERCURY.URL"; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\MERCURY\Capabilities\URLAssociations"; ValueType: string; ValueName: "https"; ValueData: "MERCURY.URL"; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\MERCURY\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExe}"" -profile ""{localappdata}\MERCURY\profile"""; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\MERCURY.HTML\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExe}"" -profile ""{localappdata}\MERCURY\profile"" -url ""%1"""; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\MERCURY.URL\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExe}"" -profile ""{localappdata}\MERCURY\profile"" -url ""%1"""; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\MERCURY.HTML\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\{#AppExe},0"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\MERCURY.URL\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\{#AppExe},0"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\RegisteredApplications"; ValueType: string; ValueName: "MERCURY"; ValueData: "Software\Clients\StartMenuInternet\MERCURY"; Flags: uninsdeletevalue

[Code]
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  R: Integer;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    R := MsgBox('Delete your MERCURY profile (tabs, history, settings) as well?', mbConfirmation, MB_YESNO);
    if R = IDYES then
      DelTree(ExpandConstant('{localappdata}\MERCURY\profile'), True, True, True);
  end;
end;
