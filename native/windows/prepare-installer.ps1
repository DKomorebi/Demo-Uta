$ErrorActionPreference = 'Stop'
$tools = Join-Path $PSScriptRoot '../../build/windows/tooling'
$installer = Join-Path $tools 'innosetup-6.7.4.exe'
$target = Join-Path $tools 'inno-6.7.4'
$hash = 'A549929319F9120716677C685535CA4671E4B937B5FDC87E2585F32D8EB30E8C'
New-Item -ItemType Directory -Path $tools -Force | Out-Null
if (!(Test-Path -LiteralPath $installer)) {
    curl.exe -fsSL --retry 2 --connect-timeout 20 --max-time 300 -o "$installer.part" 'https://github.com/jrsoftware/issrc/releases/download/is-6_7_4/innosetup-6.7.4.exe'
    if ($LASTEXITCODE) { throw 'Inno Setup 下载失败' }
    if ((Get-FileHash "$installer.part").Hash -ne $hash) { throw 'Inno Setup 下载校验失败' }
    Move-Item -LiteralPath "$installer.part" -Destination $installer
}
if ((Get-FileHash $installer).Hash -ne $hash) { throw 'Inno Setup 缓存校验失败' }
if (!(Test-Path "$target/ISCC.exe")) {
    $argsList = '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /CURRENTUSER /PORTABLE=1 /NOICONS /DIR="' + $target + '"'
    $process = Start-Process $installer -ArgumentList $argsList -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Inno Setup 准备失败 ($($process.ExitCode))" }
}
$language = Join-Path $tools 'ChineseSimplified.isl'
if (!(Test-Path -LiteralPath $language)) {
    curl.exe -fsSL --retry 2 --connect-timeout 20 --max-time 90 -o "$language.part" 'https://raw.githubusercontent.com/jrsoftware/issrc/is-6_7_4/Files/Languages/Unofficial/ChineseSimplified.isl'
    if ($LASTEXITCODE) { throw '安装器中文语言包下载失败' }
    Move-Item -LiteralPath "$language.part" -Destination $language
}
if ((Get-FileHash $language).Hash -ne '7D544B9BB1D142CFA11F2E5D3CC8ABE2E55F8E066C5124E3772675AA236E1278') {
    throw '安装器中文语言包校验失败'
}
Join-Path $target 'ISCC.exe'
