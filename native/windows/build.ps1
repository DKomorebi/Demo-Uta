$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '../..')
$web='build/tooling/webview2'
$out='build/windows/Demo-Uta'
New-Item -Path $out,'dist' -ItemType Directory -Force | Out-Null
node native/icon.mjs
if($LASTEXITCODE){ throw 'Icon build failed' }
Copy-Item -LiteralPath build/runtime -Destination $out -Recurse -Force
Copy-Item -LiteralPath "$web/../node-license.txt" -Destination $out
Copy-Item -LiteralPath (Get-Command node.exe).Source -Destination "$out\node.exe"
Copy-Item -LiteralPath "$web/runtimes/win-x64/native/WebView2Loader.dll","$web/lib/net462/Microsoft.Web.WebView2.Core.dll","$web/lib/net462/Microsoft.Web.WebView2.WinForms.dll","$web/LICENSE.txt","$web/NOTICE.txt" -Destination $out
$csc="$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
$out = (Resolve-Path -LiteralPath $out).Path
& $csc /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /win32icon:build\icon.ico /win32manifest:native\windows\app.manifest /out:"$out\Demo-Uta.exe" /reference:"$out\Microsoft.Web.WebView2.Core.dll" /reference:"$out\Microsoft.Web.WebView2.WinForms.dll" native\windows\DemoUta.cs
if($LASTEXITCODE){throw 'Windows compile failed'}
tar.exe -a -cf dist/Demo-Uta-Windows-x64.zip -C build/windows Demo-Uta
if($LASTEXITCODE){throw 'Archive failed'}
Get-Item dist/Demo-Uta-Windows-x64.zip | Format-Table Name,Length
