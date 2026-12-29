import React, { useMemo, useState, useRef } from 'react';
import {
  Activity, Monitor, Globe, Smartphone, Laptop, Sparkles, AlertTriangle,
  CheckCircle, Tag, ZoomIn, ZoomOut, Clock, Crosshair, X, ChevronLeft, ChevronRight
} from 'lucide-react';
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
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
}

function minutesToHHMM(mins) {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(mins)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatIsoClock(iso, withSeconds = false) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (!withSeconds) return `${hh}:${mm}`;
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function isAfkEvent(ev) {
  return ev?.app === 'AFK' || (ev?.title || '').startsWith('Away from keyboard');
}

function sourceBadgeInfo(source) {
  if (source === 'chrome') return { label: 'Browser', cls: 'bg-cyan-500/15 text-cyan-300' };
  if (source === 'phone' || source === 'android') return { label: 'Phone', cls: 'bg-emerald-500/15 text-emerald-300' };
  if (source === 'windows') return { label: 'Windows', cls: 'bg-sky-500/15 text-sky-300' };
  return { label: 'Mac', cls: 'bg-purple-500/15 text-purple-300' };
}

const ZOOM_LEVELS = [1, 2, 4, 8];
const DAY_START_MIN = 0;       // 00:00
const DAY_END_MIN = 24 * 60;   // 24:00
const DAY_SPAN_MIN = DAY_END_MIN - DAY_START_MIN;

function pctOffset(mins) {
  return Math.max(0, Math.min(100, ((mins - DAY_START_MIN) / DAY_SPAN_MIN) * 100));
}

export default function AlignmentView({ data, selectedDate, daemonHealth, onRetagTarget, onRetagEvent, readOnly = false }) {
  const [sourceFilter, setSourceFilter] = useState('all');
  const [eventSearch, setEventSearch] = useState('');

  // Interactive Timeline state: zoom, hover crosshair, pinned timestamp inspector, AFK toggle
  const [zoom, setZoom] = useState(1);
  const [hideTimelineAfk, setHideTimelineAfk] = useState(true);
  const [hoverMins, setHoverMins] = useState(null);
  const [hoverEvent, setHoverEvent] = useState(null);
  const [pinnedMins, setPinnedMins] = useState(null);
  const timelineScrollRef = useRef(null);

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

  // Dynamic hour/sub-hour tick marks based on zoom level
  const timelineTicks = useMemo(() => {
    const stepMins = zoom >= 8 ? 15 : zoom >= 4 ? 30 : zoom >= 2 ? 60 : 120;
    const list = [];
    for (let m = DAY_START_MIN; m <= DAY_END_MIN; m += stepMins) {
      if (m === DAY_END_MIN) continue;
      list.push(m);
    }
    return list;
  }, [zoom]);

  const timelineEvents = useMemo(() => {
    const base = hideTimelineAfk ? events.filter((ev) => !isAfkEvent(ev)) : events;
    // Render AFK underneath active sessions so AFK never blocks hovering real apps
    return [...base].sort((a, b) => Number(isAfkEvent(b)) - Number(isAfkEvent(a)));
  }, [events, hideTimelineAfk]);

  const scrollTimelineToMins = (targetMins, targetZoom = zoom) => {
    requestAnimationFrame(() => {
      const scroller = timelineScrollRef.current;
      if (!scroller) return;
      const totalWidth = scroller.clientWidth * targetZoom;
      const targetPx = (pctOffset(targetMins) / 100) * totalWidth;
      scroller.scrollTo({
        left: Math.max(0, targetPx - scroller.clientWidth / 2),
        behavior: 'smooth'
      });
    });
  };

  const applyZoom = (nextZoom, focusMins = pinnedMins ?? hoverMins ?? 12 * 60) => {
    const clamped = Math.max(1, Math.min(8, nextZoom));
    setZoom(clamped);
    if (clamped > 1) {
      scrollTimelineToMins(focusMins, clamped);
    }
  };

  const jumpToTimestamp = (hhmm) => {
    const mins = timeStrToMinutes(hhmm);
    if (mins === null) return;
    setPinnedMins(mins);
    const nextZoom = zoom < 4 ? 4 : zoom;
    setZoom(nextZoom);
    scrollTimelineToMins(mins, nextZoom);
  };

  const handleTimelinePointerMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const mins = DAY_START_MIN + ratio * DAY_SPAN_MIN;
    setHoverMins(mins);
  };

  const handleTimelineClick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const mins = Math.round(DAY_START_MIN + ratio * DAY_SPAN_MIN);
    setPinnedMins(mins);
  };

  const activeInspectMins = pinnedMins !== null ? pinnedMins : hoverMins;

  const inspectedSnapshot = useMemo(() => {
    if (activeInspectMins === null) return null;
    const exactEvents = events
      .filter((ev) => {
        const s = isoToMinutes(ev.startTime);
        const e = isoToMinutes(ev.endTime);
        if (s === null || e === null) return false;
        const pad = zoom <= 1 ? 2 : 0.5;
        return activeInspectMins >= s - pad && activeInspectMins <= Math.max(e, s + 0.5) + pad;
      })
      .sort((a, b) => Number(isAfkEvent(a)) - Number(isAfkEvent(b)) || b.durationSec - a.durationSec);

    const nearbyEvents =
      exactEvents.length > 0
        ? []
        : events
            .filter((ev) => {
              if (hideTimelineAfk && isAfkEvent(ev)) return false;
              const s = isoToMinutes(ev.startTime);
              const e = isoToMinutes(ev.endTime);
              if (s === null || e === null) return false;
              return Math.min(Math.abs(activeInspectMins - s), Math.abs(activeInspectMins - e)) <= 10;
            })
            .slice(0, 6);

    const plannedBlock = schedule.find((b) => {
      const s = timeStrToMinutes(b.start);
      const e = timeStrToMinutes(b.end);
      return s !== null && e !== null && activeInspectMins >= s && activeInspectMins <= e;
    });

    const overlappingCheckIns = checkIns.filter((ci) => {
      const s = timeStrToMinutes(ci.startTime);
      const e = timeStrToMinutes(ci.endTime) || (s !== null ? s + 30 : null);
      return s !== null && e !== null && activeInspectMins >= s && activeInspectMins <= e;
    });

    return {
      mins: activeInspectMins,
      hhmm: minutesToHHMM(activeInspectMins),
      exactEvents,
      nearbyEvents,
      plannedBlock,
      overlappingCheckIns
    };
  }, [activeInspectMins, events, schedule, checkIns, zoom, hideTimelineAfk]);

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

      {/* 3-Track Aligned Day Timeline (Interactive Zoom + Hover Crosshair + Timestamp Inspector) */}
      <div className="bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Schedule vs. Manual Check-Ins vs. Auto-Tracked Activity ({selectedDate})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Hover anywhere to scrub timestamps, click to pin &amp; inspect, or zoom in to see minute-by-minute activity.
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

        {/* Zoom + Timestamp Jump Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[#0b0d14] border border-slate-800/90 rounded-xl px-3 py-2">
          {/* Zoom Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-400 mr-1">Zoom:</span>
            <button
              type="button"
              disabled={zoom <= 1}
              onClick={() => {
                const idx = ZOOM_LEVELS.indexOf(zoom);
                applyZoom(ZOOM_LEVELS[Math.max(0, idx - 1)]);
              }}
              className="p-1 rounded-lg bg-[#131722] border border-slate-700 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <div className="inline-flex items-center bg-[#131722] border border-slate-800 rounded-lg p-0.5 text-[11px]">
              {ZOOM_LEVELS.map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => applyZoom(z)}
                  className={`px-2 py-0.5 rounded-md font-mono cursor-pointer transition ${
                    zoom === z ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {z}×
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={zoom >= 8}
              onClick={() => {
                const idx = ZOOM_LEVELS.indexOf(zoom);
                applyZoom(ZOOM_LEVELS[Math.min(ZOOM_LEVELS.length - 1, idx + 1)]);
              }}
              className="p-1 rounded-lg bg-[#131722] border border-slate-700 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>

            <div className="hidden md:flex items-center gap-1 ml-2">
              {[
                { label: 'Morning', mins: 9 * 60 },
                { label: 'Afternoon', mins: 15 * 60 },
                { label: 'Evening', mins: 20 * 60 }
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setZoom(4);
                    scrollTimelineToMins(preset.mins, 4);
                  }}
                  className="px-2 py-0.5 rounded-md text-[11px] bg-[#131722] border border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700 cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Check Timestamp + AFK Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
              <Clock className="w-3.5 h-3.5 text-indigo-400" />
              <span>Check time:</span>
              <input
                type="time"
                value={pinnedMins !== null ? minutesToHHMM(pinnedMins) : ''}
                onChange={(e) => e.target.value && jumpToTimestamp(e.target.value)}
                aria-label="Check activity at timestamp"
                className="bg-[#131722] border border-slate-700 rounded-lg px-2 py-0.5 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hideTimelineAfk}
                onChange={(e) => setHideTimelineAfk(e.target.checked)}
                className="rounded border-slate-700 bg-[#131722] accent-indigo-500"
              />
              Hide AFK
            </label>
          </div>
        </div>

        {/* Scrollable & Zoomable 3-Track Canvas */}
        <div ref={timelineScrollRef} className="overflow-x-auto pb-1">
          <div
            style={{ width: `${zoom * 100}%`, minWidth: '100%' }}
            onMouseMove={handleTimelinePointerMove}
            onMouseLeave={() => {
              setHoverMins(null);
              setHoverEvent(null);
            }}
            onClick={handleTimelineClick}
            onWheel={(e) => {
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                const idx = ZOOM_LEVELS.indexOf(zoom);
                if (e.deltaY < 0 && idx < ZOOM_LEVELS.length - 1) applyZoom(ZOOM_LEVELS[idx + 1]);
                if (e.deltaY > 0 && idx > 0) applyZoom(ZOOM_LEVELS[idx - 1]);
              }
            }}
            className="relative space-y-3 select-none cursor-crosshair"
          >
            {/* Hover Crosshair Line */}
            {hoverMins !== null && (
              <div
                style={{ left: `${pctOffset(hoverMins)}%` }}
                className="pointer-events-none absolute top-0 bottom-0 z-30 w-px bg-indigo-400/80"
              >
                <span className="absolute -top-0.5 -translate-x-1/2 bg-indigo-600 text-white text-[10px] font-mono px-1.5 py-0.5 rounded shadow">
                  {minutesToHHMM(hoverMins)}
                </span>
              </div>
            )}

            {/* Pinned Timestamp Marker */}
            {pinnedMins !== null && (
              <div
                style={{ left: `${pctOffset(pinnedMins)}%` }}
                className="pointer-events-none absolute top-0 bottom-0 z-30 w-0.5 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]"
              >
                <span className="absolute -top-0.5 -translate-x-1/2 bg-amber-500 text-slate-950 font-bold text-[10px] font-mono px-1.5 py-0.5 rounded shadow">
                  {minutesToHHMM(pinnedMins)}
                </span>
              </div>
            )}

            {/* Hour / Sub-Hour Axis */}
            <div className="relative h-6 border-b border-slate-800 pt-1">
              {timelineTicks.map((m) => (
                <div
                  key={m}
                  style={{ left: `${pctOffset(m)}%` }}
                  className="absolute top-0 bottom-0 flex flex-col items-center -translate-x-1/2"
                >
                  <span className="text-[10px] font-mono text-slate-500">{minutesToHHMM(m)}</span>
                </div>
              ))}
            </div>

            {/* Track 1: Planned Schedule */}
            <div className="space-y-1">
              <div className="text-[11px] font-medium text-slate-400">1. Planned Schedule</div>
              <div className="relative h-9 bg-[#0b0d14] rounded-xl border border-slate-800/80 overflow-hidden">
                {schedule.map((block) => {
                  const s = timeStrToMinutes(block.start);
                  const e = timeStrToMinutes(block.end);
                  if (s === null || e === null) return null;
                  const left = pctOffset(s);
                  const width = Math.max(0.8, pctOffset(e) - left);
                  const color = CATEGORY_META[block.category]?.color || '#64748b';
                  return (
                    <div
                      key={block.id}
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
            <div className="space-y-1">
              <div className="text-[11px] font-medium text-slate-400">2. Manual Check-Ins &amp; Mood</div>
              <div className="relative h-9 bg-[#0b0d14] rounded-xl border border-slate-800/80 overflow-hidden">
                {checkIns.map((ci) => {
                  const s = timeStrToMinutes(ci.startTime);
                  const e = timeStrToMinutes(ci.endTime) || (s !== null ? s + 30 : null);
                  if (s === null || e === null) return null;
                  const left = pctOffset(s);
                  const width = Math.max(1.2, pctOffset(e) - left);
                  const moodObj = MOOD_OPTIONS.find((x) => x.id === ci.mood) || MOOD_OPTIONS[3];
                  return (
                    <div
                      key={ci.id}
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

            {/* Track 3: Auto-Tracked Mac, Windows, Browser & Phone Activity */}
            <div className="space-y-1">
              <div className="text-[11px] font-medium text-slate-400">
                3. Auto-Tracked Multi-Device Activity (Mac, Windows, Browser &amp; Phone — hover or click any time)
              </div>
              <div className="relative h-11 bg-[#0b0d14] rounded-xl border border-slate-800/80 overflow-hidden">
                {timelineEvents.map((ev) => {
                  const s = isoToMinutes(ev.startTime);
                  const e = isoToMinutes(ev.endTime);
                  if (s === null || e === null) return null;
                  const afk = isAfkEvent(ev);
                  const left = pctOffset(s);
                  const minWidth = zoom >= 4 ? 0.25 : 0.45;
                  const width = Math.max(minWidth, pctOffset(e) - left);
                  const color = CATEGORY_META[ev.category]?.color || '#64748b';
                  const label = ev.domain || ev.app || 'Active';
                  const isHovered = hoverEvent?.id === ev.id;
                  return (
                    <div
                      key={ev.id}
                      onMouseEnter={() => setHoverEvent(ev)}
                      onMouseLeave={() => setHoverEvent((curr) => (curr?.id === ev.id ? null : curr))}
                      onClick={(clickEvent) => {
                        clickEvent.stopPropagation();
                        setPinnedMins(Math.round(s));
                      }}
                      style={{
                        left: `${left}%`,
                        width: `${width}%`,
                        backgroundColor: afk ? `${color}35` : `${color}e0`,
                        zIndex: isHovered ? 25 : afk ? 1 : 10
                      }}
                      className={`absolute ${afk ? 'top-2 bottom-2' : 'top-1 bottom-1'} rounded-md px-1 flex items-center overflow-hidden transition ${
                        isHovered ? 'ring-2 ring-white brightness-125' : 'hover:brightness-110'
                      }`}
                    >
                      {width * zoom >= 3.2 && (
                        <span className="text-[10px] font-medium text-white truncate">{label}</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Live Hover Readout OR Pinned Timestamp Inspector Panel */}
        {inspectedSnapshot ? (
          <div className="bg-[#0b0d14] border border-indigo-500/35 rounded-xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <Crosshair className={`w-3.5 h-3.5 ${pinnedMins !== null ? 'text-amber-400' : 'text-indigo-400'}`} />
                <span className="font-mono font-semibold text-white">{inspectedSnapshot.hhmm}</span>
                <span className="text-[11px] text-slate-400">
                  {pinnedMins !== null ? 'Pinned timestamp — click timeline or step ±15m' : 'Live hover — click timeline to pin'}
                </span>
              </div>
              {pinnedMins !== null && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const next = Math.max(0, pinnedMins - 15);
                      setPinnedMins(next);
                      if (zoom > 1) scrollTimelineToMins(next);
                    }}
                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-[#131722] border border-slate-700 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                  >
                    <ChevronLeft className="w-3 h-3" /> 15m
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = Math.min(24 * 60 - 1, pinnedMins + 15);
                      setPinnedMins(next);
                      if (zoom > 1) scrollTimelineToMins(next);
                    }}
                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-[#131722] border border-slate-700 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                  >
                    15m <ChevronRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPinnedMins(null)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300 cursor-pointer"
                  >
                    <X className="w-3 h-3" /> Clear
                  </button>
                </div>
              )}
            </div>

            {/* Planned block + Check-in summary at this timestamp */}
            {(inspectedSnapshot.plannedBlock || inspectedSnapshot.overlappingCheckIns.length > 0) && (
              <div className="flex flex-wrap gap-2 text-[11px]">
                {inspectedSnapshot.plannedBlock && (
                  <span className="bg-slate-800/80 border border-slate-700 text-slate-200 px-2 py-0.5 rounded-md">
                    Planned: <strong>{inspectedSnapshot.plannedBlock.title}</strong> ({inspectedSnapshot.plannedBlock.start}–{inspectedSnapshot.plannedBlock.end})
                  </span>
                )}
                {inspectedSnapshot.overlappingCheckIns.map((ci) => {
                  const mObj = MOOD_OPTIONS.find((x) => x.id === ci.mood) || MOOD_OPTIONS[3];
                  return (
                    <span
                      key={ci.id}
                      style={{ borderColor: mObj.color, backgroundColor: mObj.bg }}
                      className="border text-slate-100 px-2 py-0.5 rounded-md"
                    >
                      {mObj.emoji} {mObj.label}: {ci.note.slice(0, 70)}
                    </span>
                  );
                })}
              </div>
            )}

            {/* Tracked Activities at this timestamp */}
            {inspectedSnapshot.exactEvents.length > 0 ? (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {inspectedSnapshot.exactEvents.map((ev) => {
                  const meta = CATEGORY_META[ev.category] || CATEGORY_META.other;
                  const badge = sourceBadgeInfo(ev.source);
                  const durStr = ev.durationSec < 60 ? `${ev.durationSec}s` : formatMinutes(ev.durationSec / 60);
                  return (
                    <div
                      key={ev.id}
                      className="bg-[#131722] border border-slate-800 rounded-lg px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span className="font-mono text-[11px] text-indigo-300 shrink-0">
                          {formatIsoClock(ev.startTime, true)} – {formatIsoClock(ev.endTime, true)}
                        </span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className="text-white font-medium truncate">{ev.domain || ev.app}</span>
                        {ev.title && ev.title !== (ev.domain || ev.app) && (
                          <span className="text-slate-400 truncate hidden sm:inline">— {ev.title}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-[11px] text-slate-300">{durStr}</span>
                        {readOnly ? (
                          <span style={{ color: meta.color }} className="text-[11px]">
                            {meta.label}
                          </span>
                        ) : (
                          <select
                            value={ev.category}
                            onChange={(e) => onRetagEvent && onRetagEvent(ev.id, e.target.value)}
                            style={{ color: meta.color }}
                            className="text-[11px] bg-[#0b0d14] border border-slate-700 rounded-md px-1.5 py-0.5 cursor-pointer"
                          >
                            {Object.entries(CATEGORY_META).map(([k, m]) => (
                              <option key={k} value={k} className="bg-[#131722] text-slate-200">
                                {m.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : inspectedSnapshot.nearbyEvents.length > 0 ? (
              <div className="text-xs text-slate-400 space-y-1">
                <div>No exact event at {inspectedSnapshot.hhmm}. Nearby within ±10m:</div>
                <div className="flex flex-wrap gap-1.5">
                  {inspectedSnapshot.nearbyEvents.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => jumpToTimestamp(formatIsoClock(ev.startTime))}
                      className="text-[11px] bg-[#131722] border border-slate-700 hover:border-indigo-500 text-slate-200 px-2 py-0.5 rounded-md cursor-pointer"
                    >
                      {formatIsoClock(ev.startTime)} · {ev.domain || ev.app}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                No active tracked events at {inspectedSnapshot.hhmm}
                {hideTimelineAfk ? ' (uncheck "Hide AFK" to see idle blocks).' : '.'}
              </p>
            )}
          </div>
        ) : (
          <div className="text-[11px] text-slate-500 flex items-center justify-between">
            <span>Tip: Hover across the timeline to inspect exact timestamps, click to pin, or use Ctrl+Scroll / Zoom buttons (`1×–8×`).</span>
          </div>
        )}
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
