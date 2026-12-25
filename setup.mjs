// One time setup. Safe to run again: it never replaces your own files.
//   node setup.mjs            creates your private files and installs the skill and agent
//   node setup.mjs --hooks    also posts "Claude finished" and "Claude needs you" to the screen (Windows)
//   node setup.mjs --update   replaces the installed skill and agent (use after moving this folder)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { claudeDir, loadConfig } from './config.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const at = (...p) => path.join(ROOT, ...p);
const has = flag => process.argv.includes(flag);
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const saveJson = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 2) + '\n');
const say = (what, file) => console.log(`${what.padEnd(9)} ${file}`);

// 1. Private files, made from the samples
function create(name, build) {
  if (fs.existsSync(at(name))) return say('kept', name);
  saveJson(at(name), build(readJson(at(name.replace('.json', '.example.json')))));
  say('created', name);
}
create('config.json', c => c);
create('schedule.json', s => s);
create('tasks.json', d => ({
  tasks: d.tasks.map(({ dueInDays, ...t }) => {
    const day = new Date(); day.setDate(day.getDate() + dueInDays);
    const due = day.toLocaleDateString('en-CA');
    return { ...t, due, ...(t.status === 'done' ? { done_on: due } : {}) };
  }),
}));
fs.mkdirSync(at('briefings'), { recursive: true });
loadConfig(); // stops here with a clear message if config.json has a mistake

// 2. Skill and agent, with the path of this folder filled in
function install(template, target) {
  if (fs.existsSync(target) && !has('--update')) return say('kept', `${target} (use --update to replace it)`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, fs.readFileSync(at('templates', template), 'utf8').replaceAll('{{ROOT}}', ROOT));
  say('installed', target);
}
install('SKILL.md', path.join(claudeDir(), 'skills', 'business-assistant', 'SKILL.md'));
install('agent.md', path.join(claudeDir(), 'agents', 'business-assistant.md'));

// 3. Optional Claude Code hooks
if (has('--hooks')) {
  if (process.platform !== 'win32') console.log('skipped   hooks: they need Windows PowerShell');
  else {
    const file = path.join(claudeDir(), 'settings.json');
    const settings = fs.existsSync(file) ? readJson(file) : {};
    settings.hooks ??= {};
    const script = at('claude-hook.ps1').replaceAll('\\', '/');
    let changed = false;
    for (const event of ['Stop', 'Notification']) {
      const list = (settings.hooks[event] ??= []);
      if (JSON.stringify(list).includes(script)) continue;
      list.push({ hooks: [{ type: 'command', command: `powershell -NoProfile -ExecutionPolicy Bypass -File "${script}" -Event ${event}`, timeout: 20 }] });
      changed = true;
    }
    if (changed) {
      if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.backup-${Date.now()}`);
      saveJson(file, settings);
    }
    say(changed ? 'installed' : 'kept', `hooks in ${file}`);
  }
}

console.log('\nNext: put your businesses in config.json, then run npm start.');
