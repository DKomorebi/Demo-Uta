param([switch]$TestOnly)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$env:CLASSPATH=$null
$tools=(Resolve-Path '../../build/tooling').Path
$sdk="$tools/mobile-sdk"
foreach($pair in @(@("platforms/android-35","android-platform/android-35"),@("build-tools/35.0.0","android-build/android-15"))){
  $link=Join-Path $sdk $pair[0]
  if(!(Test-Path $link)){
    New-Item -ItemType Directory -Force -Path (Split-Path $link) | Out-Null
    New-Item -ItemType Junction -Path $link -Target (Join-Path $tools $pair[1]) | Out-Null
  }
}
$env:ANDROID_HOME=$sdk
$env:GRADLE_USER_HOME="$tools/gradle-home"
$jdk=Get-ChildItem "$tools/jdk*","$tools/amazon*" -Directory | Where-Object {Test-Path "$($_.FullName)/bin/java.exe"} | Sort-Object Name -Descending | Select-Object -First 1
if($jdk){$env:JAVA_HOME=$jdk.FullName}
$gradle="$tools/gradle-8.11.1/bin/gradle.bat"
if(!(Test-Path $gradle)){$gradle='gradle'}
$icons='src/main/res/drawable-nodpi'
New-Item -ItemType Directory -Force -Path $icons | Out-Null
if(!(Test-Path '../../build/icon-foreground.png')){Push-Location ../..; node native/icon.mjs; Pop-Location}
Copy-Item ../../build/icon-foreground.png "$icons/icon_foreground.png" -Force
Copy-Item ../../build/icon.png "$icons/icon.png" -Force
# Keep legacy Java entries in the host PATH out of Gradle's worker JVM.
if($gradle -eq 'gradle'){$gradle=(Get-Command gradle -ErrorAction Stop).Source}
$env:Path="$env:JAVA_HOME/bin;$env:SystemRoot/system32;$env:SystemRoot"
if($TestOnly){ & $gradle testDebugUnitTest --console=plain;exit $LASTEXITCODE }
& $gradle testDebugUnitTest assembleRelease --console=plain
if($LASTEXITCODE){throw 'Gradle build failed'}
$keys='../android/.signing'
$apk='../../dist/Demo-Uta-Native-beta.apk'
New-Item -ItemType Directory -Force -Path ../../dist | Out-Null
$signer="$sdk/build-tools/35.0.0/lib/apksigner.jar"
& "$env:JAVA_HOME/bin/java.exe" -jar $signer sign --ks "$keys/uta.p12" --ks-pass "file:$keys/password" --ks-key-alias demo-uta --v4-signing-enabled false --out $apk (Resolve-Path 'build/outputs/apk/release/*-release-unsigned.apk').Path
if($LASTEXITCODE){throw 'Signing failed'}
& "$env:JAVA_HOME/bin/java.exe" -jar $signer verify --verbose $apk
if($LASTEXITCODE){throw 'Signature verification failed'}
Get-Item $apk

