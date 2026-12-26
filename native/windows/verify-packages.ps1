param([switch]$Smoke)
$ErrorActionPreference = 'Stop'
$desktop = & "$PSScriptRoot/version.ps1"
$root = (Resolve-Path "$PSScriptRoot/../..").Path
$dir = "$root/dist/windows/$($desktop.Version)"
$portable = "$($desktop.Name)-Portable.zip"
$setup = "$($desktop.Name)-Setup.exe"
$manifest = @(Get-Content "$dir/SHA256SUMS.txt")
if (!(Test-Path "$dir/RELEASE.md")) { throw '缺少 Windows 发布说明' }
if ($manifest.Count -ne 2) { throw 'Windows 发布清单应包含安装包和便携版' }
foreach ($name in $portable, $setup) {
    $hash = (Get-FileHash -LiteralPath "$dir/$name").Hash.ToLowerInvariant()
    if ($manifest -cnotcontains "$hash  $name") { throw "校验失败 $name" }
}

function Confirm-WindowsVersion($file) {
    $info = (Get-Item -LiteralPath $file).VersionInfo
    if ($info.ProductVersion.Trim() -cne $desktop.Version -or $info.FileVersion.Trim() -cne $desktop.FileVersion) {
        throw "版本不匹配 $file"
    }
}

Confirm-WindowsVersion "$dir/$setup"
$zip = [IO.Compression.ZipFile]::OpenRead("$dir/$portable")
$temp = New-TemporaryFile
try {
    foreach ($file in 'Demo-Uta.exe', 'node.exe', 'WebView2Loader.dll', 'runtime/app.js', 'runtime/server.cjs',
        'runtime/about.json', 'runtime/NOTICES.txt', 'runtime/node_modules/@nikkei/napi-sudachi/resources/system.dic') {
        if (!$zip.GetEntry("Demo-Uta/$file")) { throw "缺少 $file" }
    }
    [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry('Demo-Uta/Demo-Uta.exe'), $temp.FullName, $true)
    Confirm-WindowsVersion $temp.FullName
    $reader = [IO.StreamReader]::new($zip.GetEntry('Demo-Uta/runtime/about.json').Open())
    try { $about = $reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
    if ($about.windowsHistory[0].version -cne $desktop.Version -or $about.windowsVersion -cne $desktop.Version -or $about.version -ne (Get-Content "$root/package.json" -Raw | ConvertFrom-Json).version) {
        throw '关于页版本不匹配'
    }
    if ($env:GITHUB_ACTIONS -eq 'true' -and $about.commit -cne $env:GITHUB_SHA) { throw '构建提交不匹配' }
} finally {
    $zip.Dispose()
    Remove-Item -LiteralPath $temp.FullName
}
if ($Smoke) {
    $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
    $folder = [IO.Directory]::CreateTempSubdirectory('demo-uta-smoke-')
    try {
        Expand-Archive -LiteralPath "$dir/$portable" -DestinationPath $folder.FullName
        $app = Start-Process "$($folder.FullName)/Demo-Uta/Demo-Uta.exe" -ArgumentList '--smoke' -WindowStyle Hidden -PassThru
        if (!$app.WaitForExit(60000)) {
            $app.Kill($true)
            $app.WaitForExit()
            throw 'Windows 启动检查超时'
        }
        if ($app.ExitCode -ne 0) { throw 'Windows 启动检查失败' }
    } finally {
        if ($folder.Parent.FullName -eq $tempRoot -and $folder.Name.StartsWith('demo-uta-smoke-')) {
            Remove-Item -LiteralPath $folder.FullName -Recurse -Force
        }
    }
}
"Windows $($desktop.Version) / Web $($about.version) · 文件和版本校验通过"
