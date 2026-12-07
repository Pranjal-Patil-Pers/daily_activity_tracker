const DAEMON_URL = 'http://127.0.0.1:43210';

let selectedMood = 'focused';

async function loadState() {
  const { paused } = await chrome.storage.local.get({ paused: false });
  const pauseBtn = document.getElementById('togglePause');
  const dot = document.getElementById('statusDot');
  pauseBtn.textContent = paused ? 'Resume' : 'Pause';

  try {
    const res = await fetch(`${DAEMON_URL}/api/summary/today`);
    if (!res.ok) throw new Error('offline');
    const summary = await res.json();

    dot.className = paused ? 'dot paused' : 'dot online';
    document.getElementById('focusMins').textContent = `${summary.focusMinutes || 0}m`;
    document.getElementById('distractionMins').textContent = `${summary.distractionMinutes || 0}m`;
    document.getElementById('jobApps').textContent = summary.metrics?.jobApplications ?? 0;

    const act = summary.currentActivity;
    if (act) {
      document.getElementById('currentTitle').textContent = act.title || act.app;
      document.getElementById('currentCategory').textContent = (act.category || 'other').replace('_', ' ');
      document.getElementById('currentDomain').textContent = act.domain || act.app;
    } else {
      document.getElementById('currentTitle').textContent = 'Waiting for active tab...';
    }
  } catch {
    dot.className = 'dot';
    document.getElementById('currentTitle').textContent = 'Daemon offline (start tracker-daemon)';
    document.getElementById('currentCategory').textContent = 'offline';
  }
}

document.getElementById('moodRow').addEventListener('click', (e) => {
  const btn = e.target.closest('.mood-chip');
  if (!btn) return;
  document.querySelectorAll('.mood-chip').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  selectedMood = btn.dataset.mood;
});

document.getElementById('togglePause').addEventListener('click', async () => {
  const { paused } = await chrome.storage.local.get({ paused: false });
  await chrome.storage.local.set({ paused: !paused });
  loadState();
});

document.getElementById('saveCheckin').addEventListener('click', async () => {
  const noteEl = document.getElementById('checkinNote');
  const feedback = document.getElementById('feedback');
  const note = noteEl.value.trim();
  if (!note) {
    feedback.textContent = 'Write a short note first.';
    feedback.style.color = '#fbbf24';
    return;
  }

  try {
    const res = await fetch(`${DAEMON_URL}/api/checkins`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mood: selectedMood, note })
    });
    if (!res.ok) throw new Error('Failed');
    noteEl.value = '';
    feedback.textContent = 'Check-in logged!';
    feedback.style.color = '#34d399';
    loadState();
  } catch {
    feedback.textContent = 'Could not reach local daemon.';
    feedback.style.color = '#fb7185';
  }
});

document.getElementById('openDashboard').addEventListener('click', () => {
  chrome.tabs.create({ url: DAEMON_URL });
});

loadState();
