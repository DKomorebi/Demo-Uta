param([switch]$WindowsOnly)
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$dir = if ($WindowsOnly) { "build/windows/tooling" } else { "build/tooling" }
New-Item -ItemType Directory -Path $dir -Force | Out-Null
function Get-BuildDependency($name,$url,$sha) {
    $archive=Join-Path $dir $name
    if(!(Test-Path -LiteralPath $archive)){
        curl.exe -fsSL --retry 2 --connect-timeout 20 --max-time 600 -o "$archive.part" $url
        if($LASTEXITCODE){throw "Download failed: $name"}
        Rename-Item -LiteralPath "$archive.part" -NewName $name
    }
    if((Get-FileHash $archive).Hash -ne $sha){throw "Checksum mismatch: $name"}
    if($name.EndsWith('.txt')){return}
    $dest=Join-Path $dir $name.Split('.')[0]
    if(Test-Path "$dest/.extracted"){return}
    New-Item -ItemType Directory -Path $dest -Force | Out-Null
    tar.exe -xf $archive -C $dest
    if($LASTEXITCODE){throw "Unpack failed: $name"}
    Set-Content "$dest/.extracted" $sha
}
Get-BuildDependency webview2.zip 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3405.78/microsoft.web.webview2.1.0.3405.78.nupkg' 'D035807B2AABA871E8C014759626F566E96934E6CE6F0587056EE81D5228C373'
Get-BuildDependency esbuild.tgz 'https://registry.npmjs.org/@esbuild/win32-x64/-/win32-x64-0.25.9.tgz' '50619ABAA7D4534A77F56396C7FB6AE64FF2BB17B57D9AF24EC1F3051FBD0D38'
Get-BuildDependency sqljs.tgz 'https://registry.npmjs.org/sql.js/-/sql.js-1.13.0.tgz' '6D70E68446DF85AC8F56E34DD10986CFE1182335CB0F071B71B3F007BC33394A'
Get-BuildDependency node-license.txt 'https://raw.githubusercontent.com/nodejs/node/v24.24.0/LICENSE' '0D3371E921EA91519C5FB046F169EB2FB3AC3A9CEE53D06A7E87604425DC491B'
if ($WindowsOnly) { return }
Get-BuildDependency android-build.zip 'https://dl.google.com/android/repository/build-tools_r35_windows.zip' '5753C679A1B90BCF6FBC9945A2CE39DFB9E74F1DF0831A1E1866AE5B594326F0'
Get-BuildDependency android-platform.zip 'https://dl.google.com/android/repository/platform-35_r02.zip' '0988CACAD01B38A18A47BAC14A0695F246BC76C1B06C0EEB8EB0DC825AB0C8E0'
Get-BuildDependency libnode.zip 'https://github.com/nodejs-mobile/nodejs-mobile/releases/download/v18.20.4/nodejs-mobile-v18.20.4-android.zip' 'BD7321EAA1A7602FBE0BB87302DF2D79D87835CF4363FBDD17C350DBB485C2AF'
Get-BuildDependency zig.zip 'https://ziglang.org/download/0.13.0/zig-windows-x86_64-0.13.0.zip' 'D859994725EF9402381E557C60BB57497215682E355204D754EE3DF75EE3C158'
Get-BuildDependency libnode-license.txt 'https://raw.githubusercontent.com/nodejs-mobile/nodejs-mobile/v18.20.4/LICENSE' '66233B87054D6BCA9B0C2F23B027BB2CAF1EBD961A6F981616D098DADE33AF34'
Get-BuildDependency libcxx-license.txt 'https://raw.githubusercontent.com/llvm/llvm-project/llvmorg-18.1.8/libcxx/LICENSE.TXT' '539DD7AED86E8A4F12CBDD0E6C50C189C7D74847E4FECC64CE2C6EE3A01DA38B'
python native/android/cxx.py
if($LASTEXITCODE){throw 'Android C++ extraction failed'}
