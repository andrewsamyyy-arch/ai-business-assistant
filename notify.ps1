<#
  Logs an event to events.jsonl (the desktop screen shows it) and pops a Windows toast.
  Usage:
    powershell -NoProfile -ExecutionPolicy Bypass -File notify.ps1 -Title "Done" -Message "Report ready" -Kind done
  Kind: done, alert, info, reminder, whatsapp
#>
param(
  [Parameter(Mandatory = $true)][string]$Title,
  [string]$Message = '',
  [ValidateSet('done', 'alert', 'info', 'reminder', 'whatsapp')][string]$Kind = 'info',
  [string]$Source = 'Claude',
  [string]$Session = '',
  [switch]$NoToast
)

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$log = Join-Path $root 'events.jsonl'

if ($Message.Length -gt 400) { $Message = $Message.Substring(0, 400) + '...' }

$evt = [ordered]@{
  ts      = (Get-Date).ToString('yyyy-MM-ddTHH:mm:ss')
  kind    = $Kind
  source  = $Source
  title   = $Title
  message = $Message
}
if ($Session) { $evt.session = $Session }
$line = ($evt | ConvertTo-Json -Compress) + "`n"
$utf8 = New-Object System.Text.UTF8Encoding $false
for ($i = 0; $i -lt 5; $i++) {
  try { [System.IO.File]::AppendAllText($log, $line, $utf8); break } catch { Start-Sleep -Milliseconds 150 }
}

if (-not $NoToast) {
  try {
    [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
    [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
    $t = [System.Security.SecurityElement]::Escape($Title)
    $m = [System.Security.SecurityElement]::Escape($Message)
    $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
    $xml.LoadXml("<toast><visual><binding template='ToastGeneric'><text>$t</text><text>$m</text><text placement='attribution'>Business Assistant</text></binding></visual></toast>")
    $toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
    $appId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
    [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show($toast)
  } catch { }
}
