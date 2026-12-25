# WhatsApp alerts (optional, Windows)

The assistant sends WhatsApp messages only to your own phone. Set the keys yourself and never paste a key into a chat.

## Option A: CallMeBot (free, personal alerts)

1. Follow the steps at https://www.callmebot.com/blog/free-api-whatsapp-messages/ to get an API key. New signups are sometimes paused.
2. In PowerShell, set your number, then paste the key when asked:

```powershell
[Environment]::SetEnvironmentVariable('WHATSAPP_TO', '+15551234567', 'User')
```

```powershell
$k = Read-Host 'CallMeBot API key'; [Environment]::SetEnvironmentVariable('CALLMEBOT_APIKEY', $k.Trim(), 'User')
```

3. Restart the Claude app, then test from the app folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\send-whatsapp.ps1 -Test
```

CallMeBot is a third party service and the message text passes through it.

## Option B: Twilio (paid)

Set `WHATSAPP_PROVIDER` to `twilio`, then set `TWILIO_SID`, `TWILIO_TOKEN` and `TWILIO_FROM` (for example `whatsapp:+14155238886`) the same way. Outside the 24 hour reply window WhatsApp needs an approved message template, which this script does not send.

## Turn it off

```powershell
[Environment]::SetEnvironmentVariable('WHATSAPP_TO', $null, 'User')
```
