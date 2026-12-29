export function createSeedData() {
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
      customMetrics: [
        { id: 'jobApplications', label: 'Job Applications', unit: 'apps', dailyTarget: 10, trackCumulative: true, color: '#6366f1' },
        { id: 'sqlProblems', label: 'SQL Problems', unit: 'LC', dailyTarget: 3, trackCumulative: true, color: '#06b6d4' },
        { id: 'dsaProblems', label: 'DSA Problems', unit: 'LC', dailyTarget: 2, trackCumulative: true, color: '#a855f7' },
        { id: 'outreachAdmin', label: 'Outreach / Admin', unit: 'tasks', dailyTarget: 1, trackCumulative: false, color: '#f59e0b' }
      ],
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
      { id: 'r1', category: 'job_search', label: 'Job Search', color: '#6366f1', productive: true, patterns: ['linkedin.com/jobs', 'greenhouse.io', 'lever.co', 'myworkdayjobs.com', 'indeed.com', 'wellfound.com', 'ashbyhq.com', 'simplify.jobs', 'resume', 'job application'] },
      { id: 'r2', category: 'study_sql', label: 'SQL Study', color: '#06b6d4', productive: true, patterns: ['stratascratch', 'mode.com/sql', 'pgexercises', 'sqlbolt', 'window function', 'postgresql', 'datalemur', 'sql'] },
      { id: 'r3', category: 'study_dsa', label: 'DSA & Coding', color: '#a855f7', productive: true, patterns: ['leetcode.com', 'neetcode.io'] },
      { id: 'r7', category: 'projects_automation', label: 'Projects & Automation', color: '#14b8a6', productive: true, patterns: ['antigravity', 'daypulse', 'daily_activity_tracker', 'github.com', 'visual studio code', 'cursor', 'terminal', 'iterm', 'powershell', 'xcode', 'localhost'] },
      { id: 'r4', category: 'outreach_admin', label: 'Outreach & Admin', color: '#f59e0b', productive: true, patterns: ['mail.google.com', 'calendar.google.com', 'docs.google.com', 'drive.google.com', 'notion.so', 'slack'] },
      { id: 'r5', category: 'distraction', label: 'Distraction / Media', color: '#f43f5e', productive: false, patterns: ['youtube.com', 'netflix.com', 'instagram.com', 'reddit.com', 'twitter.com', 'x.com', 'tiktok.com', 'primevideo.com', 'hulu.com', 'twitch.tv'] },
      { id: 'r6', category: 'breaks_movement', label: 'Away / Break', color: '#10b981', productive: false, patterns: ['afk', 'idle', 'screenSaver'] }
    ],
    syncConfig: {
      driveFolderName: 'DayPulse Activity Tracker',
      driveFolderId: '',
      driveJsonFileId: '',
      driveMarkdownFileId: '',
      localDriveMirrorPath: '',
      googleClientId: '',
      lastSyncedAt: null
    },
    days: {},
    todos: []
  };
}
