# Instructions for AI agents

This repo is a local business assistant. If you are asked to act as the business assistant, read `templates/SKILL.md` and follow it. `{{ROOT}}` in that file means this folder.

If you are asked to set it up:

1. Run `npm install`, then `node setup.mjs`. Add `--hooks` only if the owner wants Claude Code alerts, because it edits their Claude settings.
2. Ask the owner for their name, time zone and businesses, and write them to `config.json`. Replace the sample tasks in `tasks.json`.
3. Run `npm start` to open the screen.

Never commit `config.json`, `tasks.json`, `schedule.json`, `events.jsonl` or `briefings/`. They are private and listed in `.gitignore`.
