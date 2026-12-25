# AI Business Assistant

A local business assistant for people who run one or more small businesses with AI agents. It gives your agent a task list, a daily briefing routine and safety rules, and gives you a screen that shows what your agents are doing.

![The task screen with sample data](docs/screen.png)

## What you get

- **Tasks:** a board sorted into Do now, Next and Later. One click opens a task in Claude with the details already typed in.
- **Agents 3D:** a live map of your Claude Code sessions, with one planet per business.
- **Activity:** a feed of what finished and what needs you, with optional Windows pop ups.
- **Briefings:** a Claude skill that reads your tasks, calendar and email and writes your Top 3 for the day.
- **WhatsApp reminders:** optional, to your own phone only.

## What works where

| Part | Windows | Mac and Linux |
|---|---|---|
| Screen, tasks, report, skill | Yes | Should work, not tested yet |
| Pop ups, Claude alerts, WhatsApp | Yes | No |

The skill, live agent map and "Open in Claude" button are made for [Claude Code](https://claude.com/claude-code). Other agents can use the task list and the instructions in `AGENTS.md`.

## Set it up

You need [Node.js](https://nodejs.org) 18 or newer.

```
git clone https://github.com/andrewsamyyy-arch/ai-business-assistant.git
cd ai-business-assistant
npm install
node setup.mjs
npm start
```

Setup creates your private files from the samples and installs the skill and agent in your Claude folder. It never replaces files you already have.

Then:

1. Open `config.json` and replace the sample businesses with yours. Restart the app after changing it.
2. Replace the sample tasks in `tasks.json`, or ask Claude to do it.
3. In a new Claude Code chat, type `/business-assistant`.

On Windows you can start the screen without a console window by opening `launch-dashboard.vbs`.

### Optional

- **Claude alerts on the screen (Windows):** run `node setup.mjs --hooks`. It adds two hooks to your Claude settings and saves a backup first.
- **Email and calendar:** connect Gmail, Outlook or Google Calendar in Claude. The skill uses what it finds.
- **Daily briefing:** ask Claude to schedule `/business-assistant` every morning.
- **WhatsApp:** see [docs/whatsapp.md](docs/whatsapp.md).

## Settings in config.json

| Setting | Meaning |
|---|---|
| `owner`, `timezone`, `about` | Tells the assistant who you are and when you work. |
| `port` | Port for the local screen. |
| `calendarUrl` | Where the Calendar button goes. |
| `businesses` | `key` (short name used in tasks), `name`, `prefix` for task ids, `color`, `folder` Claude opens in, `about`, and `keywords` used to match chats and email. |
| `emailKeywords` | Extra words to look for in email. |
| `privateFiles` | Files the assistant must never open. |

## Privacy

- The screen runs on your computer at 127.0.0.1 and is not reachable from other machines.
- The app reads your Claude Code transcripts on your computer to show live sessions. It does not send them anywhere.
- Your config, tasks, activity and briefings are listed in `.gitignore`. Check before you push a fork.
- Your agent reads your tasks and any email you connect, so your AI provider's terms apply. WhatsApp messages pass through the provider you choose.
- The rules in the skill guide the agent. They are not a technical lock, so review its work and permissions.

## License

MIT. See [LICENSE](LICENSE).
