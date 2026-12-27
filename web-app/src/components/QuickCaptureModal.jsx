import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles, Mic, MicOff, X, ArrowRight, Check, RotateCcw, Loader2, Zap
} from 'lucide-react';
import { classifyTodoWithMcq, getSavedGeminiApiKey } from '../services/geminiService.js';

export default function QuickCaptureModal({ data, onAddTodo, onClose }) {
  const [step, setStep] = useState('input'); // 'input' | 'mcq'
  const [rawText, setRawText] = useState('');
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [classification, setClassification] = useState(null);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('errands_admin');
  const [selectedList, setSelectedList] = useState('today');
  const [selectedPriority, setSelectedPriority] = useState('medium');

  const recognitionRef = useRef(null);
  const inputRef = useRef(null);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  useEffect(() => {
    inputRef.current?.focus();
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const toggleVoice = () => {
    if (!speechSupported) {
      setError('Voice recognition is not supported in this browser. Type your thought instead.');
      return;
    }
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    setError('');
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SR();
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.continuous = false;

    rec.onstart = () => setListening(true);
    rec.onresult = (event) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      setRawText(transcript.trim());
    };
    rec.onerror = (event) => {
      setListening(false);
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setError(`Voice error: ${event.error}`);
      }
    };
    rec.onend = () => setListening(false);

    recognitionRef.current = rec;
    rec.start();
  };

  const handleAnalyze = async (e) => {
    if (e) e.preventDefault();
    if (!rawText.trim()) return;
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
    }

    setBusy(true);
    setError('');
    try {
      const apiKey = getSavedGeminiApiKey(data?.syncConfig?.geminiApiKey);
      const res = await classifyTodoWithMcq(rawText, apiKey);
      setClassification(res);
      setTitle(res.cleanTitle);
      setNotes(res.suggestedNotes || '');
      setSelectedCategory(res.suggestedCategory);
      setSelectedList(res.suggestedList);
      setSelectedPriority(res.suggestedPriority);
      setStep('mcq');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = (keepOpen = false) => {
    if (!title.trim()) return;
    onAddTodo({
      id: `todo-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: title.trim(),
      list: selectedList,
      category: selectedCategory,
      priority: selectedPriority,
      completed: false,
      notes: notes.trim(),
      capturedVia: 'quick_capture',
      createdAt: new Date().toISOString()
    });

    if (keepOpen) {
      setRawText('');
      setClassification(null);
      setStep('input');
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      onClose();
    }
  };

  const categoryMcq = classification?.mcqQuestions?.find((q) => q.field === 'category');
  const listMcq = classification?.mcqQuestions?.find((q) => q.field === 'list');

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start sm:items-center justify-center p-4 pt-12 sm:pt-4">
      <div className="bg-[#131722] border border-indigo-500/35 rounded-2xl max-w-xl w-full shadow-2xl shadow-indigo-950/50 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-gradient-to-r from-indigo-500/10 via-transparent to-purple-500/10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-600/25 border border-indigo-500/40 flex items-center justify-center">
              <Zap className="w-4 h-4 text-indigo-300" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Brain Dump — Zero-Friction Capture</h2>
              <p className="text-[11px] text-slate-400">
                Talk or type what&apos;s on your head · 1-click MCQ sorts it cleanly
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5">
          {step === 'input' ? (
            <form onSubmit={handleAnalyze} className="space-y-4">
              <div className="relative">
                <textarea
                  ref={inputRef}
                  rows={3}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleAnalyze();
                    }
                    if (e.key === 'Escape') onClose();
                  }}
                  placeholder="Say or type anything on top of your head... e.g. 'Practice SQL window functions LAG/LEAD tonight' or 'Book dentist appointment next week'"
                  className="w-full bg-[#0b0d14] border border-slate-700 focus:border-indigo-500 rounded-xl p-3.5 pr-14 text-sm text-white placeholder-slate-500 focus:outline-none resize-none"
                />
                <button
                  type="button"
                  onClick={toggleVoice}
                  title={listening ? 'Stop listening' : 'Speak your thought'}
                  className={`absolute right-3 bottom-3 w-10 h-10 rounded-xl flex items-center justify-center border transition cursor-pointer ${
                    listening
                      ? 'bg-rose-500/25 border-rose-500 text-rose-300 animate-pulse'
                      : 'bg-indigo-600/20 hover:bg-indigo-600/35 border-indigo-500/40 text-indigo-300'
                  }`}
                >
                  {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
              </div>

              {listening && (
                <div className="text-xs text-rose-300 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-rose-400 animate-ping" />
                  Listening... speak naturally and hit Enter when ready.
                </div>
              )}

              {error && (
                <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-slate-500">
                  Tip: Press <kbd className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">⌘K</kbd> anytime to open
                </span>
                <button
                  type="submit"
                  disabled={busy || !rawText.trim()}
                  className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-xl transition cursor-pointer"
                >
                  {busy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Identifying Category...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Classify & Pick Category
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-5">
              {/* Editable cleaned task */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                    Task Summary {classification?.usedAi ? '· Gemini' : '· Smart Rules'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setStep('input')}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Edit raw thought
                  </button>
                </div>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full bg-[#0b0d14] border border-slate-700 focus:border-indigo-500 rounded-xl px-3.5 py-2 text-sm font-medium text-white focus:outline-none"
                />
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional note or next micro-step..."
                  className="w-full bg-[#0b0d14] border border-slate-800 rounded-xl px-3.5 py-1.5 text-xs text-slate-300 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* MCQ 1: Category */}
              {categoryMcq && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-white">{categoryMcq.question}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {categoryMcq.options.map((opt) => {
                      const active = selectedCategory === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setSelectedCategory(opt.value)}
                          className={`text-left p-2.5 rounded-xl border transition cursor-pointer ${
                            active
                              ? 'bg-indigo-600/20 border-indigo-400 text-white shadow-sm'
                              : 'bg-[#0b0d14] border-slate-800 hover:border-slate-600 text-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium">{opt.label}</span>
                            {opt.recommended && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-medium">
                                Suggested
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-400 mt-0.5 line-clamp-1">{opt.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* MCQ 2: List + Priority */}
              {listMcq && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-white">{listMcq.question}</p>
                    <div className="flex items-center gap-1">
                      {['high', 'medium', 'low'].map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setSelectedPriority(p)}
                          className={`px-2 py-0.5 rounded-md text-[10px] capitalize border cursor-pointer transition ${
                            selectedPriority === p
                              ? p === 'high'
                                ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                                : p === 'medium'
                                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                                : 'bg-slate-600/35 border-slate-400 text-slate-100'
                              : 'bg-[#0b0d14] border-slate-800 text-slate-400'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {listMcq.options.map((opt) => {
                      const active = selectedList === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setSelectedList(opt.value)}
                          className={`text-left p-2.5 rounded-xl border transition cursor-pointer ${
                            active
                              ? 'bg-indigo-600/20 border-indigo-400 text-white'
                              : 'bg-[#0b0d14] border-slate-800 hover:border-slate-600 text-slate-300'
                          }`}
                        >
                          <div className="text-xs font-medium">{opt.label}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => handleConfirm(true)}
                  className="inline-flex items-center gap-1.5 bg-[#0b0d14] hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium px-3.5 py-2 rounded-xl cursor-pointer transition"
                >
                  Save & Dump Another
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirm(false)}
                  className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium px-4 py-2 rounded-xl cursor-pointer transition"
                >
                  <Check className="w-4 h-4" />
                  Add to To-Do List
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
