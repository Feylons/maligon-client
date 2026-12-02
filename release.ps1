param(
    [string]$Version = "",
    [switch]$Publish
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$WinDir = Join-Path $RootDir "Windows"
$TauriConfPath = Join-Path $WinDir "src-tauri\tauri.conf.json"
$PkgJsonPath = Join-Path $WinDir "package.json"
$CargoTomlPath = Join-Path $WinDir "src-tauri\Cargo.toml"

$Utf8NoBom = New-Object System.Text.UTF8Encoding $false

if (-not [string]::IsNullOrWhiteSpace($Version)) {
    $Version = $Version.TrimStart("v")
    Write-Host "Bumping version to $Version..." -ForegroundColor Cyan

    # Update tauri.conf.json
    $tauriConf = [System.IO.File]::ReadAllText($TauriConfPath, $Utf8NoBom)
    $tauriConf = [regex]::Replace($tauriConf, '"version":\s*"[^"]+"', "`"version`": `"$Version`"", 1)
    [System.IO.File]::WriteAllText($TauriConfPath, $tauriConf, $Utf8NoBom)

    # Update package.json
    $pkgJson = [System.IO.File]::ReadAllText($PkgJsonPath, $Utf8NoBom)
    $pkgJson = [regex]::Replace($pkgJson, '"version":\s*"[^"]+"', "`"version`": `"$Version`"", 1)
    [System.IO.File]::WriteAllText($PkgJsonPath, $pkgJson, $Utf8NoBom)

    # Update Cargo.toml
    $cargoToml = [System.IO.File]::ReadAllText($CargoTomlPath, $Utf8NoBom)
    $cargoToml = [regex]::Replace($cargoToml, '(?m)^version\s*=\s*"[^"]+"', "version = `"$Version`"", 1)
    [System.IO.File]::WriteAllText($CargoTomlPath, $cargoToml, $Utf8NoBom)
} else {
    $Version = (Get-Content $TauriConfPath -Raw | ConvertFrom-Json).version
}

Write-Host "Stopping running maligon-vpn.exe (if any)..." -ForegroundColor Yellow
taskkill /F /IM maligon-vpn.exe /T 2>$null | Out-Null

Write-Host "Building Maligon VPN v$Version (EXE + NSIS + MSI)..." -ForegroundColor Cyan
Push-Location $WinDir
try {
    npx.cmd tauri build
    if ($LASTEXITCODE -ne 0) {
        throw "Tauri build failed with exit code $LASTEXITCODE"
    }
} finally {
    Pop-Location
}

$OutDir = Join-Path $RootDir "release\v$Version"
if (Test-Path $OutDir) {
    Remove-Item $OutDir -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$Artifacts = @()

$PortableSrc = Join-Path $WinDir "src-tauri\target\release\maligon-vpn.exe"
if (Test-Path $PortableSrc) {
    $dst = Join-Path $OutDir "Maligon-VPN-$Version-portable.exe"
    Copy-Item $PortableSrc $dst
    $Artifacts += Get-Item $dst
}

$NsisDir = Join-Path $WinDir "src-tauri\target\release\bundle\nsis"
Get-ChildItem "$NsisDir\*.exe" -ErrorAction SilentlyContinue | ForEach-Object {
    $dst = Join-Path $OutDir $_.Name
    Copy-Item $_.FullName $dst
    $Artifacts += Get-Item $dst
}

$MsiDir = Join-Path $WinDir "src-tauri\target\release\bundle\msi"
Get-ChildItem "$MsiDir\*.msi" -ErrorAction SilentlyContinue | ForEach-Object {
    $dst = Join-Path $OutDir $_.Name
    Copy-Item $_.FullName $dst
    $Artifacts += Get-Item $dst
}

$Sums = @()
foreach ($File in $Artifacts) {
    $Hash = (Get-FileHash -Path $File.FullName -Algorithm SHA256).Hash.ToLower()
    $Line = "$Hash  $($File.Name)"
    $Sums += $Line
    [System.IO.File]::WriteAllText("$($File.FullName).sha256", "$Line`n", $Utf8NoBom)
}

$SumsPath = Join-Path $OutDir "SHA256SUMS.txt"
[System.IO.File]::WriteAllText($SumsPath, (($Sums -join "`n") + "`n"), $Utf8NoBom)

Write-Host "`nRelease v$Version built in: $OutDir" -ForegroundColor Green
Write-Host "SHA-256 checksums:" -ForegroundColor Cyan
Get-Content $SumsPath

if ($Publish) {
    $Tag = "v$Version"
    Write-Host "`nTagging and pushing $Tag to origin..." -ForegroundColor Cyan
    Push-Location $RootDir
    try {
        git add -A
        $changes = git status --porcelain
        if (-not [string]::IsNullOrWhiteSpace($changes)) {
            git commit -m "release: $Tag"
        }
        git tag -f -a $Tag -m "Release $Tag"
        git push origin main --tags
    } finally {
        Pop-Location
    }
}
