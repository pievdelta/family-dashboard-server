# Checks the Windows build on GitHub's Windows machine before it is released:
#   1. the unpacked program starts the server and the setup page answers
#   2. the package installs (signed here with a throwaway test certificate,
#      since the Store signs the real one), and starts the server from Windows
param([string]$Out = "dist")
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$Layout = (Resolve-Path "$Out/msix-layout").Path
$Msix = (Get-ChildItem "$Out/*.msix" | Select-Object -First 1).FullName

function Wait-Setup([int]$Seconds) {
  for ($i = 0; $i -lt $Seconds; $i++) {
    try { $r = Invoke-WebRequest "http://127.0.0.1:3000/setup" -UseBasicParsing -TimeoutSec 2; return $r.StatusCode } catch { Start-Sleep 1 }
  }
  return 0
}
function Stop-Server { Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 2 }

# ---- 1. unpacked ---------------------------------------------------------------
Write-Host "== Starting the unpacked program"
$p = Start-Process "$Layout/FamilyDashboardBackground.exe" -PassThru
$p.WaitForExit(90000) | Out-Null
$code = Wait-Setup 30
$data = Join-Path $env:LOCALAPPDATA "Family Dashboard\Settings"
Get-Content "$data\logs\*.log" -ErrorAction SilentlyContinue | Select-Object -Last 40
if ($code -ne 200) { throw "The setup page didn't answer (unpacked)" }
if (-not (Test-Path "$data\config.txt")) { throw "No config.txt in $data" }
Write-Host "OK: the setup page answered and settings are in $data"
Stop-Server

# ---- 2. installed as a package ----------------------------------------------------
Write-Host "== Installing the package with a test certificate"
[xml]$m = Get-Content "$Layout/AppxManifest.xml"
$publisher = $m.Package.Identity.Publisher
$cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject $publisher -CertStoreLocation Cert:\CurrentUser\My `
  -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.3", "2.5.29.19={text}")
$pw = ConvertTo-SecureString -String "test" -Force -AsPlainText
Export-PfxCertificate -Cert $cert -FilePath "$env:TEMP\test.pfx" -Password $pw | Out-Null
Export-Certificate -Cert $cert -FilePath "$env:TEMP\test.cer" | Out-Null
Import-Certificate -FilePath "$env:TEMP\test.cer" -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null
$signed = "$env:TEMP\test.msix"
Copy-Item $Msix $signed
$SignTool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin" -Recurse -Filter signtool.exe |
  Where-Object { $_.FullName -match "\\x64\\" } | Sort-Object FullName -Descending | Select-Object -First 1
& $SignTool.FullName sign /fd SHA256 /f "$env:TEMP\test.pfx" /p test $signed
if ($LASTEXITCODE -ne 0) { throw "signtool failed" }
Add-AppxPackage -Path $signed
$pkg = Get-AppxPackage -Name $m.Package.Identity.Name
Write-Host "Installed $($pkg.PackageFullName)"

Start-Process "shell:AppsFolder\$($pkg.PackageFamilyName)!FamilyDashboard"
$code = Wait-Setup 90
$pdata = Join-Path $env:LOCALAPPDATA "Packages\$($pkg.PackageFamilyName)\LocalState\Settings"
Get-Content "$pdata\logs\*.log" -ErrorAction SilentlyContinue | Select-Object -Last 40
Stop-Server
Remove-AppxPackage -Package $pkg.PackageFullName
if ($code -ne 200) { throw "The setup page didn't answer (installed package)" }
Write-Host "OK: the installed package started the server; settings were in $pdata"
