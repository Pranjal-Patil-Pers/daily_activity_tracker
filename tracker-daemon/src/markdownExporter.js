function getWeekdayName(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { weekday: 'long' });
}

export function computeCumulativeTotals(daysMap) {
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
    const weekday = getWeekdayName(date);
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
