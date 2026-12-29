import React, { useState } from 'react';
import {
  CheckCircle2, Circle, Plus, Trash2, Lightbulb, Clock, ListTodo, ArrowUpRight,
  Pencil, Check, X, ChevronDown, ChevronRight
} from 'lucide-react';
import { TODO_CATEGORY_META, getTodoCategoryMeta, normalizeTodoCategory } from '../data/defaultSeed.js';

const LIST_TABS = [
  { id: 'today', label: 'Today / Active', icon: ListTodo, desc: 'Focus tasks to execute now' },
  { id: 'eventually', label: 'Eventually', icon: Clock, desc: 'Tasks you want to get to soon' },
  { id: 'ideas', label: 'Ideas Backlog', icon: Lightbulb, desc: 'Projects, habits & ideas to explore' }
];

export default function TodosView({ data, onUpdateTodos, readOnly = false }) {
  const [expandedLists, setExpandedLists] = useState({
    today: true,
    eventually: false,
    ideas: false
  });
  const [targetList, setTargetList] = useState('today');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('learning_tech');
  const [priority, setPriority] = useState('medium');
  const [notes, setNotes] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({
    title: '',
    notes: '',
    category: 'errands_admin',
    priority: 'medium',
    list: 'today'
  });

  const todos = data.todos || [];

  const toggleSection = (listId) => {
    setExpandedLists((prev) => {
      const nextOpen = !prev[listId];
      if (nextOpen) setTargetList(listId);
      return { ...prev, [listId]: nextOpen };
    });
  };

  const handleAdd = (e) => {
    e.preventDefault();
    if (readOnly || !title.trim()) return;
    const item = {
      id: `todo-${Date.now()}`,
      title: title.trim(),
      list: targetList,
      category,
      priority,
      completed: false,
      notes: notes.trim(),
      createdAt: new Date().toISOString()
    };
    onUpdateTodos([item, ...todos]);
    setExpandedLists((prev) => ({ ...prev, [targetList]: true }));
    setTitle('');
    setNotes('');
  };

  const startEdit = (item) => {
    if (readOnly) return;
    setEditingId(item.id);
    setEditDraft({
      title: item.title || '',
      notes: item.notes || '',
      category: normalizeTodoCategory(item.category),
      priority: item.priority || 'medium',
      list: item.list || 'today'
    });
  };

  const saveEdit = (id) => {
    if (readOnly || !editDraft.title.trim()) return;
    onUpdateTodos(
      todos.map((t) =>
        t.id === id
          ? {
              ...t,
              title: editDraft.title.trim(),
              notes: editDraft.notes.trim(),
              category: editDraft.category,
              priority: editDraft.priority,
              list: editDraft.list
            }
          : t
      )
    );
    setEditingId(null);
  };

  const toggleTodo = (id) => {
    if (readOnly) return;
    onUpdateTodos(todos.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t)));
  };

  const moveTodo = (id, nextList) => {
    if (readOnly) return;
    onUpdateTodos(todos.map((t) => (t.id === id ? { ...t, list: nextList } : t)));
  };

  const deleteTodo = (id) => {
    if (readOnly) return;
    if (editingId === id) setEditingId(null);
    onUpdateTodos(todos.filter((t) => t.id !== id));
  };

  const prioColors = {
    high: 'text-rose-300 bg-rose-500/15',
    medium: 'text-amber-300 bg-amber-500/15',
    low: 'text-slate-300 bg-slate-700/50'
  };

  return (
    <div className="space-y-5">
      {/* Category Filter Chips */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
            categoryFilter === 'all'
              ? 'bg-indigo-600 border-indigo-500 text-white'
              : 'bg-[#131722] border-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          All Categories ({todos.length})
        </button>
        {Object.entries(TODO_CATEGORY_META).map(([key, meta]) => {
          const count = todos.filter((t) => normalizeTodoCategory(t.category) === key).length;
          const active = categoryFilter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setCategoryFilter(key)}
              style={active ? { borderColor: meta.color, backgroundColor: `${meta.color}22`, color: '#fff' } : {}}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                active ? '' : 'bg-[#131722] border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {meta.emoji} {meta.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Expandable Accordion Sections: Today / Active, Eventually, Ideas Backlog */}
      <div className="space-y-3">
        {LIST_TABS.map((tab) => {
          const Icon = tab.icon;
          const isOpen = Boolean(expandedLists[tab.id]);
          const listItems = todos.filter((t) => {
            if (t.list !== tab.id) return false;
            if (categoryFilter !== 'all' && normalizeTodoCategory(t.category) !== categoryFilter) return false;
            return true;
          });
          const openCount = listItems.filter((t) => !t.completed).length;

          return (
            <section
              key={tab.id}
              className={`rounded-2xl border transition overflow-hidden ${
                isOpen
                  ? 'bg-[#131722] border-indigo-500/40'
                  : 'bg-[#131722] border-slate-800 hover:border-slate-700'
              }`}
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggleSection(tab.id)}
                className={`w-full text-left px-5 py-4 flex items-center justify-between gap-3 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                  isOpen ? 'bg-indigo-500/10 border-b border-slate-800/80' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {isOpen ? (
                    <ChevronDown className="w-4 h-4 text-indigo-400 shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                  <Icon className={`w-4 h-4 shrink-0 ${isOpen ? 'text-indigo-400' : 'text-slate-400'}`} />
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-white">{tab.label}</div>
                    <p className="text-xs text-slate-400 truncate">{tab.desc}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`text-xs font-mono px-2.5 py-0.5 rounded-full ${
                      isOpen ? 'bg-indigo-500/20 text-indigo-200' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {openCount} open
                  </span>
                </div>
              </button>

              {isOpen && (
                <div className="p-4 sm:p-5 space-y-2.5">
                  {listItems.length === 0 ? (
                    <p className="text-sm text-slate-500 text-center py-6">
                      Nothing in {tab.label} yet.{readOnly ? '' : ' Use Brain Dump (⌘K) or add one below!'}
                    </p>
                  ) : (
                    listItems.map((item) => {
                      const isEditing = !readOnly && editingId === item.id;
                      const cat = getTodoCategoryMeta(item.category);

                      if (isEditing) {
                        return (
                          <div
                            key={item.id}
                            className="bg-[#0b0d14] border border-indigo-500/50 rounded-xl p-3.5 space-y-2.5"
                          >
                            <input
                              type="text"
                              value={editDraft.title}
                              onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveEdit(item.id);
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              className="w-full bg-[#131722] border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                              autoFocus
                            />
                            <textarea
                              rows={2}
                              value={editDraft.notes}
                              onChange={(e) => setEditDraft({ ...editDraft, notes: e.target.value })}
                              placeholder="Notes, links, or next steps..."
                              className="w-full bg-[#131722] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                            />
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  value={editDraft.list}
                                  onChange={(e) => setEditDraft({ ...editDraft, list: e.target.value })}
                                  className="bg-[#131722] border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-200"
                                >
                                  <option value="today">Today / Active</option>
                                  <option value="eventually">Eventually</option>
                                  <option value="ideas">Ideas Backlog</option>
                                </select>
                                <select
                                  value={editDraft.category}
                                  onChange={(e) => setEditDraft({ ...editDraft, category: e.target.value })}
                                  className="bg-[#131722] border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-200"
                                >
                                  {Object.entries(TODO_CATEGORY_META).map(([k, v]) => (
                                    <option key={k} value={k}>
                                      {v.emoji} {v.label}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={editDraft.priority}
                                  onChange={(e) => setEditDraft({ ...editDraft, priority: e.target.value })}
                                  className="bg-[#131722] border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-200"
                                >
                                  <option value="high">High</option>
                                  <option value="medium">Medium</option>
                                  <option value="low">Low</option>
                                </select>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="inline-flex items-center gap-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs px-2.5 py-1 rounded-lg cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" /> Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => saveEdit(item.id)}
                                  className="inline-flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white text-xs px-2.5 py-1 rounded-lg cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" /> Save
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={item.id}
                          onDoubleClick={() => startEdit(item)}
                          className="group bg-[#0b0d14] border border-slate-800 hover:border-slate-700 rounded-xl p-3.5 flex items-start gap-3 transition"
                        >
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() => toggleTodo(item.id)}
                            className={`mt-0.5 ${readOnly ? 'cursor-default' : 'cursor-pointer'}`}
                          >
                            {item.completed ? (
                              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                            ) : (
                              <Circle className="w-5 h-5 text-slate-600 hover:text-slate-400" />
                            )}
                          </button>
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-sm font-medium ${
                                  item.completed ? 'line-through text-slate-500' : 'text-slate-100'
                                }`}
                              >
                                {item.title}
                              </span>
                              <span
                                style={{ color: cat.color }}
                                className="text-[10px] bg-slate-800/80 px-2 py-0.5 rounded-full"
                              >
                                {cat.emoji} {cat.label}
                              </span>
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded-full capitalize ${
                                  prioColors[item.priority] || prioColors.medium
                                }`}
                              >
                                {item.priority}
                              </span>
                            </div>
                            {item.notes && <p className="text-xs text-slate-400 mt-1">{item.notes}</p>}
                          </div>
                          {!readOnly && (
                            <div className="flex items-center gap-1.5">
                              {tab.id !== 'today' && (
                                <button
                                  type="button"
                                  onClick={() => moveTodo(item.id, 'today')}
                                  title="Promote to Today"
                                  className="text-[11px] inline-flex items-center gap-1 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 px-2 py-1 rounded-lg cursor-pointer"
                                >
                                  <ArrowUpRight className="w-3 h-3" /> Today
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => startEdit(item)}
                                className="text-slate-400 hover:text-indigo-300 p-1 cursor-pointer"
                                title="Edit item"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteTodo(item.id)}
                                className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Direct Add Form at Bottom */}
      {!readOnly && (
        <form onSubmit={handleAdd} className="bg-[#131722] border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                targetList === 'ideas'
                  ? 'Capture an idea you want to work on...'
                  : targetList === 'eventually'
                  ? 'Add a task for eventually...'
                  : 'Add a task for today...'
              }
              className="md:col-span-2 bg-[#0b0d14] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
            <select
              value={targetList}
              onChange={(e) => setTargetList(e.target.value)}
              aria-label="Target list"
              className="bg-[#0b0d14] border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-200"
            >
              <option value="today">Today / Active</option>
              <option value="eventually">Eventually</option>
              <option value="ideas">Ideas Backlog</option>
            </select>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Category"
              className="bg-[#0b0d14] border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-200"
            >
              {Object.entries(TODO_CATEGORY_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.emoji} {v.label}
                </option>
              ))}
            </select>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              aria-label="Priority"
              className="bg-[#0b0d14] border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-200"
            >
              <option value="high">High Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="low">Low Priority</option>
            </select>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes, links, or next step..."
              className="flex-1 bg-[#0b0d14] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-200 placeholder-slate-500"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium px-4 py-2 rounded-xl transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add {targetList === 'ideas' ? 'Idea' : 'Task'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
