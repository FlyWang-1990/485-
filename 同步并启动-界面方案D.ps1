$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$sourceUi = Join-Path $root '界面方案D'
$baseRelease = Join-Path $root '实物测试版\更新版-20261126'
$targetRelease = Join-Path $root '实物测试版\当前调试版-界面方案D'
$targetUi = Join-Path $targetRelease 'ui'
$targetExe = Join-Path $targetRelease 'Linkbus485.exe'

Get-Process Linkbus485 -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -eq $targetExe } |
    Stop-Process -Force

if (-not (Test-Path $targetRelease)) {
    New-Item -ItemType Directory -Path $targetRelease | Out-Null
    Get-ChildItem $baseRelease -Force |
        Where-Object { $_.Name -ne 'ui' } |
        Copy-Item -Destination $targetRelease -Recurse -Force
}

if (Test-Path $targetUi) {
    Remove-Item -LiteralPath $targetUi -Recurse -Force
}
Copy-Item -LiteralPath $sourceUi -Destination $targetUi -Recurse -Force

$indexPath = Join-Path $targetUi 'index.html'
$version = Get-Date -Format 'yyyyMMddHHmmss'
$html = [IO.File]::ReadAllText($indexPath)
$html = [regex]::Replace(
    $html,
    '(?<attr>(?:href|src)="\./[^"?]+\.(?:css|js))(?:\?v=[^"&]+)?"',
    '${attr}?v=' + $version + '"')
[IO.File]::WriteAllText($indexPath, $html, [Text.UTF8Encoding]::new($false))

Start-Process -FilePath $targetExe -WorkingDirectory $targetRelease
Write-Host "已同步并启动：$targetExe"