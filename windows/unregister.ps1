$ErrorActionPreference = 'Stop'
$key = 'HKCU:\Software\Mozilla\NativeMessagingHosts\local.soundcloud_discord'
$manifest = Join-Path $PSScriptRoot 'native-host.json'
if ((Test-Path -LiteralPath $key) -and (Get-Item -LiteralPath $key).GetValue('') -eq $manifest) {
  Remove-Item -LiteralPath $key
}
foreach ($name in @('native-host.json','launch-host.bat','app-id.txt')) {
  $path = Join-Path $PSScriptRoot $name
  if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path }
}
Write-Output 'Removed local registration for this folder.'
