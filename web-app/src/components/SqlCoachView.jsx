import React, { useState, useRef, useMemo } from 'react';
import {
  Database, Sparkles, CheckCircle2, Circle, Video, Upload, StopCircle,
  Loader2, Award, AlertTriangle, MessageSquare, Send, Mic, BookOpen,
  ExternalLink, ChevronDown, ChevronUp, FileText, Trash2
} from 'lucide-react';
import {
  getSavedGeminiApiKey,
  parseSqlStudyPlan,
  evaluateSqlVideoExplanation,
  gradeFollowUpAnswer
} from '../services/geminiService.js';

const SAMPLE_SQL_PLAN = `Day 1: Window Functions Fundamentals (Mode SQL Window Functions Course)
- ROW_NUMBER, RANK, DENSE_RANK and partition ordering
- LC 178 Rank Scores (Medium)
- LC 185 Department Top Three Salaries (Hard)
- LC 1303 Find the Team Size (Easy)

Day 2: Running Totals, Moving Averages & LAG/LEAD (StrataScratch Window Module)
- Frame clauses: ROWS BETWEEN vs RANGE BETWEEN, LAG/LEAD comparisons
- LC 180 Consecutive Numbers (Medium)
- LC 1321 Restaurant Growth (Medium)
- DataLemur: User's Third Transaction (Medium)

Day 3: Complex Joins, Anti-Joins & NULL Traps (PGExercises Joins & Subqueries)
- LEFT JOIN filter placement (ON vs WHERE), NOT EXISTS vs NOT IN with NULLs
- LC 197 Rising Temperature (Easy)
- LC 1158 Market Analysis I (Medium)
- LC 262 Trips and Users (Hard)

Day 4: CTEs, Aggregations & Cohort Retention (Mode Analytics Advanced SQL)
- Multi-step CTEs, conditional aggregation with CASE WHEN, retention cohorts
- LC 550 Game Play Analysis IV (Medium)
- LC 1193 Monthly Transactions I (Medium)
- DataLemur: Active User Retention (Hard)`;

export default function SqlCoachView({
  data,
  selectedDate,
  onUpdateSqlPlan,
  onMarkSqlProblemSolved,
  readOnly = false
}) {
  const plan = data.sqlStudyPlan || { title: '', rawPlan: '', modules: [], reviews: [] };
  const modules = plan.modules || [];
  const reviews = plan.reviews || [];

  const [showPlanInput, setShowPlanInput] = useState(modules.length === 0);
  const [rawPlanText, setRawPlanText] = useState(plan.rawPlan || '');
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState('');

  // Active module defaults to first module with any uncompleted problem
  const recommendedIdx = useMemo(() => {
    const idx = modules.findIndex((m) => (m.problems || []).some((p) => !p.completed));
    return idx === -1 ? 0 : idx;
  }, [modules]);

  const [selectedModuleIdx, setSelectedModuleIdx] = useState(null);
  const activeIdx = selectedModuleIdx !== null && modules[selectedModuleIdx] ? selectedModuleIdx : recommendedIdx;
  const activeModule = modules[activeIdx] || null;

  // Video Explanation & Interview Evaluator state
  const [evalTargetProblem, setEvalTargetProblem] = useState('');
  const [evalSqlQuery, setEvalSqlQuery] = useState('');
  const [mediaFile, setMediaFile] = useState(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState('');
  const [recording, setRecording] = useState(false);
  const [recordMode, setRecordMode] = useState('video'); // 'video' | 'audio'
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [evaluating, setEvaluating] = useState(false);
  const [evalStatus, setEvalStatus] = useState('');
  const [evalError, setEvalError] = useState('');
  const [activeReviewId, setActiveReviewId] = useState(reviews[0]?.id || null);

  // Follow-up quiz state
  const [answerDrafts, setAnswerDrafts] = useState({});
  const [gradingQ, setGradingQ] = useState({});

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const liveVideoRef = useRef(null);
  const timerRef = useRef(null);
  const chunksRef = useRef([]);

  const apiKey = getSavedGeminiApiKey(data?.syncConfig?.geminiApiKey);

  const totalProblems = modules.reduce((sum, m) => sum + (m.problems?.length || 0), 0);
  const completedProblems = modules.reduce(
    (sum, m) => sum + (m.problems || []).filter((p) => p.completed).length,
    0
  );

  const handleParsePlan = async (e) => {
    e.preventDefault();
    if (readOnly || !rawPlanText.trim()) return;
    setParsing(true);
    setParseError('');
    try {
      const parsed = await parseSqlStudyPlan(rawPlanText, apiKey);
      onUpdateSqlPlan({
        ...parsed,
        reviews: plan.reviews || []
      });
      setSelectedModuleIdx(null);
      setShowPlanInput(false);
    } catch (err) {
      setParseError(err.message);
    } finally {
      setParsing(false);
    }
  };

  const handlePlanFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setRawPlanText(String(reader.result || ''));
    reader.readAsText(file);
  };

  const toggleProblem = (modId, probId) => {
    if (readOnly) return;
    let toggledProblem = null;
    let newlyCompleted = false;

    const nextModules = modules.map((mod) => {
      if (mod.id !== modId) return mod;
      return {
        ...mod,
        problems: (mod.problems || []).map((p) => {
          if (p.id !== probId) return p;
          newlyCompleted = !p.completed;
          toggledProblem = { ...p, completed: newlyCompleted, completedDate: newlyCompleted ? selectedDate : null };
          return toggledProblem;
        })
      };
    });

    onUpdateSqlPlan({ ...plan, modules: nextModules, updatedAt: new Date().toISOString() });
    if (toggledProblem && onMarkSqlProblemSolved) {
      onMarkSqlProblemSolved(toggledProblem, newlyCompleted);
    }
  };

  const startRecording = async (mode = 'video') => {
    setEvalError('');
    setRecordMode(mode);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: mode === 'video' ? { width: 640, height: 360 } : false
      });
      streamRef.current = stream;
      if (mode === 'video' && liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
      }

      const mimeType =
        mode === 'video'
          ? MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
            ? 'video/webm;codecs=vp8,opus'
            : 'video/webm'
          : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const type = mode === 'video' ? 'video/webm' : 'audio/webm';
        const blob = new Blob(chunksRef.current, { type });
        const file = new File([blob], `sql-explanation-${Date.now()}.webm`, { type });
        setMediaFile(file);
        if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
        setMediaPreviewUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
        if (liveVideoRef.current) liveVideoRef.current.srcObject = null;
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch (err) {
      setEvalError(`Could not access ${mode === 'video' ? 'camera/mic' : 'microphone'}: ${err.message}`);
    }
  };

  const stopRecording = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    try {
      mediaRecorderRef.current?.stop();
    } catch {
      // ignore
    }
    setRecording(false);
  };

  const handleVideoFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEvalError('');
    setMediaFile(file);
    if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
    setMediaPreviewUrl(URL.createObjectURL(file));
  };

  const handleEvaluateVideo = async () => {
    if (readOnly || !mediaFile) return;
    setEvaluating(true);
    setEvalError('');
    setEvalStatus('Preparing explanation for AI interviewer...');
    try {
      const targetTitle =
        evalTargetProblem.trim() ||
        activeModule?.problems?.[0]?.title ||
        activeModule?.courseTitle ||
        'SQL Solution Explanation';

      const review = await evaluateSqlVideoExplanation({
        file: mediaFile,
        problemTitle: targetTitle,
        courseTopic: activeModule?.courseTitle || '',
        sqlQuery: evalSqlQuery.trim(),
        apiKey,
        onProgress: (msg) => setEvalStatus(msg)
      });

      const nextReviews = [review, ...reviews];
      onUpdateSqlPlan({
        ...plan,
        reviews: nextReviews,
        updatedAt: new Date().toISOString()
      });
      setActiveReviewId(review.id);
      setEvalStatus('');
    } catch (err) {
      setEvalError(err.message);
      setEvalStatus('');
    } finally {
      setEvaluating(false);
    }
  };

  const handleGradeFollowUp = async (reviewId, qObj) => {
    const answerText = (answerDrafts[qObj.id] || '').trim();
    if (!answerText || readOnly) return;
    setGradingQ((prev) => ({ ...prev, [qObj.id]: true }));
    try {
      const review = reviews.find((r) => r.id === reviewId);
      const evaluation = await gradeFollowUpAnswer({
        question: qObj.question,
        expectedKeyPoints: qObj.expectedKeyPoints,
        userAnswer: answerText,
        problemTitle: review?.problemTitle || 'SQL Problem',
        apiKey
      });

      const nextReviews = reviews.map((r) => {
        if (r.id !== reviewId) return r;
        return {
          ...r,
          followUpQuestions: (r.followUpQuestions || []).map((q) =>
            q.id === qObj.id ? { ...q, userAnswer: answerText, evaluation } : q
          )
        };
      });
      onUpdateSqlPlan({ ...plan, reviews: nextReviews, updatedAt: new Date().toISOString() });
    } catch (err) {
      setEvalError(err.message);
    } finally {
      setGradingQ((prev) => ({ ...prev, [qObj.id]: false }));
    }
  };

  const deleteReview = (reviewId) => {
    if (readOnly) return;
    const nextReviews = reviews.filter((r) => r.id !== reviewId);
    onUpdateSqlPlan({ ...plan, reviews: nextReviews, updatedAt: new Date().toISOString() });
    if (activeReviewId === reviewId) {
      setActiveReviewId(nextReviews[0]?.id || null);
    }
  };

  const activeReview = reviews.find((r) => r.id === activeReviewId) || reviews[0] || null;

  const diffBadge = (d = '') => {
    const l = d.toLowerCase();
    if (l === 'easy') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    if (l === 'hard') return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  };

  return (
    <div className="space-y-6">
      {/* Top Banner + Plan Progress */}
      <div className="bg-gradient-to-br from-cyan-500/15 via-[#131722] to-indigo-500/10 border border-cyan-500/25 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-cyan-300 text-xs font-semibold uppercase tracking-wider">
            <Database className="w-4 h-4" />
            SQL Interview Coach & Video Evaluator
          </div>
          <h2 className="text-lg font-bold text-white">
            {plan.title || 'Feed Your SQL Study Plan'}
          </h2>
          <p className="text-xs text-slate-400">
            {totalProblems > 0
              ? `${completedProblems} of ${totalProblems} SQL problems completed (${Math.round((completedProblems / totalProblems) * 100)}%) · ${reviews.length} video interview review${reviews.length === 1 ? '' : 's'}`
              : 'Paste any SQL course syllabus or study plan to get daily course + exact problem recommendations.'}
          </p>
        </div>
        {!readOnly && (
          <button
            type="button"
            onClick={() => setShowPlanInput((s) => !s)}
            className="inline-flex items-center gap-1.5 bg-[#0b0d14] hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 px-3.5 py-2 rounded-xl cursor-pointer transition"
          >
            <FileText className="w-3.5 h-3.5 text-cyan-400" />
            {showPlanInput ? 'Hide Plan Editor' : modules.length > 0 ? 'Update / Feed New Study Plan' : 'Feed Study Plan'}
            {showPlanInput ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {/* Collapsible SQL Study Plan Importer */}
      {!readOnly && showPlanInput && (
        <form onSubmit={handleParsePlan} className="bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">Paste or Upload Your SQL Study Plan</h3>
              <p className="text-xs text-slate-400">
                Paste a course outline, Notion notes, or Markdown syllabus. {apiKey ? 'Gemini will structure it & add exact interview problems.' : 'Add a Gemini API key in Settings for AI problem suggestions (or parse locally right now).'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRawPlanText(SAMPLE_SQL_PLAN)}
                className="text-xs bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-200 px-3 py-1.5 rounded-lg cursor-pointer"
              >
                Load Sample 4-Day Plan
              </button>
              <label className="inline-flex items-center gap-1.5 text-xs bg-[#0b0d14] hover:bg-slate-800 border border-slate-700 text-slate-200 px-3 py-1.5 rounded-lg cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> Upload .md/.txt
                <input type="file" accept=".md,.txt,.csv" onChange={handlePlanFileUpload} className="hidden" />
              </label>
            </div>
          </div>

          <textarea
            rows={7}
            value={rawPlanText}
            onChange={(e) => setRawPlanText(e.target.value)}
            placeholder="e.g.&#10;Day 1: Window Functions (Mode SQL Tutorial)&#10;- LC 178 Rank Scores&#10;- LC 185 Department Top Three Salaries&#10;Day 2: CTEs & Cohorts..."
            className="w-full bg-[#0b0d14] border border-slate-700 focus:border-cyan-500 rounded-xl p-3.5 text-xs font-mono text-slate-200 placeholder-slate-500 focus:outline-none"
          />

          {parseError && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
              {parseError}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={parsing || !rawPlanText.trim()}
              className="inline-flex items-center gap-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-xl cursor-pointer transition"
            >
              {parsing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {parsing ? 'Building Daily SQL Plan...' : 'Build Study Roadmap'}
            </button>
          </div>
        </form>
      )}

      {/* Main Grid: Today's Suggested Course & Problems + Roadmap Sidebar */}
      {modules.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Today's Suggested Course & Exact Problems (2 cols) */}
          <div className="lg:col-span-2 bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-4">
            {activeModule && (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300 bg-cyan-500/15 px-2.5 py-0.5 rounded-full mb-2">
                      <BookOpen className="w-3 h-3" />
                      {activeIdx === recommendedIdx ? "Today's Suggested Course" : `Day ${activeModule.dayNumber} Module`}
                    </div>
                    <h3 className="text-base font-bold text-white">{activeModule.courseTitle}</h3>
                    {activeModule.concepts?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {activeModule.concepts.map((c, i) => (
                          <span key={i} className="text-[11px] bg-[#0b0d14] border border-slate-800 text-slate-300 px-2 py-0.5 rounded-md">
                            {c}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <span className="text-xs font-mono text-slate-400 bg-[#0b0d14] border border-slate-800 px-2.5 py-1 rounded-lg">
                    ~{activeModule.estimatedMinutes || 60} min
                  </span>
                </div>

                {/* Exact Problems to Solve Today */}
                <div className="space-y-2 pt-1">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Exact Problems to Solve ({(activeModule.problems || []).filter((p) => p.completed).length}/{(activeModule.problems || []).length})
                  </h4>
                  {(activeModule.problems || []).map((prob) => (
                    <div
                      key={prob.id}
                      className={`bg-[#0b0d14] border rounded-xl p-3.5 flex flex-wrap sm:flex-nowrap items-start justify-between gap-3 transition ${
                        prob.completed ? 'border-emerald-500/35 bg-emerald-500/5' : 'border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() => toggleProblem(activeModule.id, prob.id)}
                          className={`mt-0.5 shrink-0 ${readOnly ? 'cursor-default' : 'cursor-pointer'}`}
                        >
                          {prob.completed ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                          ) : (
                            <Circle className="w-5 h-5 text-slate-600 hover:text-cyan-400" />
                          )}
                        </button>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-cyan-300">{prob.code}</span>
                            <span className={`text-sm font-medium ${prob.completed ? 'line-through text-slate-400' : 'text-white'}`}>
                              {prob.title}
                            </span>
                            <span className={`text-[10px] px-2 py-0.5 rounded-full border ${diffBadge(prob.difficulty)}`}>
                              {prob.difficulty}
                            </span>
                            {prob.platform && (
                              <span className="text-[10px] text-slate-400 bg-slate-800/80 px-2 py-0.5 rounded-full">
                                {prob.platform}
                              </span>
                            )}
                          </div>
                          {prob.hint && (
                            <p className="text-[11px] text-slate-400 mt-1">
                              Interview angle: {prob.hint}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {prob.url && (
                          <a
                            href={prob.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-white bg-slate-800 px-2.5 py-1 rounded-lg"
                          >
                            Open <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => setEvalTargetProblem(`${prob.code}: ${prob.title}`)}
                            className="inline-flex items-center gap-1 text-[11px] bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-500/40 text-indigo-200 px-2.5 py-1 rounded-lg cursor-pointer transition"
                            title="Practice explaining this solution on video"
                          >
                            <Video className="w-3 h-3" />
                            Explain Video
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Study Roadmap Sidebar */}
          <div className="bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Full Study Plan ({modules.length} Modules)</h3>
            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
              {modules.map((mod, idx) => {
                const doneCount = (mod.problems || []).filter((p) => p.completed).length;
                const total = (mod.problems || []).length;
                const allDone = total > 0 && doneCount === total;
                const isSelected = idx === activeIdx;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => setSelectedModuleIdx(idx)}
                    className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                      isSelected
                        ? 'bg-cyan-500/15 border-cyan-500/45 text-white'
                        : 'bg-[#0b0d14] border-slate-800 hover:border-slate-700 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-[11px] text-cyan-300">
                        Day {mod.dayNumber} {idx === recommendedIdx ? '· Next Up' : ''}
                      </span>
                      <span className={`text-[11px] font-mono ${allDone ? 'text-emerald-400' : 'text-slate-400'}`}>
                        {doneCount}/{total}
                      </span>
                    </div>
                    <div className="text-xs font-medium mt-1 line-clamp-2">{mod.courseTitle}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Optional Video Explanation Recorder / Uploader & Interview Tester */}
      {!readOnly && (
        <div className="bg-[#131722] border border-indigo-500/30 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Video className="w-4 h-4 text-indigo-400" />
                Optional: Explain Your Solution on Video & Get Interview-Tested
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Record a 1–3 min walkthrough (webcam/mic) or upload a video explaining your SQL query. Gemini grades it like a Senior Data Engineer and grills you with follow-up interview questions.
              </p>
            </div>
            {!apiKey && (
              <span className="text-[11px] bg-amber-500/15 border border-amber-500/35 text-amber-200 px-2.5 py-1 rounded-lg">
                Add Gemini API Key in Settings to enable video grading
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Problem / Topic You Are Explaining</label>
                <input
                  type="text"
                  value={evalTargetProblem}
                  onChange={(e) => setEvalTargetProblem(e.target.value)}
                  placeholder={activeModule?.problems?.[0]?.title || 'e.g., LC 185: Department Top Three Salaries'}
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Optional: Paste Your SQL Query (helps check exact syntax & edge cases)</label>
                <textarea
                  rows={4}
                  value={evalSqlQuery}
                  onChange={(e) => setEvalSqlQuery(e.target.value)}
                  placeholder="WITH ranked AS (&#10;  SELECT ..., DENSE_RANK() OVER (PARTITION BY dept_id ORDER BY salary DESC) AS rnk&#10;  FROM employee&#10;)&#10;SELECT ... FROM ranked WHERE rnk <= 3;"
                  className="w-full bg-[#0b0d14] border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-slate-200 placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="bg-[#0b0d14] border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3">
              {/* Recorder / Upload Controls */}
              <div className="flex flex-wrap items-center gap-2">
                {!recording ? (
                  <>
                    <button
                      type="button"
                      onClick={() => startRecording('video')}
                      className="inline-flex items-center gap-1.5 bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-500/40 text-indigo-200 text-xs font-medium px-3 py-2 rounded-xl cursor-pointer transition"
                    >
                      <Video className="w-3.5 h-3.5" /> Record Video
                    </button>
                    <button
                      type="button"
                      onClick={() => startRecording('audio')}
                      className="inline-flex items-center gap-1.5 bg-purple-600/20 hover:bg-purple-600/35 border border-purple-500/40 text-purple-200 text-xs font-medium px-3 py-2 rounded-xl cursor-pointer transition"
                    >
                      <Mic className="w-3.5 h-3.5" /> Record Audio Only
                    </button>
                    <label className="inline-flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-medium px-3 py-2 rounded-xl cursor-pointer transition">
                      <Upload className="w-3.5 h-3.5" /> Upload Video/Audio
                      <input
                        type="file"
                        accept="video/*,audio/*"
                        onChange={handleVideoFileSelect}
                        className="hidden"
                      />
                    </label>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="inline-flex items-center gap-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold px-4 py-2 rounded-xl cursor-pointer animate-pulse"
                  >
                    <StopCircle className="w-4 h-4" />
                    Stop Recording ({Math.floor(recordSeconds / 60)}:{String(recordSeconds % 60).padStart(2, '0')})
                  </button>
                )}
              </div>

              {/* Live camera feed or recorded/uploaded preview */}
              {recording && recordMode === 'video' && (
                <video
                  ref={liveVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-36 object-cover rounded-lg bg-black border border-rose-500/40"
                />
              )}

              {!recording && mediaFile && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span className="truncate">{mediaFile.name}</span>
                    <span className="font-mono text-slate-500">{(mediaFile.size / (1024 * 1024)).toFixed(2)} MB</span>
                  </div>
                  {mediaFile.type.startsWith('audio') ? (
                    <audio controls src={mediaPreviewUrl} className="w-full h-9" />
                  ) : (
                    <video controls src={mediaPreviewUrl} className="w-full max-h-40 rounded-lg bg-black" />
                  )}
                </div>
              )}

              {!recording && !mediaFile && (
                <p className="text-xs text-slate-500 text-center py-6">
                  Tip: Explain the table grain, why you chose your JOIN/Window Function, NULL/tie edge cases, and indexing/performance.
                </p>
              )}

              <button
                type="button"
                disabled={evaluating || !mediaFile || recording}
                onClick={handleEvaluateVideo}
                className="w-full inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold py-2.5 rounded-xl cursor-pointer transition"
              >
                {evaluating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {evalStatus || 'Evaluating Explanation...'}
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Evaluate Explanation & Generate Interview Test
                  </>
                )}
              </button>
            </div>
          </div>

          {evalError && (
            <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3.5 py-2.5">
              {evalError}
            </div>
          )}
        </div>
      )}

      {/* Interview Evaluation Results & Interactive Follow-Up Q&A */}
      {reviews.length > 0 && activeReview && (
        <div className="bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-indigo-500/20 border border-indigo-500/40 flex flex-col items-center justify-center">
                <span className="text-base font-bold text-white leading-none">{activeReview.overallScore}</span>
                <span className="text-[9px] text-indigo-300">/10</span>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-white">{activeReview.problemTitle}</h3>
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
                    {activeReview.hireSignal}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">{activeReview.transcriptSummary}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {reviews.length > 1 && (
                <select
                  value={activeReview.id}
                  onChange={(e) => setActiveReviewId(e.target.value)}
                  className="bg-[#0b0d14] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
                >
                  {reviews.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.problemTitle} ({r.overallScore}/10)
                    </option>
                  ))}
                </select>
              )}
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => deleteReview(activeReview.id)}
                  className="text-slate-500 hover:text-rose-400 p-1.5 cursor-pointer"
                  title="Delete evaluation"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* 4 Interview Rubric Scores */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { key: 'clarity', label: 'Clarity & Structure', color: '#6366f1' },
              { key: 'correctness', label: 'SQL Correctness', color: '#10b981' },
              { key: 'edgeCases', label: 'Edge Cases & NULLs', color: '#f59e0b' },
              { key: 'optimization', label: 'Scale & Indexing', color: '#06b6d4' }
            ].map((dim) => {
              const score = activeReview.scores?.[dim.key] ?? 0;
              return (
                <div key={dim.key} className="bg-[#0b0d14] border border-slate-800 rounded-xl p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">{dim.label}</span>
                    <span className="font-mono font-bold text-white">{score}/10</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${score * 10}%`, backgroundColor: dim.color }} />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Strengths, Gaps, Model Pitch */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[#0b0d14] border border-emerald-500/20 rounded-xl p-4 space-y-2">
              <h4 className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5" /> What Worked Well
              </h4>
              <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
                {(activeReview.strengths || []).map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </div>
            <div className="bg-[#0b0d14] border border-rose-500/20 rounded-xl p-4 space-y-2">
              <h4 className="text-xs font-semibold text-rose-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" /> Interview Gaps / To Tighten
              </h4>
              <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
                {(activeReview.gaps || []).map((g, i) => <li key={i}>{g}</li>)}
              </ul>
            </div>
          </div>

          {activeReview.betterPhrasing && (
            <div className="bg-indigo-500/10 border border-indigo-500/25 rounded-xl p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300 mb-1">
                Senior Engineer Model Pitch
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{activeReview.betterPhrasing}</p>
            </div>
          )}

          {/* Interactive Follow-Up Interview Questions */}
          {(activeReview.followUpQuestions || []).length > 0 && (
            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-cyan-400" />
                Live Interview Follow-Up Stress Test
              </h4>
              {activeReview.followUpQuestions.map((q, idx) => (
                <div key={q.id} className="bg-[#0b0d14] border border-slate-800 rounded-xl p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">
                      Q{idx + 1}. {q.question}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300">
                      {q.focusArea}
                    </span>
                  </div>

                  {q.evaluation ? (
                    <div className="space-y-2 pt-1">
                      <div className="text-xs text-slate-400 italic">Your answer: &ldquo;{q.userAnswer}&rdquo;</div>
                      <div className="bg-slate-900/90 border border-slate-700 rounded-lg p-3 space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-indigo-300">{q.evaluation.verdict}</span>
                          <span className="font-mono text-white font-bold">{q.evaluation.score}/10</span>
                        </div>
                        <p className="text-xs text-slate-300">{q.evaluation.feedback}</p>
                        {q.evaluation.idealAnswer && (
                          <p className="text-[11px] text-emerald-300/90 pt-1">
                            <strong>Ideal answer:</strong> {q.evaluation.idealAnswer}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : !readOnly ? (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={answerDrafts[q.id] || ''}
                        onChange={(e) => setAnswerDrafts({ ...answerDrafts, [q.id]: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleGradeFollowUp(activeReview.id, q);
                        }}
                        placeholder="Type your interview answer to get graded..."
                        className="flex-1 bg-[#131722] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                      />
                      <button
                        type="button"
                        disabled={gradingQ[q.id] || !(answerDrafts[q.id] || '').trim()}
                        onClick={() => handleGradeFollowUp(activeReview.id, q)}
                        className="inline-flex items-center justify-center gap-1.5 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-medium px-3.5 py-1.5 rounded-lg cursor-pointer"
                      >
                        {gradingQ[q.id] ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                        Grade Answer
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">Not answered yet.</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
