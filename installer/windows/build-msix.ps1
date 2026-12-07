# Builds the Microsoft Store package (.msix) for Family Dashboard Server.
# The release workflow runs this on GitHub's Windows machines.
#
#   pwsh installer/windows/build-msix.ps1 -Bundle dist/family-dashboard-server-5.21.0.tar.gz
#
# The package holds Node (x64, checked against nodejs.org's checksums), the
# server, and FamilyDashboard.exe (see FamilyDashboard.cs). It is not signed:
# the Microsoft Store signs packages it accepts. The identity values must match
# Partner Center; without them the package is only good for testing.
param(
  [Parameter(Mandatory = $true)][string]$Bundle,
  [string]$NodeMajor = "24",
  [string]$IdentityName = $env:MSIX_IDENTITY_NAME,
  [string]$Publisher = $env:MSIX_PUBLISHER,
  [string]$PublisherName = $env:MSIX_PUBLISHER_NAME,
  [string]$Out = "dist"
)
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"   # Invoke-WebRequest is very slow with the progress bar
$Here = $PSScriptRoot
$Repo = (Resolve-Path "$Here/../..").Path
$Bundle = (Resolve-Path $Bundle).Path
$Version = (Get-Content "$Repo/package.json" -Raw | ConvertFrom-Json).version
if (-not $IdentityName) { $IdentityName = "FamilyDashboardServer.Test"; Write-Host "::warning::MSIX_IDENTITY_NAME isn't set, so this package is for testing only" }
if (-not $Publisher) { $Publisher = "CN=Family Dashboard Test" }
if (-not $PublisherName) { $PublisherName = "Family Dashboard" }

$Work = Join-Path ([IO.Path]::GetTempPath()) ("fd-msix-" + [guid]::NewGuid())
$Layout = Join-Path $Work "layout"
New-Item -ItemType Directory -Force -Path $Layout, "$Layout/node", "$Layout/Assets", $Out | Out-Null

# 1. the server code
tar -xzf $Bundle -C $Work
if ($LASTEXITCODE -ne 0) { throw "couldn't unpack $Bundle" }
Move-Item (Join-Path $Work "family-dashboard-server-$Version") (Join-Path $Layout "app")

# 2. Node for Windows x64
$Base = "https://nodejs.org/dist/latest-v$NodeMajor.x"
$Sums = (Invoke-WebRequest "$Base/SHASUMS256.txt" -UseBasicParsing).Content
$Line = ($Sums -split "`n") | Where-Object { $_ -match "node-v[0-9.]+-win-x64\.zip$" } | Select-Object -First 1
$Hash, $File = ($Line.Trim() -split "\s+")
Invoke-WebRequest "$Base/$File" -OutFile "$Work/$File" -UseBasicParsing
if ((Get-FileHash "$Work/$File" -Algorithm SHA256).Hash -ne $Hash.ToUpper()) { throw "the Node download didn't match its checksum" }
Expand-Archive "$Work/$File" -DestinationPath "$Work/node-zip"
Copy-Item (Get-ChildItem "$Work/node-zip" -Recurse -Filter node.exe | Select-Object -First 1).FullName "$Layout/node/node.exe"
Write-Host "Node $(& "$Layout/node/node.exe" --version)"

# 3. FamilyDashboard.exe, with the C# compiler that comes with Windows
$Csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
# (csc wants backslashes: it reads "/" inside a path as the start of an option)
$Src = Join-Path $Here "FamilyDashboard.cs"
$Ico = Join-Path $Here "icon.ico"
$Exe = Join-Path $Layout "FamilyDashboard.exe"
& $Csc /nologo /target:winexe /optimize+ "/win32icon:$Ico" "/out:$Exe" $Src
if ($LASTEXITCODE -ne 0) { throw "FamilyDashboard.cs didn't compile" }
Copy-Item "$Layout/FamilyDashboard.exe" "$Layout/FamilyDashboardBackground.exe"

# 4. pictures and the manifest
Copy-Item "$Here/Assets/*" "$Layout/Assets/"
(Get-Content "$Here/AppxManifest.xml" -Raw) `
  -replace "__NAME__", $IdentityName `
  -replace "__PUBLISHER__", [Security.SecurityElement]::Escape($Publisher) `
  -replace "__PUBLISHER_NAME__", [Security.SecurityElement]::Escape($PublisherName) `
  -replace "__VERSION__", "$Version.0" |
  Set-Content "$Layout/AppxManifest.xml" -Encoding UTF8

# 5. pack it (makeappx checks the manifest too)
$MakeAppx = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin" -Recurse -Filter makeappx.exe |
  Where-Object { $_.FullName -match "\\x64\\" } | Sort-Object FullName -Descending | Select-Object -First 1
if (-not $MakeAppx) { throw "makeappx.exe (Windows SDK) not found" }
$Msix = Join-Path (Resolve-Path $Out).Path "Family-Dashboard-Server-$Version-windows-x64.msix"
& $MakeAppx.FullName pack /d $Layout /p $Msix /o
if ($LASTEXITCODE -ne 0) { throw "makeappx failed" }

# keep the unpacked folder next to it for the test step
$Unpacked = Join-Path (Resolve-Path $Out).Path "msix-layout"
if (Test-Path $Unpacked) { Remove-Item $Unpacked -Recurse -Force }
Move-Item $Layout $Unpacked
Remove-Item $Work -Recurse -Force
Write-Host $Msix
