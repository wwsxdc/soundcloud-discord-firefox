param([Parameter(Mandatory=$true)][ValidatePattern('^\d{17,20}$')][string]$ApplicationId)
$ErrorActionPreference = 'Stop'
$node = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
if ($node -notmatch '^[\x20-\x7e]+$' -or $node -match '[%"!]') { throw 'Node.exe must have an ASCII path without %, ! or quotation marks.' }
$nodeVersion = & $node --version
if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch '^v(\d+)\.' -or [int]$Matches[1] -lt 18) { throw 'Node.js 18 or later is required.' }
$name = 'local.soundcloud_discord'
$key = 'HKCU:\Software\Mozilla\NativeMessagingHosts\' + $name
$manifest = Join-Path $PSScriptRoot 'native-host.json'
if (Test-Path -LiteralPath $key) {
  $previous = (Get-Item -LiteralPath $key).GetValue('')
  if ($previous -and $previous -ne $manifest) { throw 'A different installation already exists. Unregister it from its original folder first.' }
}
$utf8 = New-Object System.Text.UTF8Encoding($false)
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'app-id.txt'),$ApplicationId,$utf8)
$launcher = Join-Path $PSScriptRoot 'launch-host.bat'
[IO.File]::WriteAllText($launcher,('@echo off' + "`r`n" + 'setlocal DisableDelayedExpansion' + "`r`n" + '"' + $node + '" "%~dp0host.cjs"' + "`r`n"),$utf8)
$body = [ordered]@{
  name = $name
  description = 'SoundCloud to Discord local bridge'
  path = $launcher
  type = 'stdio'
  allowed_extensions = @('soundcloud-discord@local.invalid')
}
[IO.File]::WriteAllText($manifest,($body | ConvertTo-Json -Compress),$utf8)
$reg = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Software\Mozilla\NativeMessagingHosts\' + $name)
try {
  $reg.SetValue('', $manifest, [Microsoft.Win32.RegistryValueKind]::String)
} finally {
  $reg.Close()
}
Write-Output 'Registered for the current Windows user. No background service has been installed.'
