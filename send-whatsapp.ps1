<#
  Sends a WhatsApp message to YOUR OWN phone and logs it on the desktop screen.

  Providers (set once as Windows user environment variables, never paste keys in chat):
    WHATSAPP_PROVIDER = callmebot (default) or twilio
    WHATSAPP_TO       = your number in international format, e.g. +15551234567

    CallMeBot (free, personal alerts):  CALLMEBOT_APIKEY
    Twilio (paid, business sender):     TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM (e.g. whatsapp:+14155238886)

  Usage:
    powershell -NoProfile -ExecutionPolicy Bypass -File send-whatsapp.ps1 -Message "Hello"
    powershell -NoProfile -ExecutionPolicy Bypass -File send-whatsapp.ps1 -Test

  Exit codes: 0 sent, 2 not set up yet, 1 send failed.
  Keep messages free of client names, private details and email contents: they pass through the provider.
#>
param(
  [string]$Message = '',
  [switch]$Test
)

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
function Get-Setting($name) {
  $v = [Environment]::GetEnvironmentVariable($name, 'Process')
  if (-not $v) { $v = [Environment]::GetEnvironmentVariable($name, 'User') }
  return $v
}

if ($Test) { $Message = "Business Assistant test message sent $(Get-Date -Format 'ddd MMM d, h:mm tt'). WhatsApp alerts are working." }
if (-not $Message.Trim()) { Write-Output 'No message given.'; exit 1 }
if ($Message.Length -gt 1500) { $Message = $Message.Substring(0, 1500) + '...' }

$provider = Get-Setting 'WHATSAPP_PROVIDER'; if (-not $provider) { $provider = 'callmebot' }
$to = Get-Setting 'WHATSAPP_TO'
if (-not $to) { Write-Output 'NOT SET UP: WHATSAPP_TO is missing. See WHATSAPP-SETUP.md.'; exit 2 }

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

try {
  if ($provider -eq 'twilio') {
    $sid = Get-Setting 'TWILIO_SID'; $token = Get-Setting 'TWILIO_TOKEN'; $from = Get-Setting 'TWILIO_FROM'
    if (-not ($sid -and $token -and $from)) { Write-Output 'NOT SET UP: TWILIO_SID, TWILIO_TOKEN or TWILIO_FROM is missing.'; exit 2 }
    $pair = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("${sid}:${token}"))
    $body = @{ From = $from; To = "whatsapp:$to"; Body = $Message }
    Invoke-RestMethod -Method Post -Uri "https://api.twilio.com/2010-04-01/Accounts/$sid/Messages.json" `
      -Headers @{ Authorization = "Basic $pair" } -Body $body -TimeoutSec 30 | Out-Null
  }
  else {
    $key = Get-Setting 'CALLMEBOT_APIKEY'
    if (-not $key) { Write-Output 'NOT SET UP: CALLMEBOT_APIKEY is missing. See WHATSAPP-SETUP.md.'; exit 2 }
    Add-Type -AssemblyName System.Web
    $phone = $to -replace '[^\d+]', ''
    $url = 'https://api.callmebot.com/whatsapp.php?phone=' + [Web.HttpUtility]::UrlEncode($phone) +
           '&text=' + [Web.HttpUtility]::UrlEncode($Message) + '&apikey=' + [Web.HttpUtility]::UrlEncode($key)
    $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 30
    if ($resp.Content -match 'APIKey is invalid|ERROR') { throw "CallMeBot said: $($resp.Content.Substring(0, [Math]::Min(200, $resp.Content.Length)))" }
  }
}
catch {
  Write-Output "SEND FAILED: $($_.Exception.Message)"
  & (Join-Path $root 'notify.ps1') -Title 'WhatsApp message failed' -Message $_.Exception.Message -Kind alert -Source 'Assistant'
  exit 1
}

$preview = if ($Message.Length -gt 160) { $Message.Substring(0, 160) + '...' } else { $Message }
& (Join-Path $root 'notify.ps1') -Title 'WhatsApp sent to your phone' -Message $preview -Kind whatsapp -Source 'Assistant' -NoToast
Write-Output 'SENT'
exit 0
