param([switch]$PortableOnly)
$ErrorActionPreference = 'Stop'
$desktop = & "$PSScriptRoot/version.ps1"
$root = (Resolve-Path "$PSScriptRoot/../..").Path
$node = (Get-Command node.exe).Source
$version = & $node -p 'process.version + "/" + process.arch'
if ($version -ne 'v24.24.0/x64') {
    throw "Windows 打包需要 Node.js v24.24.0 x64，与随包许可一致。当前为 $version"
}

$stage = $null
Push-Location $root
try {
    & "$root/native/prepare.ps1" -WindowsOnly
    $tools = "$root/build/windows/tooling"
    if (!$PortableOnly) { $iscc = & "$PSScriptRoot/prepare-installer.ps1" }
    $web = "$tools/webview2"
    $stage = (New-Item -ItemType Directory -Path "build/windows/stage-$([guid]::NewGuid().ToString('N'))").FullName
    $out = Join-Path $stage 'Demo-Uta'
    New-Item -ItemType Directory -Path $out, "$stage/native", "$stage/build/tooling", "$stage/prisma", "$stage/public", "$stage/assets" | Out-Null

    # 在独立工作目录运行共享脚本，Prisma、图标和 runtime 都不会写入其他目标。
    Copy-Item src, package.json, tsconfig.json, tailwind.config.ts -Destination $stage -Recurse
    Copy-Item native/runtime, native/*.mjs, native/client.jsx, native/index.html -Destination "$stage/native" -Recurse
    Copy-Item prisma/schema.prisma "$stage/prisma"
    Copy-Item public/brand, public/vocal-reduction.js -Destination "$stage/public" -Recurse
    Copy-Item assets/mail-vinyl.gif "$stage/assets"
    Copy-Item "$tools/esbuild", "$tools/sqljs" -Destination "$stage/build/tooling" -Recurse
    $modules = New-Item -ItemType Junction -Path "$stage/node_modules" -Target "$root/node_modules"
    Push-Location $stage
    try {
        & $node native/bundle.mjs
        if ($LASTEXITCODE) { throw 'Windows runtime 打包失败' }
    } finally {
        Pop-Location
        $modules.Delete()
    }
    Move-Item -LiteralPath "$stage/build/runtime" -Destination "$out/runtime"
    $about = Get-Content "$out/runtime/about.json" -Raw | ConvertFrom-Json -AsHashtable
    # GitHub 限流时沿用本机最近一次成功构建的头像，不影响 Web 和 Android。
    $avatars = Join-Path $tools 'contributors.json'
    if ($about.contributors.avatars.Count) {
        $about.contributors | ConvertTo-Json -Depth 4 | Set-Content $avatars -Encoding utf8
    } elseif (!$about.contributors -and (Test-Path $avatars)) {
        try {
            $about.contributors = Get-Content $avatars -Raw | ConvertFrom-Json -AsHashtable
            Write-Host 'Windows 关于页使用本地贡献者缓存'
        } catch { Write-Warning '贡献者缓存无法读取，保留文字入口' }
    }
    $about.windowsVersion = $desktop.Version
    $history = Get-Content "$PSScriptRoot/releases.json" -Raw | ConvertFrom-Json
    if ($history[0].version -cne $desktop.Version -or !$history[0].changes.Count) {
        throw '请在 native/windows/releases.json 首项填写当前 Windows 版本的更新内容'
    }
    $about.windowsHistory = @($history)
    $about | ConvertTo-Json -Depth 20 -Compress | Set-Content "$out/runtime/about.json" -Encoding utf8
    @"
using System.Reflection;
[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8")]
[assembly: AssemblyTitle("Demo-Uta")]
[assembly: AssemblyProduct("Demo-Uta for Windows")]
[assembly: AssemblyVersion("$($desktop.FileVersion)")]
[assembly: AssemblyFileVersion("$($desktop.FileVersion)")]
[assembly: AssemblyInformationalVersion("$($desktop.Version)")]
"@ | Set-Content "$stage/Version.cs" -Encoding utf8
    Get-Content "$PSScriptRoot/titlebar.css" -Raw | Add-Content "$out/runtime/app.css" -Encoding utf8
    Copy-Item $node, "$tools/node-license.txt", "$web/runtimes/win-x64/native/WebView2Loader.dll",
        "$web/lib/net462/Microsoft.Web.WebView2.Core.dll", "$web/lib/net462/Microsoft.Web.WebView2.WinForms.dll",
        "$web/LICENSE.txt", "$web/NOTICE.txt" -Destination $out

    $compiler = "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    $sources = (Get-ChildItem "$PSScriptRoot/*.cs" -File).FullName + @((Join-Path $stage 'Version.cs'))
    $framework = Split-Path $compiler
    $metadata = "$env:WINDIR/System32/WinMetadata"
    $mediaRefs = @(
        "/reference:$framework/System.Runtime.InteropServices.WindowsRuntime.dll",
        "/reference:$framework/System.Runtime.dll", "/reference:$framework/System.Runtime.WindowsRuntime.dll",
        "/reference:$metadata/Windows.Foundation.winmd", "/reference:$metadata/Windows.Media.winmd",
        "/reference:$metadata/Windows.Storage.winmd"
    )
    & $node "$PSScriptRoot/settings-icon.mjs" "$stage/build/settings.png"
    if ($LASTEXITCODE) { throw '标题栏设置图标生成失败' }
    & $compiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/resource:$PSScriptRoot/preferences.js,preferences.js" `
        "/resource:$stage/build/settings.png,settings.png" `
        /win32icon:"$stage/build/icon.ico" /win32manifest:"$PSScriptRoot/app.manifest" `
        /out:"$out/Demo-Uta.exe" /reference:System.Web.Extensions.dll /reference:System.Net.Http.dll `
        /reference:"$out/Microsoft.Web.WebView2.Core.dll" /reference:"$out/Microsoft.Web.WebView2.WinForms.dll" $mediaRefs $sources
    if ($LASTEXITCODE) { throw 'Windows 编译失败' }

    $packages = New-Item -ItemType Directory -Path "$stage/packages"
    $archive = "$($desktop.Name)-Portable.zip"
    tar.exe -a -cf "$packages/$archive" -C $stage Demo-Uta
    if ($LASTEXITCODE) { throw 'Windows 压缩失败' }
    if (!$PortableOnly) {
        & $node "$PSScriptRoot/wizard.mjs" "$stage/build"
        if ($LASTEXITCODE) { throw '安装向导图标生成失败' }
        & $iscc /Q "/DDesktopVersion=$($desktop.Version)" "/DFileVersion=$($desktop.FileVersion)" `
            "/DSourceRoot=$out" "/DOutputRoot=$packages" "/DPackageName=$($desktop.Name)" `
            "/DChineseLanguage=$tools/ChineseSimplified.isl" "$PSScriptRoot/installer.iss"
        if ($LASTEXITCODE) { throw 'Windows 安装器构建失败' }
    }
    $dest = "dist/windows/$($desktop.Version)"
    if ($PortableOnly) { $dest += '/portable' }
    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    Get-ChildItem $packages -File | Sort-Object Name | ForEach-Object {
        "$((Get-FileHash $_.FullName).Hash.ToLowerInvariant())  $($_.Name)"
    } | Set-Content "$packages/SHA256SUMS.txt" -Encoding ascii
    Get-ChildItem $packages -File | Move-Item -Destination $dest -Force
    @(
        foreach ($change in $history[0].changes) { "- $change" }
        ""
        'Windows x64 · 需要 Microsoft Edge WebView2。'
        '安装版请从托盘退出后运行 Setup.exe 覆盖安装，便携版请将 Portable.zip 解压到新目录。两者均保留当前用户的数据。'
        '文件暂未签名。可使用 Get-FileHash 核对 SHA256SUMS.txt 中的 SHA-256。'
    ) | Set-Content "$dest/RELEASE.md" -Encoding utf8
    Get-ChildItem $dest -File | Format-Table Name, Length
} finally {
    Pop-Location
    # 仅清除此轮新建的临时目录，不跟随项目依赖的目录联接。
    if ($stage -and (Split-Path $stage) -eq (Join-Path $root 'build/windows') -and
        !(Test-Path "$stage/node_modules") -and (Split-Path $stage -Leaf) -match '^stage-[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $stage -Recurse -Force
    }
}
