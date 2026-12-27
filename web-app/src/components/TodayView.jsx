import React, { useState } from 'react';
import {
  Plus, Minus, CheckCircle2, Circle, Sparkles, Clock, Trash2,
  Target, Flame, BookOpen, Code2, Briefcase, HeartHandshake, Send, Pencil, Check, X
} from 'lucide-react';
import {
  MOOD_OPTIONS,
  CATEGORY_META,
  getLocalTimeString,
  computeCumulativeTotals
} from '../data/defaultSeed.js';

export default function TodayView({ data, selectedDate, onUpdateDay, readOnly = false }) {
  const day = data.days[selectedDate];
  const cumulative = computeCumulativeTotals(data.days)[selectedDate] || {
    jobApplications: 0,
    sqlProblems: 0,
    dsaProblems: 0
  };
  const targets = data.goals?.dailyTargets || {};
  const habits = data.goals?.defaultHabits || [];

  const [mood, setMood] = useState('focused');
  const [energy, setEnergy] = useState(3);
  const [category, setCategory] = useState('study_sql');
  const [startTime, setStartTime] = useState(getLocalTimeString());
  const [endTime, setEndTime] = useState('');
  const [note, setNote] = useState('');

  const [newDsaId, setNewDsaId] = useState('');
  const [newDsaName, setNewDsaName] = useState('');
  const [newDsaTopic, setNewDsaTopic] = useState('');

  const [editingCiId, setEditingCiId] = useState(null);
  const [ciDraft, setCiDraft] = useState({ startTime: '', endTime: '', mood: 'neutral', energy: 3, category: 'other', note: '' });

  const [editingDsaIdx, setEditingDsaIdx] = useState(null);
  const [dsaDraft, setDsaDraft] = useState({ id: '', name: '', topic: '' });

  const updateMetrics = (patch) => {
    if (readOnly) return;
    onUpdateDay(selectedDate, (d) => ({
      ...d,
      metrics: { ...(d.metrics || {}), ...patch }
    }));
  };

  const toggleHabit = (habitLabel) => {
    if (readOnly) return;
    onUpdateDay(selectedDate, (d) => {
      const set = new Set(d.habitsCompleted || []);
      if (set.has(habitLabel)) set.delete(habitLabel);
      else set.add(habitLabel);
      return { ...d, habitsCompleted: Array.from(set) };
    });
  };

  const handleAddCheckIn = (e) => {
    e.preventDefault();
    if (!note.trim()) return;
    const entry = {
      id: `ci-${Date.now()}`,
      startTime: startTime || getLocalTimeString(),
      endTime: endTime.trim(),
      mood,
      energy: Number(energy),
      category,
      note: note.trim()
    };
    onUpdateDay(selectedDate, (d) => ({
      ...d,
      checkIns: [...(d.checkIns || []), entry].sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''))
    }));
    setNote('');
    setStartTime(getLocalTimeString());
    setEndTime('');
  };

  const handleDeleteCheckIn = (id) => {
    if (editingCiId === id) setEditingCiId(null);
    onUpdateDay(selectedDate, (d) => ({
      ...d,
      checkIns: (d.checkIns || []).filter((c) => c.id !== id)
    }));
  };

  const startEditCheckIn = (ci) => {
    setEditingCiId(ci.id);
    setCiDraft({
      startTime: ci.startTime || '',
      endTime: ci.endTime || '',
      mood: ci.mood || 'neutral',
      energy: Number(ci.energy || 3),
      category: ci.category || 'other',
      note: ci.note || ''
    });
  };

  const saveEditCheckIn = (id) => {
    if (!ciDraft.note.trim()) return;
    onUpdateDay(selectedDate, (d) => ({
      ...d,
      checkIns: (d.checkIns || [])
        .map((c) =>
          c.id === id
            ? {
                ...c,
                startTime: ciDraft.startTime || c.startTime,
                endTime: ciDraft.endTime.trim(),
                mood: ciDraft.mood,
                energy: Number(ciDraft.energy),
                category: ciDraft.category,
                note: ciDraft.note.trim()
              }
            : c
        )
        .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''))
    }));
    setEditingCiId(null);
  };

  const startEditDsa = (idx, item) => {
    setEditingDsaIdx(idx);
    setDsaDraft({ id: item.id || '', name: item.name || '', topic: item.topic || '' });
  };

  const saveEditDsa = (idx) => {
    if (!dsaDraft.id.trim()) return;
    onUpdateDay(selectedDate, (d) => {
      const list = [...(d.metrics?.dsaSolvedList || [])];
      list[idx] = {
        id: dsaDraft.id.trim().toUpperCase(),
        name: dsaDraft.name.trim(),
        topic: dsaDraft.topic.trim() || 'General'
      };
      return { ...d, metrics: { ...(d.metrics || {}), dsaSolvedList: list } };
    });
    setEditingDsaIdx(null);
  };

  const deleteDsa = (idx) => {
    if (editingDsaIdx === idx) setEditingDsaIdx(null);
    onUpdateDay(selectedDate, (d) => {
      const list = (d.metrics?.dsaSolvedList || []).filter((_, i) => i !== idx);
      return {
        ...d,
        metrics: {
          ...(d.metrics || {}),
          dsaSolvedList: list,
          dsaProblems: Math.max(0, Number(d.metrics?.dsaProblems || 0) - 1)
        }
      };
    });
  };

  const handleAddDsaProblem = (e) => {
    e.preventDefault();
    if (!newDsaId.trim()) return;
    const item = {
      id: newDsaId.trim().toUpperCase(),
      name: newDsaName.trim(),
      topic: newDsaTopic.trim() || 'General'
    };
    onUpdateDay(selectedDate, (d) => {
      const list = [...(d.metrics?.dsaSolvedList || []), item];
      return {
        ...d,
        metrics: {
          ...(d.metrics || {}),
          dsaSolvedList: list,
          dsaProblems: Math.max(Number(d.metrics?.dsaProblems || 0) + 1, list.length)
        }
      };
    });
    setNewDsaId('');
    setNewDsaName('');
    setNewDsaTopic('');
  };

  const m = day.metrics || {};

  return (
    <div className="space-y-6">
      {/* Primary Focus Banner & Schedule Checkpoints */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-gradient-to-br from-indigo-500/15 via-[#131722] to-[#131722] border border-indigo-500/25 rounded-2xl p-5">
          <div className="flex items-center justify-between gap-3 mb-2">
            <div className="flex items-center gap-2 text-indigo-300 text-xs font-semibold uppercase tracking-wider">
              <Sparkles className="w-4 h-4" />
              One Primary Topic Today
            </div>
            <button
              type="button"
              disabled={readOnly}
              onClick={() =>
                !readOnly &&
                onUpdateDay(selectedDate, (d) => ({
                  ...d,
                  status: d.status === 'completed' ? 'in_progress' : 'completed'
                }))
              }
              className={`text-[11px] px-2.5 py-0.5 rounded-full border transition ${
                readOnly ? 'cursor-default' : 'cursor-pointer'
              } ${
                day.status === 'completed'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              }`}
              title={readOnly ? 'Day status' : 'Click to toggle day status'}
            >
              {day.status === 'completed' ? 'Completed' : 'In Progress'}
            </button>
          </div>
          <input
            type="text"
            readOnly={readOnly}
            value={day.primaryTopic || ''}
            onChange={(e) => !readOnly && onUpdateDay(selectedDate, (d) => ({ ...d, primaryTopic: e.target.value }))}
            placeholder="e.g., SQL Window Functions + LC 1303, 178, 185"
            className="w-full bg-[#0b0d14]/70 border border-slate-700/70 rounded-xl px-4 py-2.5 text-base font-medium text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
          />
        </div>

        <div className="bg-[#131722] border border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center gap-2 text-slate-300 text-xs font-semibold uppercase tracking-wider">
            <Clock className="w-4 h-4 text-emerald-400" />
            Schedule Anchors
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Wake (Target {data.goals?.wakeTarget || '06:00'})
              </label>
              <input
                type="time"
                disabled={readOnly}
                value={day.wakeTime || ''}
                onChange={(e) => !readOnly && onUpdateDay(selectedDate, (d) => ({ ...d, wakeTime: e.target.value }))}
                className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-2.5 py-1.5 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Focus Start ({data.goals?.startFocusTarget || '07:30'})
              </label>
              <input
                type="time"
                disabled={readOnly}
                value={day.firstFocusTime || ''}
                onChange={(e) => !readOnly && onUpdateDay(selectedDate, (d) => ({ ...d, firstFocusTime: e.target.value }))}
                className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-2.5 py-1.5 text-sm text-slate-100"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Daily Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard
          icon={<Briefcase className="w-4 h-4 text-indigo-400" />}
          title="Job Applications"
          value={m.jobApplications || 0}
          target={targets.jobApplications || 10}
          cumulative={cumulative.jobApplications}
          accent="indigo"
          readOnly={readOnly}
          onSet={(val) => updateMetrics({ jobApplications: Math.max(0, val) })}
          onDelta={(delta) => updateMetrics({ jobApplications: Math.max(0, Number(m.jobApplications || 0) + delta) })}
        />
        <MetricCard
          icon={<BookOpen className="w-4 h-4 text-cyan-400" />}
          title="SQL Problems"
          value={m.sqlProblems || 0}
          target={targets.sqlProblems || 3}
          cumulative={cumulative.sqlProblems}
          accent="cyan"
          readOnly={readOnly}
          onSet={(val) => updateMetrics({ sqlProblems: Math.max(0, val) })}
          onDelta={(delta) => updateMetrics({ sqlProblems: Math.max(0, Number(m.sqlProblems || 0) + delta) })}
        />
        <MetricCard
          icon={<Code2 className="w-4 h-4 text-purple-400" />}
          title="DSA Problems"
          value={m.dsaProblems || 0}
          target={targets.dsaProblems || 2}
          cumulative={cumulative.dsaProblems}
          accent="purple"
          readOnly={readOnly}
          onSet={(val) => updateMetrics({ dsaProblems: Math.max(0, val) })}
          onDelta={(delta) => updateMetrics({ dsaProblems: Math.max(0, Number(m.dsaProblems || 0) + delta) })}
        />
        <MetricCard
          icon={<HeartHandshake className="w-4 h-4 text-amber-400" />}
          title="Outreach / Admin"
          value={m.outreachAdmin || 0}
          target={1}
          accent="amber"
          readOnly={readOnly}
          onSet={(val) => updateMetrics({ outreachAdmin: Math.max(0, val) })}
          onDelta={(delta) => updateMetrics({ outreachAdmin: Math.max(0, Number(m.outreachAdmin || 0) + delta) })}
        />
      </div>

      {/* Two-column Main Body: Check-Ins + Notes/Habits/DSA */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 cols: Quick Check-In Composer & Feed */}
        <div className="lg:col-span-2 space-y-5">
          {!readOnly && <form onSubmit={handleAddCheckIn} className="bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Flame className="w-4 h-4 text-indigo-400" />
                Log Hourly & Emotional Check-In
              </h2>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span>Energy:</span>
                {[1, 2, 3, 4, 5].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setEnergy(lvl)}
                    className={`w-6 h-6 rounded-md text-xs font-semibold transition ${
                      energy === lvl
                        ? 'bg-indigo-500 text-white'
                        : 'bg-[#0b0d14] text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            {/* Mood chips */}
            <div className="flex flex-wrap gap-1.5">
              {MOOD_OPTIONS.map((opt) => {
                const active = mood === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMood(opt.id)}
                    style={active ? { backgroundColor: opt.bg, borderColor: opt.color, color: '#fff' } : {}}
                    className={`px-2.5 py-1 rounded-full text-xs border transition flex items-center gap-1 ${
                      active
                        ? 'font-medium'
                        : 'bg-[#0b0d14] border-slate-800 text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    <span>{opt.emoji}</span>
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Start Time</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-2.5 py-1.5 text-sm text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">End Time (optional)</label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-2.5 py-1.5 text-sm text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Activity Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-lg px-2.5 py-1.5 text-sm text-slate-100"
                >
                  {Object.entries(CATEGORY_META).map(([key, meta]) => (
                    <option key={key} value={key}>{meta.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What did you do, how did you feel, and did anything trigger resistance or help you reset?"
              className="w-full bg-[#0b0d14] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium px-4 py-2 rounded-xl transition cursor-pointer"
              >
                <Send className="w-4 h-4" />
                Add Check-In
              </button>
            </div>
          </form>}

          {/* Check-Ins Timeline Feed */}
          <div className="bg-[#131722] border border-slate-800 rounded-2xl p-5">
            <h3 className="text-sm font-semibold text-white mb-4">
              Hourly & Emotional Check-Ins ({(day.checkIns || []).length})
            </h3>
            {(day.checkIns || []).length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                No check-ins logged for {selectedDate} yet. Use the form above or your Mac desktop widget!
              </p>
            ) : (
              <div className="space-y-3">
                {day.checkIns.map((ci) => {
                  const isEditing = !readOnly && editingCiId === ci.id;
                  const moodObj = MOOD_OPTIONS.find((x) => x.id === ci.mood) || MOOD_OPTIONS[3];
                  const catObj = CATEGORY_META[ci.category] || CATEGORY_META.other;

                  if (isEditing) {
                    return (
                      <div
                        key={ci.id}
                        className="bg-[#0b0d14] border border-indigo-500/50 rounded-xl p-3.5 space-y-3"
                      >
                        <div className="flex flex-wrap gap-1.5">
                          {MOOD_OPTIONS.map((opt) => {
                            const active = ciDraft.mood === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setCiDraft({ ...ciDraft, mood: opt.id })}
                                style={active ? { backgroundColor: opt.bg, borderColor: opt.color, color: '#fff' } : {}}
                                className={`px-2 py-0.5 rounded-full text-[11px] border transition flex items-center gap-1 cursor-pointer ${
                                  active
                                    ? 'font-medium'
                                    : 'bg-[#131722] border-slate-800 text-slate-400 hover:border-slate-600'
                                }`}
                              >
                                <span>{opt.emoji}</span>
                                <span>{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <input
                            type="time"
                            value={ciDraft.startTime}
                            onChange={(e) => setCiDraft({ ...ciDraft, startTime: e.target.value })}
                            className="bg-[#131722] border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-100"
                          />
                          <input
                            type="time"
                            value={ciDraft.endTime}
                            onChange={(e) => setCiDraft({ ...ciDraft, endTime: e.target.value })}
                            className="bg-[#131722] border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-100"
                          />
                          <select
                            value={ciDraft.category}
                            onChange={(e) => setCiDraft({ ...ciDraft, category: e.target.value })}
                            className="bg-[#131722] border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-100"
                          >
                            {Object.entries(CATEGORY_META).map(([k, meta]) => (
                              <option key={k} value={k}>{meta.label}</option>
                            ))}
                          </select>
                          <select
                            value={ciDraft.energy}
                            onChange={(e) => setCiDraft({ ...ciDraft, energy: Number(e.target.value) })}
                            className="bg-[#131722] border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-100"
                          >
                            {[1, 2, 3, 4, 5].map((lvl) => (
                              <option key={lvl} value={lvl}>Energy {lvl}/5</option>
                            ))}
                          </select>
                        </div>
                        <textarea
                          rows={3}
                          value={ciDraft.note}
                          onChange={(e) => setCiDraft({ ...ciDraft, note: e.target.value })}
                          className="w-full bg-[#131722] border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
                          autoFocus
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingCiId(null)}
                            className="inline-flex items-center gap-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs px-3 py-1.5 rounded-lg cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" /> Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => saveEditCheckIn(ci.id)}
                            className="inline-flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white text-xs px-3 py-1.5 rounded-lg cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" /> Save Entry
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={ci.id}
                      onDoubleClick={() => !readOnly && startEditCheckIn(ci)}
                      className="group bg-[#0b0d14]/80 border border-slate-800/90 hover:border-slate-700 rounded-xl p-3.5 flex gap-3 items-start transition"
                    >
                      <div className="min-w-[84px] text-xs font-mono text-indigo-300 pt-0.5">
                        {ci.startTime}
                        {ci.endTime ? `–${ci.endTime}` : ''}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1.5">
                          <span
                            style={{ backgroundColor: moodObj.bg, color: moodObj.color }}
                            className="px-2 py-0.5 rounded-full text-[11px] font-medium"
                          >
                            {moodObj.emoji} {moodObj.label}
                          </span>
                          <span
                            style={{ color: catObj.color }}
                            className="text-[11px] font-medium bg-slate-800/70 px-2 py-0.5 rounded-full"
                          >
                            {catObj.label}
                          </span>
                          {ci.energy && (
                            <span className="text-[11px] text-slate-500">
                              Energy {ci.energy}/5
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-slate-200 leading-relaxed">{ci.note}</p>
                      </div>
                      {!readOnly && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditCheckIn(ci)}
                            className="text-slate-400 hover:text-indigo-300 p-1 transition cursor-pointer"
                            title="Edit check-in"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCheckIn(ci.id)}
                            className="text-slate-500 hover:text-rose-400 p-1 transition cursor-pointer"
                            title="Delete check-in"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Col: Habits, SQL/Outreach Notes & DSA Solved List */}
        <div className="space-y-5">
          {/* Habits Checklist */}
          <div className="bg-[#131722] border border-slate-800 rounded-2xl p-5">
            <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
              <Target className="w-4 h-4 text-emerald-400" />
              Habits & Movement
            </h3>
            <div className="space-y-2">
              {habits.map((h) => {
                const done = (day.habitsCompleted || []).includes(h);
                return (
                  <button
                    key={h}
                    disabled={readOnly}
                    onClick={() => toggleHabit(h)}
                    className={`w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl border text-sm transition ${
                      readOnly ? 'cursor-default' : 'cursor-pointer'
                    } ${
                      done
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                        : 'bg-[#0b0d14] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                    <span className={done ? 'line-through opacity-85' : ''}>{h}</span>
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              readOnly={readOnly}
              value={m.habitsNote || ''}
              onChange={(e) => updateMetrics({ habitsNote: e.target.value })}
              placeholder="Extra habit / movement notes..."
              className="mt-3 w-full bg-[#0b0d14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder-slate-500"
            />
          </div>

          {/* SQL & Outreach Progress Notes */}
          <div className="bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">SQL & Outreach Notes</h3>
            <div>
              <label className="block text-[11px] text-cyan-400 mb-1">SQL Progress</label>
              <textarea
                rows={2}
                readOnly={readOnly}
                value={m.sqlNote || ''}
                onChange={(e) => updateMetrics({ sqlNote: e.target.value })}
                placeholder="e.g., 50% Window Functions + LC 1303, 178, 185"
                className="w-full bg-[#0b0d14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder-slate-500"
              />
            </div>
            <div>
              <label className="block text-[11px] text-amber-400 mb-1">Outreach / Admin</label>
              <input
                type="text"
                readOnly={readOnly}
                value={m.outreachNote || ''}
                onChange={(e) => updateMetrics({ outreachNote: e.target.value })}
                placeholder="e.g., Submitted NGO outreach form"
                className="w-full bg-[#0b0d14] border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder-slate-500"
              />
            </div>
          </div>

          {/* DSA Problems Solved */}
          <div className="bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">DSA / LeetCode Solved</h3>
            {(m.dsaSolvedList || []).length > 0 && (
              <div className="space-y-1.5">
                {m.dsaSolvedList.map((p, idx) =>
                  !readOnly && editingDsaIdx === idx ? (
                    <div key={`${p.id}-${idx}`} className="bg-[#0b0d14] border border-indigo-500/50 rounded-lg p-2 space-y-1.5">
                      <div className="grid grid-cols-3 gap-1">
                        <input
                          type="text"
                          value={dsaDraft.id}
                          onChange={(e) => setDsaDraft({ ...dsaDraft, id: e.target.value })}
                          className="bg-[#131722] border border-slate-700 rounded px-2 py-1 text-xs text-white"
                        />
                        <input
                          type="text"
                          value={dsaDraft.name}
                          onChange={(e) => setDsaDraft({ ...dsaDraft, name: e.target.value })}
                          className="bg-[#131722] border border-slate-700 rounded px-2 py-1 text-xs text-white"
                        />
                        <input
                          type="text"
                          value={dsaDraft.topic}
                          onChange={(e) => setDsaDraft({ ...dsaDraft, topic: e.target.value })}
                          className="bg-[#131722] border border-slate-700 rounded px-2 py-1 text-xs text-white"
                        />
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button type="button" onClick={() => setEditingDsaIdx(null)} className="text-[11px] text-slate-400 px-2 py-0.5 cursor-pointer">
                          Cancel
                        </button>
                        <button type="button" onClick={() => saveEditDsa(idx)} className="text-[11px] bg-indigo-600 text-white px-2 py-0.5 rounded cursor-pointer">
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div key={`${p.id}-${idx}`} className="flex items-center justify-between gap-2 bg-[#0b0d14] border border-slate-800 rounded-lg px-3 py-1.5 text-xs">
                      <div className="min-w-0 truncate">
                        <span className="font-mono text-purple-300 font-semibold">{p.id}</span>
                        {p.name && <span className="text-slate-300 ml-1.5">{p.name}</span>}
                        <span className="text-slate-500 ml-1.5">· {p.topic}</span>
                      </div>
                      {!readOnly && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button type="button" onClick={() => startEditDsa(idx, p)} className="text-slate-400 hover:text-indigo-300 p-0.5 cursor-pointer" title="Edit problem">
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => deleteDsa(idx)} className="text-slate-500 hover:text-rose-400 p-0.5 cursor-pointer" title="Delete problem">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  )
                )}
              </div>
            )}
            {!readOnly && (
              <form onSubmit={handleAddDsaProblem} className="grid grid-cols-3 gap-1.5">
                <input
                  type="text"
                  value={newDsaId}
                  onChange={(e) => setNewDsaId(e.target.value)}
                  placeholder="LC 178"
                  className="bg-[#0b0d14] border border-slate-800 rounded-lg px-2 py-1.5 text-xs text-slate-200"
                />
                <input
                  type="text"
                  value={newDsaName}
                  onChange={(e) => setNewDsaName(e.target.value)}
                  placeholder="Title"
                  className="bg-[#0b0d14] border border-slate-800 rounded-lg px-2 py-1.5 text-xs text-slate-200"
                />
                <input
                  type="text"
                  value={newDsaTopic}
                  onChange={(e) => setNewDsaTopic(e.target.value)}
                  placeholder="Topic"
                  className="bg-[#0b0d14] border border-slate-800 rounded-lg px-2 py-1.5 text-xs text-slate-200"
                />
                <button
                  type="submit"
                  className="col-span-3 bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-purple-200 text-xs font-medium py-1.5 rounded-lg transition cursor-pointer"
                >
                  + Log Solved Problem
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricCard({ icon, title, value, target, cumulative, accent, readOnly = false, onDelta, onSet }) {
  const pct = Math.min(100, Math.round((value / Math.max(1, target)) * 100));
  const barColors = {
    indigo: 'bg-indigo-500',
    cyan: 'bg-cyan-500',
    purple: 'bg-purple-500',
    amber: 'bg-amber-500'
  };

  return (
    <div className="bg-[#131722] border border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
          {icon}
          <span>{title}</span>
        </div>
        {cumulative !== undefined && (
          <span className="text-[11px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full">
            Total: {cumulative}
          </span>
        )}
      </div>

      <div className="flex items-end justify-between">
        <div className="flex items-baseline gap-1.5">
          {readOnly ? (
            <span className="px-1 text-3xl font-bold text-white">{value}</span>
          ) : (
            <input
              type="number"
              min="0"
              value={value}
              onChange={(e) => onSet && onSet(Number(e.target.value || 0))}
              className="w-16 bg-transparent hover:bg-[#0b0d14] focus:bg-[#0b0d14] border border-transparent focus:border-indigo-500 rounded-lg px-1 text-3xl font-bold text-white focus:outline-none"
            />
          )}
          <span className="text-xs text-slate-500">/ {target} goal</span>
        </div>
        {!readOnly && (
          <div className="flex items-center gap-1">
            <button
              onClick={() => onDelta(-1)}
              className="w-7 h-7 rounded-lg bg-[#0b0d14] border border-slate-700 hover:border-slate-500 flex items-center justify-center text-slate-300 cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onDelta(1)}
              className="w-7 h-7 rounded-lg bg-indigo-600/25 border border-indigo-500/40 hover:bg-indigo-600/40 flex items-center justify-center text-indigo-200 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
        <div className={`h-full ${barColors[accent]} rounded-full transition-all`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
