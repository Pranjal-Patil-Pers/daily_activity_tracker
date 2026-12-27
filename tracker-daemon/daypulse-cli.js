#!/usr/bin/env node
/**
 * DayPulse Agent & Terminal CLI
 * Zero-friction interface for Antigravity agent skills or terminal usage.
 *
 * Examples:
 *   node tracker-daemon/daypulse-cli.js add-todo --title "Review SQL window functions" --category learning_tech --list today --priority high
 *   node tracker-daemon/daypulse-cli.js list-todos --list today
 *   node tracker-daemon/daypulse-cli.js add-checkin --mood focused --note "Finished 3 SQL problems"
 *   node tracker-daemon/daypulse-cli.js sql-today
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DayPulseStore } from './src/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DAEMON_URL = process.env.DAYPULSE_URL || 'http://127.0.0.1:43210';

const VALID_TODO_CATEGORIES = new Set([
  'work_career',
  'learning_tech',
  'personal_health',
  'errands_admin',
  'projects_ideas'
]);

const VALID_LISTS = new Set(['today', 'eventually', 'ideas']);
const VALID_PRIORITIES = new Set(['high', 'medium', 'low']);

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const flags = {};
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = rest[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    }
  }
  return { command, flags };
}

async function tryDaemon(pathname, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(`${DAEMON_URL}${pathname}`, { ...options, signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

async function main() {
  const { command, flags } = parseArgs(process.argv.slice(2));

  if (!command || command === 'help' || command === '--help') {
    console.log(`DayPulse CLI
Commands:
  add-todo     --title "..." [--category work_career|learning_tech|personal_health|errands_admin|projects_ideas] [--list today|eventually|ideas] [--priority high|medium|low] [--notes "..."]
  list-todos   [--list today|eventually|ideas]
  add-checkin  --note "..." [--mood focused|good|neutral|overwhelmed|resistance|distracted] [--energy 1-5]
  sql-today    Show today's suggested SQL course & uncompleted problems`);
    return;
  }

  if (command === 'add-todo') {
    const title = String(flags.title || '').trim();
    if (!title) {
      console.error('Error: --title is required');
      process.exit(1);
    }
    const category = VALID_TODO_CATEGORIES.has(flags.category) ? flags.category : 'errands_admin';
    const list = VALID_LISTS.has(flags.list) ? flags.list : 'today';
    const priority = VALID_PRIORITIES.has(flags.priority) ? flags.priority : 'medium';
    const notes = String(flags.notes || '').trim();

    const payload = { title, category, list, priority, notes };
    const remote = await tryDaemon('/api/todos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (remote?.ok) {
      console.log(JSON.stringify({ ok: true, via: 'daemon', todo: remote.todo }, null, 2));
      return;
    }

    const store = new DayPulseStore();
    const todo = store.addTodo(payload);
    console.log(JSON.stringify({ ok: true, via: 'disk', todo }, null, 2));
    return;
  }

  if (command === 'list-todos') {
    const data = (await tryDaemon('/api/data')) || new DayPulseStore().data;
    const filterList = flags.list;
    const items = (data.todos || []).filter((t) => (!filterList ? true : t.list === filterList));
    console.log(JSON.stringify({ count: items.length, todos: items }, null, 2));
    return;
  }

  if (command === 'add-checkin') {
    const note = String(flags.note || '').trim();
    if (!note) {
      console.error('Error: --note is required');
      process.exit(1);
    }
    const payload = {
      note,
      mood: flags.mood || 'focused',
      energy: Number(flags.energy || 3),
      category: flags.category || 'other'
    };
    const remote = await tryDaemon('/api/checkins', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (remote?.ok) {
      console.log(JSON.stringify({ ok: true, via: 'daemon', entry: remote.entry }, null, 2));
      return;
    }

    const store = new DayPulseStore();
    const entry = store.addCheckIn(payload);
    console.log(JSON.stringify({ ok: true, via: 'disk', entry }, null, 2));
    return;
  }

  if (command === 'sql-today') {
    const data = (await tryDaemon('/api/data')) || new DayPulseStore().data;
    const modules = data.sqlStudyPlan?.modules || [];
    if (modules.length === 0) {
      console.log(JSON.stringify({ hasPlan: false, message: 'No SQL study plan loaded yet.' }, null, 2));
      return;
    }
    const nextMod = modules.find((m) => (m.problems || []).some((p) => !p.completed)) || modules[0];
    console.log(
      JSON.stringify(
        {
          hasPlan: true,
          planTitle: data.sqlStudyPlan.title,
          recommendedModule: nextMod
        },
        null,
        2
      )
    );
    return;
  }

  console.error(`Unknown command: ${command}`);
  process.exit(1);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
