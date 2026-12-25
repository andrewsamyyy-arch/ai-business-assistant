// Loads config.json (yours, private) or config.example.json (the sample) and checks it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// Where Claude Code keeps its settings, skills and transcripts.
export const claudeDir = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

export function loadConfig() {
  const own = path.join(ROOT, 'config.json');
  const file = fs.existsSync(own) ? own : path.join(ROOT, 'config.example.json');
  let c;
  try { c = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
  catch (e) { throw new Error(`${path.basename(file)} is not valid JSON: ${e.message}`); }

  const fail = msg => { throw new Error(`${path.basename(file)}: ${msg}`); };
  if (!Array.isArray(c.businesses) || !c.businesses.length) fail('add at least one entry to "businesses"');
  const seen = new Set();
  const businesses = c.businesses.map(b => {
    if (!b.key || !/^[A-Za-z0-9 _-]{1,24}$/.test(b.key)) fail(`business key "${b.key}" must be 1 to 24 letters, numbers, spaces, _ or -`);
    if (seen.has(b.key) || ['All', 'Assistant', 'Other'].includes(b.key)) fail(`business key "${b.key}" is repeated or reserved`);
    seen.add(b.key);
    if (b.color && !/^#[0-9a-f]{6}$/i.test(b.color)) fail(`color for "${b.key}" must look like #4da3ff`);
    return { ...b, name: b.name || b.key, color: b.color || '#8a93a8', folder: b.folder || '', keywords: b.keywords || [] };
  });
  const port = Number(process.env.BA_PORT || c.port || 47821);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) fail('"port" must be a number from 1024 to 65535');
  const calendarUrl = c.calendarUrl || 'https://calendar.google.com/calendar/r/week';
  if (!/^https:\/\//.test(calendarUrl)) fail('"calendarUrl" must start with https://');
  return { ...c, port, calendarUrl, businesses };
}
