param(
    [Parameter(Mandatory=$true)][string]$Notes,
    [switch]$PrepareOnly
)
$ErrorActionPreference='Stop'
Set-Location (Resolve-Path "$PSScriptRoot/../../..")
$dir=(Resolve-Path 'build').Path+'/uta-update'
New-Item -ItemType Directory -Path $dir -Force|Out-Null
$apk='dist/Demo-Uta-Native-beta.apk'
$sdk='build/tooling/android-build/android-15'
$java='build/tooling/jdk17.0.21_1/bin/java.exe'
function Read-ApkVersion([string]$file){
    $data=(& "$sdk/aapt.exe" dump badging $file|Select-Object -First 1)
    if($data -cnotmatch "^package: name='cn[.]anistart[.]uta' versionCode='([0-9]+)'"){throw 'Unexpected application'}
    return [int]$Matches[1]
}
function Read-Signer([string]$file){
    $cert=(& $java -jar "$sdk/lib/apksigner.jar" verify --print-certs $file|Select-String 'certificate SHA-256 digest').Line
    if(!$cert -or $LASTEXITCODE){throw 'APK verification failed'}
    return $cert
}
$old=if(Test-Path "$dir/published.json"){(Get-Content "$dir/published.json" -Raw|ConvertFrom-Json).versionCode}else{Read-ApkVersion $apk}
if(!(Test-Path "$dir/$old.apk")){
    if((Read-ApkVersion $apk) -ne $old){throw 'Missing previous APK'}
    Copy-Item $apk "$dir/$old.apk"
}
$previousCert=Read-Signer "$dir/$old.apk"
if((Get-Content native/mobile/build.gradle.kts -Raw) -notmatch 'versionCode\s*=\s*(\d+)' -or [int]$Matches[1] -le $old){throw 'Increase versionCode before publishing'}
pwsh -NoProfile -File native/mobile/build.ps1
if($LASTEXITCODE){throw 'Build failed'}
$v=Read-ApkVersion $apk
if($v -le $old){throw "Version $v must be greater than $old"}
if((Read-Signer $apk) -ne $previousCert){throw 'Signer mismatch'}
Copy-Item $apk "$dir/$v.apk" -Force
$env:PYTHONPATH='build/update-tools'
python native/mobile/updates/delta.py $dir $v $old $Notes
if($LASTEXITCODE){throw 'Delta generation failed'}
$env:UTA_VERIFY_DIR=$dir
$env:JAVA_HOME=(Resolve-Path build/tooling/jdk17.0.21_1).Path
$env:ANDROID_HOME=(Resolve-Path build/tooling/mobile-sdk).Path
$env:GRADLE_USER_HOME=(Resolve-Path build/tooling/gradle-home).Path
$env:CLASSPATH=$null
& build/tooling/gradle-8.11.1/bin/gradle.bat -p native/mobile testDebugUnitTest --tests cn.anistart.uta.DeltaTest --rerun --console=plain
if($LASTEXITCODE){throw 'Patch verification failed'}
if($PrepareOnly){return}
$files=@("$dir/$v.apk","$dir/latest.json","$PSScriptRoot/activate.py")
if((Get-Content "$dir/latest.json" -Raw|ConvertFrom-Json).patch){$files+="$dir/$old-$v.dut"}
scp -o StrictHostKeyChecking=yes @files root@anistart.cn:/opt/demo-uta/updates/stage/
if($LASTEXITCODE){throw 'Upload failed'}
ssh -o StrictHostKeyChecking=yes root@anistart.cn 'python3 /opt/demo-uta/updates/stage/activate.py'
if($LASTEXITCODE){throw 'Activation failed'}
Copy-Item "$dir/latest.json" "$dir/published.json" -Force
