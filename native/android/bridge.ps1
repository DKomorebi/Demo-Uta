$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '../..')
$zig=(Resolve-Path build/tooling/zig/zig-windows-x86_64-0.13.0/zig.exe).Path
$env:ZIG_LOCAL_CACHE_DIR = Join-Path (Get-Location) 'build/zig-local'
$env:ZIG_GLOBAL_CACHE_DIR = Join-Path (Get-Location) 'build/zig-global'
$jdk=(Get-Item (Get-Command javac.exe).Source).Directory.Parent.FullName
New-Item -ItemType Directory -Force -Path build/android/include | Out-Null
Set-Content build/android/include/stdio.h -Value '/* JNI declarations use no stdio functions. */' -Encoding ascii
foreach($abi in @('arm64-v8a','x86_64')){
  $target=if($abi -eq 'arm64-v8a'){'aarch64-linux-android'}else{'x86_64-linux-android'}
  $folder="build/android/payload/lib/$abi"
  New-Item -ItemType Directory -Force -Path $folder | Out-Null
  Copy-Item -LiteralPath "build/tooling/libnode/bin/$abi/libnode.so","build/tooling/cxx/$abi/libc++_shared.so" -Destination $folder
  & $zig cc -target $target -Ibuild/android/include "-I$jdk/include" -Inative/android -fPIC -Os -fno-stack-protector -nostdlib -c native/android/bridge.c -o "build/android/$abi.o"
  if($LASTEXITCODE){throw 'JNI compile failed'}
  & $zig ld.lld -shared -z max-page-size=16384 -soname libuta.so "build/android/$abi.o" "$folder/libnode.so" -o "$folder/libuta.so"
  if($LASTEXITCODE){throw 'JNI link failed'}
}
