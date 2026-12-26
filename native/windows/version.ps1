param([string]$Tag)
$ErrorActionPreference = 'Stop'
$version = (Get-Content -LiteralPath "$PSScriptRoot/version.json" -Raw | ConvertFrom-Json).version
if ($version -isnot [string] -or $version -cnotmatch '\A(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})(?:-beta\.([1-9]\d{0,4}))?\z') {
    throw 'Windows 版本应为 X.Y.Z 或 X.Y.Z-beta.N'
}
# 同一版本的正式版始终高于所有 Beta，四段值均适用于 csc 和 Inno Setup。
$revision = if ($Matches[4]) { [int]$Matches[4] } else { 65534 }
if ([int]$Matches[1] -gt 65534 -or [int]$Matches[2] -gt 65534 -or [int]$Matches[3] -gt 65534 -or
    ($Matches[4] -and $revision -ge 65534)) { throw 'Windows 版本号超出范围' }
$expected = "windows-v$version"
if ($Tag -and $Tag -cne $expected) { throw "Windows 标签应为 $expected" }
[pscustomobject]@{
    Version = $version
    FileVersion = "$($version.Split('-')[0]).$revision"
    Tag = $expected
    Name = "Demo-Uta-Windows-x64-$version"
}
