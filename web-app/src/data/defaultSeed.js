export const MOOD_OPTIONS = [
  { id: 'focused', label: 'Focused', emoji: '🎯', color: '#6366f1', bg: 'rgba(99,102,241,0.16)' },
  { id: 'good', label: 'Good', emoji: '✨', color: '#10b981', bg: 'rgba(16,185,129,0.16)' },
  { id: 'relaxed', label: 'Relaxed', emoji: '☕️', color: '#06b6d4', bg: 'rgba(6,182,212,0.16)' },
  { id: 'neutral', label: 'Neutral', emoji: '〰️', color: '#94a3b8', bg: 'rgba(148,163,184,0.16)' },
  { id: 'heavy-headed', label: 'Heavy-headed', emoji: '🌫️', color: '#f59e0b', bg: 'rgba(245,158,11,0.16)' },
  { id: 'sleepy', label: 'Sleepy', emoji: '😴', color: '#a78bfa', bg: 'rgba(167,139,250,0.16)' },
  { id: 'overwhelmed', label: 'Overwhelmed', emoji: '🌊', color: '#f97316', bg: 'rgba(249,115,22,0.16)' },
  { id: 'resistance', label: 'Resistance', emoji: '🧱', color: '#ef4444', bg: 'rgba(239,68,68,0.16)' },
  { id: 'urge-to-scroll', label: 'Urge to Scroll', emoji: '📱', color: '#ec4899', bg: 'rgba(236,72,153,0.16)' },
  { id: 'distracted', label: 'Distracted', emoji: '🌀', color: '#f43f5e', bg: 'rgba(244,63,94,0.16)' }
];

export const CATEGORY_META = {
  job_search: { label: 'Job Search', color: '#6366f1', productive: true },
  study_sql: { label: 'SQL Study', color: '#06b6d4', productive: true },
  study_dsa: { label: 'DSA & Coding', color: '#a855f7', productive: true },
  projects_automation: { label: 'Projects & Automation', color: '#14b8a6', productive: true },
  outreach_admin: { label: 'Outreach & Admin', color: '#f59e0b', productive: true },
  distraction: { label: 'Distraction / Media', color: '#f43f5e', productive: false },
  breaks_movement: { label: 'Breaks & Movement', color: '#10b981', productive: false },
  other: { label: 'Other', color: '#64748b', productive: false }
};

export const TODO_CATEGORY_META = {
  work_career: {
    label: 'Work / Career',
    emoji: '💼',
    color: '#6366f1',
    desc: 'Jobs, applications, interviews, resume, networking'
  },
  learning_tech: {
    label: 'Learning / SQL / DSA',
    emoji: '📚',
    color: '#06b6d4',
    desc: 'SQL, DSA, courses, technical study, interview prep'
  },
  personal_health: {
    label: 'Personal / Health',
    emoji: '🌿',
    color: '#10b981',
    desc: 'Exercise, walks, sleep, food, wellness, family & friends'
  },
  errands_admin: {
    label: 'Errands / Admin',
    emoji: '🧾',
    color: '#f59e0b',
    desc: 'Emails, bills, chores, appointments, outreach, paperwork'
  },
  projects_ideas: {
    label: 'Projects / Ideas',
    emoji: '💡',
    color: '#a855f7',
    desc: 'Side projects, tools, creative sparks, future ideas'
  }
};

export function normalizeTodoCategory(cat) {
  if (!cat) return 'errands_admin';
  if (TODO_CATEGORY_META[cat]) return cat;
  const legacyMap = {
    job_search: 'work_career',
    study_sql: 'learning_tech',
    study_dsa: 'learning_tech',
    breaks_movement: 'personal_health',
    outreach_admin: 'errands_admin',
    distraction: 'personal_health',
    other: 'projects_ideas'
  };
  return legacyMap[cat] || 'errands_admin';
}

export function getTodoCategoryMeta(cat) {
  const key = normalizeTodoCategory(cat);
  return { id: key, ...TODO_CATEGORY_META[key] };
}

export function compactDayAfkEvents(events = []) {
  if (events.length < 2) return events;
  const sorted = [...events].sort((x, y) => new Date(x.startTime) - new Date(y.startTime));
  const nonAfk = [];
  const afkBySource = new Map();

  for (const ev of sorted) {
    const isAfk = ev.app === 'AFK' || (ev.title || '').startsWith('Away from keyboard');
    if (!isAfk) {
      nonAfk.push(ev);
      continue;
    }
    const src = ev.source || 'macos';
    const startMs = new Date(ev.startTime).getTime();
    const endMs = Math.max(startMs, new Date(ev.endTime || ev.startTime).getTime());
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;

    const list = afkBySource.get(src) || [];
    const prev = list[list.length - 1];
    if (prev) {
      const prevStartMs = new Date(prev.startTime).getTime();
      const prevEndMs = new Date(prev.endTime).getTime();
      if (startMs <= prevEndMs + 120_000) {
        const nextEndMs = Math.max(prevEndMs, endMs);
        prev.endTime = new Date(nextEndMs).toISOString();
        prev.title = 'Away from keyboard';
        prev.durationSec = Math.max(1, Math.round((nextEndMs - prevStartMs) / 1000));
        continue;
      }
    }
    list.push({
      ...ev,
      app: 'AFK',
      title: 'Away from keyboard',
      startTime: new Date(startMs).toISOString(),
      endTime: new Date(endMs).toISOString(),
      durationSec: Math.max(1, Math.round((endMs - startMs) / 1000))
    });
    afkBySource.set(src, list);
  }

  const all = [...nonAfk];
  for (const list of afkBySource.values()) {
    all.push(...list);
  }
  return all.sort((x, y) => new Date(x.startTime) - new Date(y.startTime));
}

function classifyPhoneEventBrowser(ev, rules = []) {
  if (ev.category && ev.category !== 'auto') return ev.category;
  const hay = `${ev.app || ''} ${ev.title || ''} ${ev.pkg || ''} ${ev.domain || ''}`.toLowerCase();
  for (const r of rules) {
    for (const p of r.patterns || []) {
      if (p && hay.includes(p.toLowerCase())) return r.category;
    }
  }
  if (/youtube|instagram|netflix|tiktok|reddit|twitter|snapchat|prime|hulu|hotstar|twitch|facebook|threads/.test(hay)) {
    return 'distraction';
  }
  if (/linkedin|indeed|glassdoor|handshake/.test(hay)) return 'job_search';
  if (/leetcode|datalemur|sololearn/.test(hay)) return 'study_dsa';
  if (/antigravity|github|termux|vscode/.test(hay)) return 'projects_automation';
  if (/gmail|calendar|docs|drive|notion|slack|whatsapp|messages|contacts/.test(hay)) return 'outreach_admin';
  return 'other';
}

export function mergeDayPulseData(local = {}, remote = {}) {
  if (!remote || !remote.days) return local;
  if (!local || !local.days) return remote;

  // Partial device-only payloads (e.g. device-phone.json) only contribute activityEvents & phoneStats
  if (remote.partialDeviceOnly) {
    const rules = local.categoryRules || [];
    const mergedDays = { ...(local.days || {}) };
    for (const [date, rDay] of Object.entries(remote.days || {})) {
      const existingDay = mergedDays[date] || createEmptyDay(date);
      const evMap = new Map();
      for (const ev of existingDay.activityEvents || []) {
        evMap.set(ev.id || `${ev.source}-${ev.startTime}-${ev.app}`, ev);
      }
      for (const rawEv of rDay.activityEvents || []) {
        const key = rawEv.id || `${rawEv.source}-${rawEv.startTime}-${rawEv.app}`;
        const prev = evMap.get(key);
        const categorized = {
          ...rawEv,
          category: prev?.category && prev.category !== 'auto'
            ? prev.category
            : classifyPhoneEventBrowser(rawEv, rules)
        };
        if (!prev || Number(categorized.durationSec || 0) >= Number(prev.durationSec || 0)) {
          evMap.set(key, categorized);
        }
      }
      const mergedEvents = Array.from(evMap.values()).sort(
        (x, y) => new Date(x.startTime) - new Date(y.startTime)
      );
      const mergedPhoneStats =
        existingDay.phoneStats || rDay.phoneStats
          ? {
              unlocks: Math.max(Number(existingDay.phoneStats?.unlocks || 0), Number(rDay.phoneStats?.unlocks || 0)),
              notifications: Math.max(Number(existingDay.phoneStats?.notifications || 0), Number(rDay.phoneStats?.notifications || 0)),
              device: rDay.phoneStats?.device || existingDay.phoneStats?.device || 'Pixel'
            }
          : undefined;
      mergedDays[date] = {
        ...existingDay,
        ...(mergedPhoneStats ? { phoneStats: mergedPhoneStats } : {}),
        activityEvents: mergedEvents
      };
    }
    return {
      ...local,
      days: mergedDays,
      updatedAt: new Date().toISOString()
    };
  }

  const localTs = new Date(local.updatedAt || 0).getTime();
  const remoteTs = new Date(remote.updatedAt || 0).getTime();
  const newer = remoteTs >= localTs ? remote : local;
  const older = remoteTs >= localTs ? local : remote;

  // Merge days across all devices (Mac, Windows, Chrome, Android)
  const mergedDays = {};
  const allDates = new Set([
    ...Object.keys(older.days || {}),
    ...Object.keys(newer.days || {})
  ]);

  for (const date of allDates) {
    const a = older.days?.[date];
    const b = newer.days?.[date];
    if (!a) {
      mergedDays[date] = b;
      continue;
    }
    if (!b) {
      mergedDays[date] = a;
      continue;
    }

    // Union activityEvents by id (preserving events from every device)
    const evMap = new Map();
    for (const ev of [...(a.activityEvents || []), ...(b.activityEvents || [])]) {
      const key = ev.id || `${ev.source}-${ev.startTime}-${ev.app}-${ev.domain}`;
      const prev = evMap.get(key);
      if (!prev || Number(ev.durationSec || 0) >= Number(prev.durationSec || 0)) {
        evMap.set(key, ev);
      }
    }
    const mergedEvents = compactDayAfkEvents(Array.from(evMap.values()));

    // Union checkIns by id (newer overrides edits to the same check-in)
    const ciMap = new Map();
    for (const ci of a.checkIns || []) ciMap.set(ci.id, ci);
    for (const ci of b.checkIns || []) ciMap.set(ci.id, ci);
    const mergedCheckIns = Array.from(ciMap.values()).sort((x, y) =>
      (x.startTime || '').localeCompare(y.startTime || '')
    );

    // Union habits
    const mergedHabits = Array.from(
      new Set([...(a.habitsCompleted || []), ...(b.habitsCompleted || [])])
    );

    // Union DSA solved list
    const dsaMap = new Map();
    for (const d of [...(a.metrics?.dsaSolvedList || []), ...(b.metrics?.dsaSolvedList || [])]) {
      dsaMap.set(`${d.id}-${d.name}`, d);
    }

    const mA = a.metrics || {};
    const mB = b.metrics || {};

    const mergedPhoneStats =
      a.phoneStats || b.phoneStats
        ? {
            unlocks: Math.max(Number(a.phoneStats?.unlocks || 0), Number(b.phoneStats?.unlocks || 0)),
            notifications: Math.max(Number(a.phoneStats?.notifications || 0), Number(b.phoneStats?.notifications || 0)),
            device: b.phoneStats?.device || a.phoneStats?.device || 'Pixel'
          }
        : undefined;

    mergedDays[date] = {
      ...a,
      ...b,
      ...(mergedPhoneStats ? { phoneStats: mergedPhoneStats } : {}),
      primaryTopic: b.primaryTopic || a.primaryTopic || '',
      wakeTime: b.wakeTime || a.wakeTime || '',
      firstFocusTime: b.firstFocusTime || a.firstFocusTime || '',
      habitsCompleted: mergedHabits,
      checkIns: mergedCheckIns,
      activityEvents: mergedEvents,
      metrics: {
        ...mA,
        ...mB,
        jobApplications: Math.max(Number(mA.jobApplications || 0), Number(mB.jobApplications || 0)),
        sqlProblems: Math.max(Number(mA.sqlProblems || 0), Number(mB.sqlProblems || 0)),
        dsaProblems: Math.max(Number(mA.dsaProblems || 0), Number(mB.dsaProblems || 0)),
        outreachAdmin: Math.max(Number(mA.outreachAdmin || 0), Number(mB.outreachAdmin || 0)),
        sqlNote: mB.sqlNote || mA.sqlNote || '',
        outreachNote: mB.outreachNote || mA.outreachNote || '',
        habitsNote: mB.habitsNote || mA.habitsNote || '',
        dsaSolvedList: Array.from(dsaMap.values())
      }
    };
  }

  // Merge todos by id (newer wins on conflicts)
  const todoMap = new Map();
  for (const t of older.todos || []) todoMap.set(t.id, t);
  for (const t of newer.todos || []) todoMap.set(t.id, t);
  const mergedTodos = Array.from(todoMap.values()).sort(
    (x, y) => new Date(y.createdAt || 0) - new Date(x.createdAt || 0)
  );

  // Merge SQL study plan (prefer newer plan if populated)
  const mergedSqlPlan =
    (newer.sqlStudyPlan?.modules?.length || 0) > 0
      ? newer.sqlStudyPlan
      : older.sqlStudyPlan || { rawPlan: '', title: '', updatedAt: null, modules: [], reviews: [] };

  return {
    ...older,
    ...newer,
    updatedAt: new Date().toISOString(),
    syncConfig: {
      ...(older.syncConfig || {}),
      ...(newer.syncConfig || {}),
      // Keep local device secrets/paths if missing on remote
      googleClientId: local.syncConfig?.googleClientId || remote.syncConfig?.googleClientId || '',
      geminiApiKey: local.syncConfig?.geminiApiKey || remote.syncConfig?.geminiApiKey || '',
      googleApiKey: local.syncConfig?.googleApiKey || remote.syncConfig?.googleApiKey || '',
      localDriveMirrorPath: local.syncConfig?.localDriveMirrorPath || '',
      sharedSnapshotFileId:
        newer.syncConfig?.sharedSnapshotFileId || older.syncConfig?.sharedSnapshotFileId || ''
    },
    days: mergedDays,
    todos: mergedTodos,
    sqlStudyPlan: mergedSqlPlan
  };
}

export function getLocalDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalTimeString(date = new Date()) {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function formatMinutes(mins) {
  const m = Math.round(mins || 0);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

export function createEmptyDay(dateStr) {
  return {
    date: dateStr,
    status: 'in_progress',
    primaryTopic: '',
    wakeTime: '',
    firstFocusTime: '',
    metrics: {
      jobApplications: 0,
      sqlProblems: 0,
      sqlNote: '',
      dsaProblems: 0,
      dsaSolvedList: [],
      outreachAdmin: 0,
      outreachNote: '',
      habitsNote: ''
    },
    habitsCompleted: [],
    checkIns: [],
    activityEvents: []
  };
}

export function computeCumulativeTotals(daysMap = {}) {
  const sortedDates = Object.keys(daysMap).sort();
  let cumJobs = 0;
  let cumSql = 0;
  let cumDsa = 0;
  const result = {};

  for (const date of sortedDates) {
    const m = daysMap[date]?.metrics || {};
    cumJobs += Number(m.jobApplications || 0);
    cumSql += Number(m.sqlProblems || 0);
    cumDsa += Number(m.dsaProblems || 0);
    result[date] = {
      jobApplications: cumJobs,
      sqlProblems: cumSql,
      dsaProblems: cumDsa
    };
  }
  return result;
}

export function exportToMarkdown(data) {
  const lines = [];
  const title = data.profile?.logTitle || 'Daily Activity, Study & Habit Log';
  const rule = data.profile?.trackingRule || 'Append the newest date block directly below this header at each 9:30 PM check-in.';

  lines.push(`# ${title}`);
  lines.push('');
  lines.push(`> **Tracking Rule:** ${rule}`);
  lines.push('');

  const cumulative = computeCumulativeTotals(data.days || {});
  const datesDesc = Object.keys(data.days || {}).sort().reverse();

  for (const date of datesDesc) {
    const day = data.days[date];
    const [y, mo, d] = date.split('-').map(Number);
    const weekday = new Date(y, mo - 1, d).toLocaleDateString('en-US', { weekday: 'long' });
    const statusSuffix = day.status === 'in_progress' ? ' — *In Progress*' : '';
    const m = day.metrics || {};
    const cum = cumulative[date] || { jobApplications: 0, sqlProblems: 0, dsaProblems: 0 };

    lines.push('---');
    lines.push('');
    lines.push(`## ${date} (${weekday})${statusSuffix}`);
    lines.push('');
    lines.push('### Daily Metrics');
    lines.push(`* **Job Applications:** ${m.jobApplications || 0} *(Cumulative: ${cum.jobApplications})*`);

    if (m.sqlNote) {
      lines.push(`* **SQL Progress:** ${m.sqlNote}`);
    } else {
      lines.push(`* **SQL Problems:** ${m.sqlProblems || 0} *(Cumulative: ${cum.sqlProblems})*`);
    }

    lines.push(`* **DSA Problems:** ${m.dsaProblems || 0} *(Cumulative: ${cum.dsaProblems})*`);
    if (Array.isArray(m.dsaSolvedList) && m.dsaSolvedList.length > 0) {
      const byTopic = {};
      for (const item of m.dsaSolvedList) {
        const topic = item.topic || 'General';
        if (!byTopic[topic]) byTopic[topic] = [];
        byTopic[topic].push(`\`${item.id}\`${item.name ? ` (${item.name})` : ''}`);
      }
      for (const [topic, probs] of Object.entries(byTopic)) {
        lines.push(`  * ${topic}: ${probs.join(', ')}`);
      }
    }

    if (m.outreachNote) {
      lines.push(`* **Outreach / Admin:** ${m.outreachNote}`);
    }

    const configuredHabits = data.goals?.defaultHabits || [];
    const completedSet = new Set(day.habitsCompleted || []);
    const checkedHabits = configuredHabits.length > 0
      ? configuredHabits.filter((h) => completedSet.has(h))
      : (day.habitsCompleted || []).filter(Boolean);
    const extraHabitNote = (m.habitsNote || '').trim();
    const habitParts = [];
    if (checkedHabits.length > 0) habitParts.push(checkedHabits.join('; '));
    if (extraHabitNote) habitParts.push(extraHabitNote);
    if (habitParts.length > 0) {
      lines.push(`* **Habits & Movement:** ${habitParts.join(' | ')}`);
    }

    lines.push('');
    lines.push('### Hourly & Emotional Check-Ins');
    const checkIns = [...(day.checkIns || [])].sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
    if (checkIns.length === 0) {
      lines.push('* *(No check-ins logged yet)*');
    } else {
      for (const ci of checkIns) {
        const timeRange = ci.endTime ? `${ci.startTime} – ${ci.endTime}` : ci.startTime;
        const moodPrefix = ci.mood && !ci.note.toLowerCase().includes(ci.mood.toLowerCase()) ? `[${ci.mood}] ` : '';
        lines.push(`* **${timeRange}:** ${moodPrefix}${ci.note}`);
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function createDefaultSeed() {
  const today = getLocalDateString();
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    profile: {
      name: '',
      logTitle: 'Daily Activity, Study & Habit Log',
      trackingRule: 'Append the newest date block directly below this header at each 9:30 PM check-in.',
      dailyFocusRule: 'Stick to one primary topic per day to reduce option overwhelm.'
    },
    goals: {
      wakeTarget: '06:00',
      startFocusTarget: '07:30',
      eveningCheckInTarget: '21:30',
      bedtimeTarget: '21:45',
      dailyTargets: {
        jobApplications: 10,
        sqlProblems: 3,
        dsaProblems: 2,
        focusMinutes: 240,
        maxDistractionMinutes: 60
      },
      defaultHabits: [
        'Morning walk (1,000+ steps / 20 min)',
        '10-min yoga / stretch',
        'Night skincare routine',
        'Prep next day lunch',
        '9:30 PM check-in & wind-down'
      ],
      scheduleTemplate: [
        { id: 'sched-wake', start: '06:00', end: '07:30', title: 'Wake Up, Tea, Movement & Breakfast', category: 'breaks_movement' },
        { id: 'sched-jobs', start: '07:30', end: '10:30', title: 'Job Applications & Outreach Block', category: 'job_search' },
        { id: 'sched-break1', start: '10:30', end: '11:30', title: 'Movement / Chores / Reset', category: 'breaks_movement' },
        { id: 'sched-study1', start: '11:30', end: '13:00', title: 'Primary Topic Study (SQL or DSA)', category: 'study_sql' },
        { id: 'sched-lunch', start: '13:00', end: '14:15', title: 'Lunch & Midday Break', category: 'breaks_movement' },
        { id: 'sched-study2', start: '14:15', end: '17:30', title: 'Afternoon Deep Focus Block', category: 'study_dsa' },
        { id: 'sched-evening', start: '17:30', end: '21:30', title: 'Dinner, Chores & Wind-Down', category: 'breaks_movement' },
        { id: 'sched-checkin', start: '21:30', end: '21:45', title: '9:30 PM Daily Check-In & Bedtime', category: 'outreach_admin' }
      ]
    },
    categoryRules: [
      { id: 'r1', category: 'job_search', label: 'Job Search', color: '#6366f1', productive: true, patterns: ['linkedin.com/jobs', 'greenhouse.io', 'lever.co', 'myworkdayjobs.com', 'indeed.com', 'wellfound.com', 'simplify.jobs', 'resume'] },
      { id: 'r2', category: 'study_sql', label: 'SQL Study', color: '#06b6d4', productive: true, patterns: ['stratascratch', 'mode.com/sql', 'pgexercises', 'sqlbolt', 'window function', 'postgresql', 'datalemur', 'sql'] },
      { id: 'r3', category: 'study_dsa', label: 'DSA & Coding', color: '#a855f7', productive: true, patterns: ['leetcode.com', 'neetcode.io'] },
      { id: 'r7', category: 'projects_automation', label: 'Projects & Automation', color: '#14b8a6', productive: true, patterns: ['antigravity', 'daypulse', 'daily_activity_tracker', 'github.com', 'visual studio code', 'cursor', 'terminal', 'powershell', 'xcode'] },
      { id: 'r4', category: 'outreach_admin', label: 'Outreach & Admin', color: '#f59e0b', productive: true, patterns: ['mail.google.com', 'calendar.google.com', 'docs.google.com', 'drive.google.com', 'notion.so'] },
      { id: 'r5', category: 'distraction', label: 'Distraction / Media', color: '#f43f5e', productive: false, patterns: ['youtube.com', 'netflix.com', 'instagram.com', 'reddit.com', 'twitter.com', 'x.com', 'tiktok.com'] },
      { id: 'r6', category: 'breaks_movement', label: 'Away / Break', color: '#10b981', productive: false, patterns: ['afk', 'idle'] }
    ],
    syncConfig: {
      driveFolderName: 'DayPulse Activity Tracker',
      driveFolderId: '',
      driveJsonFileId: '',
      driveMarkdownFileId: '',
      sharedSnapshotFileId: '',
      localDriveMirrorPath: '',
      googleClientId: '',
      googleApiKey: '',
      geminiApiKey: '',
      lastSyncedAt: null
    },
    days: {
      [today]: createEmptyDay(today)
    },
    todos: [],
    sqlStudyPlan: {
      title: '',
      rawPlan: '',
      updatedAt: null,
      modules: [],
      reviews: []
    }
  };
}
