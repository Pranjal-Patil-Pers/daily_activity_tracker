import React, { useMemo, useState } from 'react';
import { Activity, Monitor, Globe, Smartphone, Laptop, Sparkles, AlertTriangle, CheckCircle, Tag } from 'lucide-react';
import { CATEGORY_META, MOOD_OPTIONS, formatMinutes } from '../data/defaultSeed.js';

function timeStrToMinutes(t) {
  if (!t) return null;
  const [h, m] = t.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function isoToMinutes(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.getHours() * 60 + d.getMinutes();
}

const DAY_START_MIN = 6 * 60; // 06:00
const DAY_END_MIN = 23 * 60;  // 23:00
const DAY_SPAN_MIN = DAY_END_MIN - DAY_START_MIN;

function pctOffset(mins) {
  return Math.max(0, Math.min(100, ((mins - DAY_START_MIN) / DAY_SPAN_MIN) * 100));
}

export default function AlignmentView({ data, selectedDate, daemonHealth, onRetagTarget, onRetagEvent, readOnly = false }) {
  const [sourceFilter, setSourceFilter] = useState('all');
  const [eventSearch, setEventSearch] = useState('');
  const day = data.days[selectedDate];
  const schedule = data.goals?.scheduleTemplate || [];
  const events = day.activityEvents || [];
  const checkIns = day.checkIns || [];

  const stats = useMemo(() => {
    const byCategory = {};
    const byTarget = {};
    let focusSec = 0;
    let distractionSec = 0;
    let totalTrackedSec = 0;
    let activeTrackedSec = 0;

    for (const ev of events) {
      const sec = Number(ev.durationSec || 0);
      totalTrackedSec += sec;
      byCategory[ev.category] = (byCategory[ev.category] || 0) + sec;
      const meta = CATEGORY_META[ev.category] || CATEGORY_META.other;
      if (meta.productive) focusSec += sec;
      if (ev.category === 'distraction') distractionSec += sec;

      const isAfk = ev.app === 'AFK' || (ev.title || '').startsWith('Away from keyboard');
      if (isAfk) continue;
      activeTrackedSec += sec;

      const key = ev.domain || ev.app || 'Unknown';
      if (!byTarget[key]) {
        byTarget[key] = { key, app: ev.app, domain: ev.domain, source: ev.source, category: ev.category, durationSec: 0 };
      }
      byTarget[key].durationSec += sec;
    }

    const topTargets = Object.values(byTarget)
      .sort((a, b) => b.durationSec - a.durationSec)
      .slice(0, 15);

    const activeNonBreak = focusSec + distractionSec;
    const focusScore = activeNonBreak > 0 ? Math.round((focusSec / activeNonBreak) * 100) : 0;

    return {
      byCategory,
      topTargets,
      focusMins: Math.round(focusSec / 60),
      distractionMins: Math.round(distractionSec / 60),
      totalTrackedMins: Math.round(totalTrackedSec / 60),
      activeTrackedSec,
      focusScore
    };
  }, [events]);

  // Align check-ins with overlapping tracked activity
  const alignedPairs = useMemo(() => {
    return checkIns.map((ci) => {
      const startM = timeStrToMinutes(ci.startTime);
      const endM = timeStrToMinutes(ci.endTime) || (startM !== null ? startM + 45 : null);
      const overlapping = events.filter((ev) => {
        const es = isoToMinutes(ev.startTime);
        const ee = isoToMinutes(ev.endTime);
        if (es === null || ee === null || startM === null || endM === null) return false;
        return Math.max(startM, es) < Math.min(endM, ee);
      });
      const focusOverlap = overlapping
        .filter((e) => CATEGORY_META[e.category]?.productive)
        .reduce((s, e) => s + Number(e.durationSec || 0), 0);
      const distractOverlap = overlapping
        .filter((e) => e.category === 'distraction')
        .reduce((s, e) => s + Number(e.durationSec || 0), 0);
      return {
        ci,
        overlapping,
        focusMins: Math.round(focusOverlap / 60),
        distractMins: Math.round(distractOverlap / 60)
      };
    });
  }, [checkIns, events]);

  const hours = [6, 8, 10, 12, 14, 16, 18, 20, 22];

  return (
    <div className="space-y-6">
      {/* Live Tracker Status + Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#131722] border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400 mb-1 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            Live Auto-Tracker
          </div>
          {daemonHealth?.currentActivity ? (
            <>
              <div className="text-sm font-semibold text-white truncate">
                {daemonHealth.currentActivity.domain || daemonHealth.currentActivity.app}
              </div>
              <div className="text-xs text-slate-400 truncate mt-0.5">
                {daemonHealth.currentActivity.title}
              </div>
            </>
          ) : (
            <div className="text-sm text-slate-400">
              {daemonHealth ? 'Active (waiting for window)' : 'Local Mac daemon offline'}
            </div>
          )}
          {day.phoneStats && (day.phoneStats.unlocks > 0 || day.phoneStats.notifications > 0) && (
            <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center gap-3 text-[11px] text-emerald-300">
              <Smartphone className="w-3 h-3 shrink-0" />
              <span>{day.phoneStats.unlocks} unlocks</span>
              <span className="text-slate-600">·</span>
              <span>{day.phoneStats.notifications} notifs</span>
            </div>
          )}
        </div>

        <div className="bg-[#131722] border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400 mb-1">Focus Time ({selectedDate})</div>
          <div className="text-2xl font-bold text-emerald-400">{formatMinutes(stats.focusMins)}</div>
          <div className="text-xs text-slate-500 mt-0.5">
            Daily goal: {formatMinutes(data.goals?.dailyTargets?.focusMinutes || 240)}
          </div>
        </div>

        <div className="bg-[#131722] border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400 mb-1">Distraction ({selectedDate})</div>
          <div className="text-2xl font-bold text-rose-400">{formatMinutes(stats.distractionMins)}</div>
          <div className="text-xs text-slate-500 mt-0.5">
            Daily budget: {formatMinutes(data.goals?.dailyTargets?.maxDistractionMinutes || 60)}
          </div>
        </div>

        <div className="bg-[#131722] border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400 mb-1">Focus Score ({selectedDate})</div>
          <div className="text-2xl font-bold text-indigo-400">{stats.focusScore}%</div>
          <div className="text-xs text-slate-500 mt-0.5">
            Productive / (Productive + Distraction)
          </div>
        </div>
      </div>

      {/* 3-Track Aligned Day Timeline */}
      <div className="bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Schedule vs. Manual Check-Ins vs. Auto-Tracked Activity ({selectedDate})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              See exactly how your planned schedule, emotional state, and actual Mac/Chrome usage line up hour by hour.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px]">
            {Object.entries(CATEGORY_META).filter(([k]) => k !== 'other').map(([k, meta]) => (
              <span key={k} className="inline-flex items-center gap-1.5 text-slate-300">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: meta.color }} />
                {meta.label}
              </span>
            ))}
          </div>
        </div>

        {/* Hour Axis */}
        <div className="relative h-5 border-b border-slate-800">
          {hours.map((h) => (
            <span
              key={h}
              style={{ left: `${pctOffset(h * 60)}%` }}
              className="absolute -translate-x-1/2 text-[10px] font-mono text-slate-500"
            >
              {String(h).padStart(2, '0')}:00
            </span>
          ))}
        </div>

        {/* Track 1: Planned Schedule */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-400">1. Planned Schedule</div>
          <div className="relative h-9 bg-[#0b0d14] rounded-xl border border-slate-800/80 overflow-hidden">
            {schedule.map((block) => {
              const s = timeStrToMinutes(block.start);
              const e = timeStrToMinutes(block.end);
              if (s === null || e === null) return null;
              const left = pctOffset(s);
              const width = Math.max(1.5, pctOffset(e) - left);
              const color = CATEGORY_META[block.category]?.color || '#64748b';
              return (
                <div
                  key={block.id}
                  title={`${block.start}–${block.end}: ${block.title}`}
                  style={{ left: `${left}%`, width: `${width}%`, backgroundColor: `${color}30`, borderColor: color }}
                  className="absolute top-1 bottom-1 rounded-md border px-1.5 flex items-center overflow-hidden"
                >
                  <span className="text-[10px] text-slate-100 truncate">{block.title}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Track 2: Manual Check-Ins & Mood */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-400">2. Manual Check-Ins & Mood</div>
          <div className="relative h-9 bg-[#0b0d14] rounded-xl border border-slate-800/80 overflow-hidden">
            {checkIns.map((ci) => {
              const s = timeStrToMinutes(ci.startTime);
              const e = timeStrToMinutes(ci.endTime) || (s !== null ? s + 30 : null);
              if (s === null || e === null) return null;
              const left = pctOffset(s);
              const width = Math.max(2, pctOffset(e) - left);
              const moodObj = MOOD_OPTIONS.find((x) => x.id === ci.mood) || MOOD_OPTIONS[3];
              return (
                <div
                  key={ci.id}
                  title={`${ci.startTime}${ci.endTime ? `–${ci.endTime}` : ''} [${moodObj.label}]: ${ci.note}`}
                  style={{ left: `${left}%`, width: `${width}%`, backgroundColor: moodObj.bg, borderColor: moodObj.color }}
                  className="absolute top-1 bottom-1 rounded-md border px-1.5 flex items-center gap-1 overflow-hidden"
                >
                  <span className="text-[10px]">{moodObj.emoji}</span>
                  <span className="text-[10px] text-slate-100 truncate">{moodObj.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Track 3: Auto-Tracked Mac, Windows, Browser & Pixel Activity */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-400">3. Auto-Tracked Multi-Device Activity (Mac, Windows, Browser & Pixel — hover for details)</div>
          <div className="relative h-9 bg-[#0b0d14] rounded-xl border border-slate-800/80 overflow-hidden">
            {events.map((ev) => {
              const s = isoToMinutes(ev.startTime);
              const e = isoToMinutes(ev.endTime);
              if (s === null || e === null) return null;
              const left = pctOffset(s);
              const width = Math.max(0.8, pctOffset(e) - left);
              const color = CATEGORY_META[ev.category]?.color || '#64748b';
              const label = ev.domain || ev.app || 'Active';
              const durLabel = ev.durationSec < 60 ? `${ev.durationSec}s` : formatMinutes(ev.durationSec / 60);
              return (
                <div
                  key={ev.id}
                  title={`${ev.app} — ${ev.title} (${durLabel})`}
                  style={{ left: `${left}%`, width: `${width}%`, backgroundColor: `${color}dd` }}
                  className="absolute top-1 bottom-1 rounded-md px-1 flex items-center overflow-hidden hover:brightness-110 transition"
                >
                  {width >= 3.5 && (
                    <span className="text-[10px] font-medium text-white truncate">{label}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Grid: Mood-Activity Alignment Cards + Top Apps/Websites */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-400" />
            Mood & Auto-Tracker Alignment
          </h3>
          {alignedPairs.length === 0 ? (
            <p className="text-sm text-slate-500">Log check-ins to compare them with your tracked activity.</p>
          ) : (
            <div className="space-y-2.5">
              {alignedPairs.map(({ ci, overlapping, focusMins, distractMins }) => {
                const moodObj = MOOD_OPTIONS.find((x) => x.id === ci.mood) || MOOD_OPTIONS[3];
                return (
                  <div key={ci.id} className="bg-[#0b0d14] border border-slate-800 rounded-xl p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-indigo-300">{ci.startTime}{ci.endTime ? `–${ci.endTime}` : ''}</span>
                        <span style={{ color: moodObj.color }} className="font-medium">
                          {moodObj.emoji} {moodObj.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {focusMins > 0 && (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <CheckCircle className="w-3 h-3" /> {focusMins}m focus
                          </span>
                        )}
                        {distractMins > 0 && (
                          <span className="inline-flex items-center gap-1 text-rose-400">
                            <AlertTriangle className="w-3 h-3" /> {distractMins}m distraction
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-300 line-clamp-2">{ci.note}</p>
                    {overlapping.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {overlapping.slice(0, 4).map((ov) => (
                          <span key={ov.id} className="text-[10px] bg-slate-800/80 text-slate-300 px-2 py-0.5 rounded-md">
                            {ov.domain || ov.app} ({formatMinutes(ov.durationSec / 60)})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Monitor className="w-4 h-4 text-cyan-400" />
            Top Apps & Websites Tracked ({selectedDate})
          </h3>
          {stats.topTargets.length === 0 ? (
            <p className="text-sm text-slate-500">
              No automatic events recorded for {selectedDate} yet. Run `tracker-daemon` and load the Chrome extension to capture live usage.
            </p>
          ) : (
            <div className="space-y-2.5">
              {stats.topTargets.map((item) => {
                const meta = CATEGORY_META[item.category] || CATEGORY_META.other;
                const pct = Math.min(100, Math.round((item.durationSec / Math.max(1, stats.activeTrackedSec)) * 100));
                return (
                  <div key={item.key} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        {item.source === 'phone' || item.source === 'android' ? (
                          <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : item.source === 'windows' ? (
                          <Laptop className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        ) : item.domain ? (
                          <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        ) : (
                          <Monitor className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                        <span className="text-slate-200 font-medium truncate">{item.key}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {readOnly ? (
                          <span style={{ color: meta.color }} className="text-[11px] bg-[#0b0d14] border border-slate-800 rounded-md px-1.5 py-0.5">
                            {meta.label}
                          </span>
                        ) : (
                          <select
                            value={item.category}
                            onChange={(e) => onRetagTarget && onRetagTarget(item.key, e.target.value)}
                            title="Change tag for this app/site (updates past events & future auto-tracking)"
                            style={{ color: meta.color }}
                            className="text-[11px] bg-[#0b0d14] border border-slate-700 hover:border-slate-500 rounded-md px-1.5 py-0.5 cursor-pointer focus:outline-none focus:border-indigo-500"
                          >
                            {Object.entries(CATEGORY_META).map(([k, m]) => (
                              <option key={k} value={k} className="bg-[#131722] text-slate-200">
                                {m.label}
                              </option>
                            ))}
                          </select>
                        )}
                        <span className="font-mono text-slate-300 w-12 text-right">
                          {item.durationSec < 60 ? `${item.durationSec}s` : formatMinutes(item.durationSec / 60)}
                        </span>
                      </div>
                    </div>
                    <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: meta.color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Individual Recorded Activity Events (Re-tag any single Mac or Browser event) */}
      <div className="bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Tag className="w-4 h-4 text-indigo-400" />
              Recorded Activity Log — Mac, Windows, Browser & Phone ({events.length})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {readOnly
                ? 'Cross-device recorded activity sessions across all connected devices.'
                : "Change a single event's tag (e.g., an educational YouTube video → SQL Study) without changing the rule for the whole app/site."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-[#0b0d14] border border-slate-800 rounded-lg p-0.5 text-[11px]">
              {[
                { id: 'all', label: 'All' },
                { id: 'macos', label: 'Mac' },
                { id: 'windows', label: 'Windows' },
                { id: 'chrome', label: 'Browser' },
                { id: 'phone', label: 'Phone' }
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSourceFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                    sourceFilter === tab.id ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={eventSearch}
              onChange={(e) => setEventSearch(e.target.value)}
              placeholder="Filter by app, site, or title..."
              className="bg-[#0b0d14] border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        {events.length === 0 ? (
          <p className="text-sm text-slate-500 text-center py-6">No recorded activity events for {selectedDate} yet.</p>
        ) : (
          <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
            {[...events]
              .reverse()
              .filter((ev) => {
                if (sourceFilter === 'phone') {
                  if (ev.source !== 'phone' && ev.source !== 'android') return false;
                } else if (sourceFilter !== 'all' && ev.source !== sourceFilter) {
                  return false;
                }
                if (!eventSearch.trim()) return true;
                const q = eventSearch.toLowerCase();
                return `${ev.app || ''} ${ev.domain || ''} ${ev.title || ''}`.toLowerCase().includes(q);
              })
              .map((ev) => {
                const meta = CATEGORY_META[ev.category] || CATEGORY_META.other;
                const startDt = new Date(ev.startTime);
                const timeStr = Number.isNaN(startDt.getTime())
                  ? ''
                  : `${String(startDt.getHours()).padStart(2, '0')}:${String(startDt.getMinutes()).padStart(2, '0')}`;
                const durStr = ev.durationSec < 60 ? `${ev.durationSec}s` : formatMinutes(ev.durationSec / 60);

                return (
                  <div
                    key={ev.id}
                    className="bg-[#0b0d14] border border-slate-800/80 hover:border-slate-700 rounded-xl px-3 py-2 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span className="font-mono text-slate-500 shrink-0 w-11">{timeStr}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                        ev.source === 'chrome'
                          ? 'bg-cyan-500/15 text-cyan-300'
                          : ev.source === 'phone' || ev.source === 'android'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : ev.source === 'windows'
                          ? 'bg-sky-500/15 text-sky-300'
                          : 'bg-purple-500/15 text-purple-300'
                      }`}>
                        {ev.source === 'chrome'
                          ? 'Browser'
                          : ev.source === 'phone' || ev.source === 'android'
                          ? 'Phone'
                          : ev.source === 'windows'
                          ? 'Windows'
                          : 'Mac'}
                      </span>
                      <span className="font-medium text-slate-200 shrink-0 max-w-[140px] truncate">
                        {ev.domain || ev.app}
                      </span>
                      <span className="text-slate-400 truncate">{ev.title}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {readOnly ? (
                        <span style={{ color: meta.color }} className="text-[11px] bg-[#131722] border border-slate-800 rounded-md px-2 py-0.5">
                          {meta.label}
                        </span>
                      ) : (
                        <select
                          value={ev.category}
                          onChange={(e) => onRetagEvent && onRetagEvent(ev.id, e.target.value)}
                          style={{ color: meta.color }}
                          className="text-[11px] bg-[#131722] border border-slate-700 hover:border-slate-500 rounded-md px-2 py-0.5 cursor-pointer focus:outline-none focus:border-indigo-500"
                        >
                          {Object.entries(CATEGORY_META).map(([k, m]) => (
                            <option key={k} value={k} className="bg-[#131722] text-slate-200">
                              {m.label}
                            </option>
                          ))}
                        </select>
                      )}
                      <span className="font-mono text-slate-400 w-12 text-right">{durStr}</span>
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
}
