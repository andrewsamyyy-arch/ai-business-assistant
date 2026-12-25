<#
  Called by Claude Code hooks (Stop and Notification). Reads the hook JSON from stdin
  and posts a short event to the desktop screen through notify.ps1.
#>
param([string]$Event = 'Stop')

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$raw = [Console]::In.ReadToEnd()
try { $in = $raw | ConvertFrom-Json } catch { $in = $null }

$project = ''
if ($in -and $in.cwd) { $project = Split-Path -Leaf $in.cwd }
$sid = if ($in -and $in.session_id) { [string]$in.session_id } else { '' }

# Use the chat's title when it has one, so the feed says which chat finished.
$name = $project
if ($in -and $in.transcript_path -and (Test-Path $in.transcript_path)) {
  $hit = Select-String -Path $in.transcript_path -Pattern '"customTitle":"([^"]{1,80})"' -ErrorAction SilentlyContinue | Select-Object -Last 1
  if ($hit) { $name = $hit.Matches[0].Groups[1].Value }
}

function Get-LastReply($transcript) {
  if (-not $transcript -or -not (Test-Path $transcript)) { return '' }
  $lines = Get-Content -Path $transcript -Tail 150 -Encoding UTF8 -ErrorAction SilentlyContinue
  for ($i = $lines.Count - 1; $i -ge 0; $i--) {
    try { $j = $lines[$i] | ConvertFrom-Json } catch { continue }
    if ($j.type -ne 'assistant' -or -not $j.message) { continue }
    $text = @($j.message.content | Where-Object { $_.type -eq 'text' } | ForEach-Object { $_.text }) -join ' '
    if ($text.Trim()) { return $text }
  }
  return ''
}

if ($Event -eq 'Notification') {
  $msg = if ($in -and $in.message) { [string]$in.message } else { 'Claude needs your attention' }
  & (Join-Path $root 'notify.ps1') -Title "Claude needs you: $name" -Message $msg -Kind alert -Source 'Claude Code' -Session $sid
}
else {
  $summary = ''
  if ($in -and $in.last_assistant_message) { $summary = [string]$in.last_assistant_message }
  if (-not $summary -and $in) { $summary = Get-LastReply $in.transcript_path }
  $summary = ($summary -replace '\[([^\]]+)\]\([^)]+\)', '$1' -replace '[\*`#>\|]', '' -replace '\s+', ' ').Trim()
  if ($summary.Length -gt 220) { $summary = $summary.Substring(0, 220) + '...' }
  & (Join-Path $root 'notify.ps1') -Title "Claude finished: $name" -Message $summary -Kind done -Source 'Claude Code' -Session $sid
}
exit 0
