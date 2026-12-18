$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '../..')
$root="build/android"
$sdk="build/tooling/android-build/android-15"
$platform="build/tooling/android-platform/android-35/android.jar"
function Confirm-ToolExit([string]$action) { if ($LASTEXITCODE -ne 0) {throw "$action failed ($LASTEXITCODE)"} }
New-Item -ItemType Directory -Force -Path "$root/res/drawable-nodpi","$root/classes","$root/assets","$root/payload","dist" | Out-Null
node native/icon.mjs
Confirm-ToolExit 'Icon'
Copy-Item build/icon.png "$root/res/drawable-nodpi/icon.png" -Force
Copy-Item build/icon-foreground.png "$root/res/drawable-nodpi/icon_foreground.png" -Force
Copy-Item native/android/res/* "$root/res" -Recurse -Force
& "$sdk/aapt2.exe" compile --dir "$root/res" -o "$root/res.zip"
Confirm-ToolExit 'Resources'
Copy-Item -LiteralPath build/tooling/libnode-license.txt,build/tooling/libcxx-license.txt -Destination "$root/assets"
jar.exe cfM "$root/assets/bundle.zip" -C build/runtime .
Confirm-ToolExit 'Assets'
& "$sdk/aapt2.exe" link -o "$root/unsigned.apk" -I $platform --manifest native/android/AndroidManifest.xml -A "$root/assets" "$root/res.zip"
Confirm-ToolExit 'Manifest'
javac.exe -Xlint:-options -source 8 -target 8 -encoding UTF-8 -bootclasspath "$platform;$sdk/core-lambda-stubs.jar" -d "$root/classes" native/android/MainActivity.java
Confirm-ToolExit 'Java'
$classes=(Get-ChildItem "$root/classes" -Recurse -Filter *.class).FullName
java.exe -cp "$sdk/lib/d8.jar" com.android.tools.r8.D8 --lib $platform --release --min-api 28 --output "$root/payload" $classes
Confirm-ToolExit 'DEX'
jar.exe uf "$root/unsigned.apk" -C "$root/payload" classes.dex -C "$root/payload" lib
Confirm-ToolExit 'APK'
& "$sdk/zipalign.exe" -f -P 16 4 "$root/unsigned.apk" "$root/aligned.apk"
Confirm-ToolExit 'Alignment'
$keys='native/android/.signing'
New-Item -ItemType Directory -Path $keys -Force | Out-Null
$store="$keys/uta.p12"
$pass="$keys/password"
if(!(Test-Path $store)){
  if(Test-Path $pass){throw 'Signing key missing. Restore your key first.'}
  node -e "require('fs').writeFileSync(process.argv[1],require('crypto').randomBytes(32).toString('hex'))" $pass
  keytool.exe -genkeypair -noprompt -keystore $store -storetype PKCS12 -storepass:file $pass -keyalg RSA -keysize 3072 -validity 10000 -alias demo-uta -dname 'CN=Demo-Uta, O=Anistart'
  Confirm-ToolExit 'Signing key'
}
$apk="dist/Demo-Uta-Android.apk"
java.exe -jar "$sdk/lib/apksigner.jar" sign --ks $store --ks-pass "file:$pass" --ks-key-alias demo-uta --v4-signing-enabled false --out $apk "$root/aligned.apk"
Confirm-ToolExit 'Signing'
java.exe -jar "$sdk/lib/apksigner.jar" verify --verbose $apk
Confirm-ToolExit 'Signature verification'
& "$sdk/aapt.exe" dump badging $apk | Select-String "package:|native-code:|launchable-activity|sdkVersion"
Get-Item $apk | Format-Table Name,Length
