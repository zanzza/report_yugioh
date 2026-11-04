<#
  Build local de l'APK (release, signé avec la clé debug : suffisant pour un
  usage personnel). Le JS est embarqué : l'app tourne sans Metro ni PC.

  Usage :  npm run build:apk
           npm run build:apk -- -AllAbis   # toutes les architectures (plus long)
  Résultat : dist-apk/report_yugioh.apk
#>
param([switch]$AllAbis)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

# --- SDK Android : ANDROID_HOME peut pointer vers un dossier inexistant ------
$sdkCandidates = @(@($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, "$env:LOCALAPPDATA\Android\Sdk") |
  Where-Object { $_ -and (Test-Path "$_\platforms") })
if (-not $sdkCandidates) { throw "SDK Android introuvable. Installe Android Studio (SDK Manager) puis relance." }
$env:ANDROID_HOME = $sdkCandidates[0]
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
Write-Host "SDK Android : $env:ANDROID_HOME"

# --- JDK : Gradle/AGP supportent mal les JDK trop récents, on cherche 17-21 ---
function Get-JavaMajor($home_) {
  $exe = Join-Path $home_ 'bin\java.exe'
  if (-not (Test-Path $exe)) { return 0 }
  # `java -version` écrit sur stderr : on le lit via cmd pour ne pas lever d'erreur.
  $line = (cmd /c "`"$exe`" -version 2>&1" | Select-Object -First 1)
  if ($line -match '"(\d+)') { return [int]$Matches[1] }
  return 0
}
$jdkCandidates = @(
  $env:JAVA_HOME,
  'C:\Program Files\Android\Android Studio\jbr',
  (Get-ChildItem 'C:\Program Files\Java','C:\Program Files\Eclipse Adoptium','C:\Program Files\Microsoft' -Directory -ErrorAction SilentlyContinue | ForEach-Object FullName)
) | Where-Object { $_ }
$jdk = @($jdkCandidates | Where-Object { (Get-JavaMajor $_) -in 17..21 })[0]
if (-not $jdk) {
  Write-Warning "Aucun JDK 17-21 trouvé : essai avec JAVA_HOME ($env:JAVA_HOME). Si Gradle échoue, installe un JDK 17 ou 21."
} else {
  $env:JAVA_HOME = $jdk
  Write-Host "JDK : $jdk"
}

# --- Projet natif : généré par Expo, ignoré par git ------------------------
if (-not (Test-Path 'android\gradlew.bat')) {
  npx expo prebuild --platform android --no-install
  if ($LASTEXITCODE -ne 0) { throw 'expo prebuild a échoué.' }
}
$sdkDir = $env:ANDROID_HOME.Replace([string][char]92, '/')
Set-Content -Path 'android\local.properties' -Value "sdk.dir=$sdkDir" -Encoding ascii

# --- Build -----------------------------------------------------------------
# Le lint des modules natifs sature les 512 Mo de metaspace par défaut (OOM).
$gradleArgs = @('assembleRelease', '-Dorg.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=1536m')
if (-not $AllAbis) { $gradleArgs += '-PreactNativeArchitectures=arm64-v8a' }

Push-Location android
try {
  .\gradlew.bat @gradleArgs
  if ($LASTEXITCODE -ne 0) { throw 'Le build Gradle a échoué.' }
} finally { Pop-Location }

$apk = Get-ChildItem 'android\app\build\outputs\apk\release\*.apk' | Select-Object -First 1
New-Item -ItemType Directory -Force dist-apk | Out-Null
Copy-Item $apk.FullName 'dist-apk\report_yugioh.apk' -Force
Write-Host "`nAPK prêt : $(Resolve-Path 'dist-apk\report_yugioh.apk')"
