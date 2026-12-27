import { TODO_CATEGORY_META } from '../data/defaultSeed.js';

const GEMINI_KEY_STORAGE = 'daypulse_gemini_api_key';
const GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_BASE = 'https://generativelanguage.googleapis.com';

export function getSavedGeminiApiKey(dataKey = '') {
  return (
    dataKey ||
    localStorage.getItem(GEMINI_KEY_STORAGE) ||
    import.meta.env.VITE_GEMINI_API_KEY ||
    ''
  ).trim();
}

export function saveGeminiApiKey(key) {
  if (key && key.trim()) {
    localStorage.setItem(GEMINI_KEY_STORAGE, key.trim());
  } else {
    localStorage.removeItem(GEMINI_KEY_STORAGE);
  }
}

function extractJsonBlock(text = '') {
  const cleaned = String(text)
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
  }
  return JSON.parse(cleaned);
}

async function callGeminiJson(apiKey, parts, { temperature = 0.25 } = {}) {
  const url = `${GEMINI_BASE}/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 220)}`);
  }

  const json = await res.json();
  const raw = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  if (!raw) throw new Error('Gemini returned an empty response.');
  return extractJsonBlock(raw);
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx !== -1 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read media file.'));
    reader.readAsDataURL(file);
  });
}

async function uploadMediaToGeminiFiles(apiKey, file, onProgress) {
  onProgress?.('Uploading video to Gemini...');
  const startUrl = `${GEMINI_BASE}/upload/v1beta/files?key=${encodeURIComponent(apiKey)}`;
  const startRes = await fetch(startUrl, {
    method: 'POST',
    headers: {
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(file.size),
      'X-Goog-Upload-Header-Content-Type': file.type || 'video/mp4',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      file: { display_name: file.name || `sql-explanation-${Date.now()}.webm` }
    })
  });

  if (!startRes.ok) {
    const t = await startRes.text();
    throw new Error(`Gemini upload init failed (${startRes.status}): ${t.slice(0, 180)}`);
  }

  const uploadUrl = startRes.headers.get('x-goog-upload-url');
  if (!uploadUrl) {
    throw new Error('Gemini did not return a resumable upload URL.');
  }

  const uploadRes = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Length': String(file.size),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize'
    },
    body: file
  });

  if (!uploadRes.ok) {
    const t = await uploadRes.text();
    throw new Error(`Gemini file upload failed (${uploadRes.status}): ${t.slice(0, 180)}`);
  }

  const uploaded = await uploadRes.json();
  let fileInfo = uploaded.file || uploaded;

  // Wait for Gemini to finish processing the video
  let attempts = 0;
  while (fileInfo?.state === 'PROCESSING' && attempts < 30) {
    onProgress?.(`Processing video frames & audio (${attempts + 1}s)...`);
    await new Promise((r) => setTimeout(r, 2000));
    const pollRes = await fetch(`${GEMINI_BASE}/v1beta/${fileInfo.name}?key=${encodeURIComponent(apiKey)}`);
    if (pollRes.ok) {
      fileInfo = await pollRes.json();
    }
    attempts++;
  }

  if (fileInfo?.state === 'FAILED') {
    throw new Error('Gemini could not process this video format. Try MP4 or WebM.');
  }

  return fileInfo;
}

// ============================================================================
// 1. Resistance-Free Brain Dump -> MCQ Category & List Classifier
// ============================================================================

function heuristicClassifyTodo(rawText) {
  const lower = rawText.toLowerCase();

  const scores = {
    work_career: 0,
    learning_tech: 0,
    personal_health: 0,
    errands_admin: 0,
    projects_ideas: 0
  };

  const countMatches = (re) => (lower.match(re) || []).length * 2;
  scores.work_career += countMatches(/\b(apply|job|resume|interview|recruiter|linkedin|referral|offer|salary|portfolio|career|cover letter|manager|standup)\b/g);
  scores.learning_tech += countMatches(/\b(sql|dsa|leetcode|algo|study|course|window function|cte|join|index|python|spark|system design|read|chapter|tutorial|practice|problem|neetcode|stratascratch|datalemur)\b/g);
  scores.personal_health += countMatches(/\b(gym|walk|run|yoga|workout|sleep|dentist|doctor|cook|lunch|dinner|groceries|meditate|skincare|mom|dad|friend|call home|health|water|stretch)\b/g);
  scores.errands_admin += countMatches(/\b(pay|bill|rent|tax|bank|email|reply|form|renew|clean|laundry|order|ship|return|appointment|schedule|dmv|passport|admin|outreach)\b/g);
  scores.projects_ideas += countMatches(/\b(idea|build|app|feature|project|experiment|automate|blog|video|tool|dashboard|side project|explore|prototype|someday|maybe)\b/g);

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const topCat = ranked[0][1] > 0 ? ranked[0][0] : 'errands_admin';
  const runnerUp = ranked[1][0];
  const confidence = ranked[0][1] >= 3 && ranked[0][1] > ranked[1][1] ? 0.85 : 0.45;

  let suggestedList = 'today';
  if (/\b(idea|someday|maybe|explore|build a|concept)\b/.test(lower)) {
    suggestedList = 'ideas';
  } else if (/\b(eventually|next week|later|soon|when free)\b/.test(lower)) {
    suggestedList = 'eventually';
  }

  let suggestedPriority = 'medium';
  if (/\b(urgent|asap|today|now|deadline|important|must|tonight)\b/.test(lower)) {
    suggestedPriority = 'high';
  } else if (/\b(maybe|someday|low|whenever|idea)\b/.test(lower)) {
    suggestedPriority = 'low';
  }

  const cleanTitle = rawText.trim().replace(/^(remind me to|i need to|need to|gotta|todo:?|add:?)\s+/i, '');
  const formattedTitle = cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1);

  const catOptions = Object.entries(TODO_CATEGORY_META).map(([id, meta]) => ({
    value: id,
    label: `${meta.emoji} ${meta.label}`,
    desc: meta.desc,
    recommended: id === topCat
  }));

  // Order recommended first, then runner-up, then the rest
  catOptions.sort((a, b) => {
    if (a.value === topCat) return -1;
    if (b.value === topCat) return 1;
    if (a.value === runnerUp) return -1;
    if (b.value === runnerUp) return 1;
    return 0;
  });

  return {
    usedAi: false,
    cleanTitle: formattedTitle,
    suggestedNotes: '',
    suggestedCategory: topCat,
    suggestedList,
    suggestedPriority,
    confidence,
    mcqQuestions: [
      {
        id: 'category',
        field: 'category',
        question: `Which life area fits "${formattedTitle}" best?`,
        options: catOptions
      },
      {
        id: 'list',
        field: 'list',
        question: 'When should this live on your radar?',
        options: [
          { value: 'today', label: '⚡ Today / Active', desc: 'Do it today or keep in active focus', recommended: suggestedList === 'today' },
          { value: 'eventually', label: '🗓️ Eventually', desc: 'Important, but not today', recommended: suggestedList === 'eventually' },
          { value: 'ideas', label: '💡 Ideas Backlog', desc: 'Spark or future project to explore', recommended: suggestedList === 'ideas' }
        ]
      }
    ]
  };
}

export async function classifyTodoWithMcq(rawText, apiKey = '') {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) throw new Error('Say or type what is on your mind first.');

  const fallback = heuristicClassifyTodo(trimmed);
  if (!apiKey) return fallback;

  try {
    const prompt = `You are a friction-free personal productivity assistant for DayPulse.
The user just brain-dumped this thought: "${trimmed}"

Classify it into one of these EXACT 5 life categories:
- work_career (Work / Career: jobs, applications, interviews, resume, networking)
- learning_tech (Learning / SQL / DSA: SQL, DSA, courses, books, technical study)
- personal_health (Personal / Health: workouts, walks, sleep, food, wellness, family/friends)
- errands_admin (Errands / Admin: emails, bills, chores, appointments, outreach, paperwork)
- projects_ideas (Projects / Ideas: side projects, tools, creative sparks, future ideas)

And one of these lists: "today", "eventually", "ideas".
And priority: "high", "medium", "low".

Return ONLY valid JSON with this exact shape:
{
  "cleanTitle": "concise actionable task title",
  "suggestedNotes": "optional helpful context or next micro-step (empty string if none)",
  "suggestedCategory": "one of the 5 category keys above",
  "suggestedList": "today | eventually | ideas",
  "suggestedPriority": "high | medium | low",
  "confidence": 0.0 to 1.0,
  "categoryQuestion": "short friendly MCQ question tailored to this thought to confirm the category",
  "timingQuestion": "short friendly MCQ question to confirm Today vs Eventually vs Ideas"
}`;

    const ai = await callGeminiJson(apiKey, [{ text: prompt }], { temperature: 0.2 });
    const validCat = TODO_CATEGORY_META[ai.suggestedCategory] ? ai.suggestedCategory : fallback.suggestedCategory;
    const validList = ['today', 'eventually', 'ideas'].includes(ai.suggestedList) ? ai.suggestedList : fallback.suggestedList;
    const validPriority = ['high', 'medium', 'low'].includes(ai.suggestedPriority) ? ai.suggestedPriority : fallback.suggestedPriority;

    const catOptions = Object.entries(TODO_CATEGORY_META).map(([id, meta]) => ({
      value: id,
      label: `${meta.emoji} ${meta.label}`,
      desc: meta.desc,
      recommended: id === validCat
    }));
    catOptions.sort((a, b) => (a.value === validCat ? -1 : b.value === validCat ? 1 : 0));

    return {
      usedAi: true,
      cleanTitle: ai.cleanTitle || fallback.cleanTitle,
      suggestedNotes: ai.suggestedNotes || '',
      suggestedCategory: validCat,
      suggestedList: validList,
      suggestedPriority: validPriority,
      confidence: Number(ai.confidence || 0.8),
      mcqQuestions: [
        {
          id: 'category',
          field: 'category',
          question: ai.categoryQuestion || `Which category fits "${ai.cleanTitle || fallback.cleanTitle}" best?`,
          options: catOptions
        },
        {
          id: 'list',
          field: 'list',
          question: ai.timingQuestion || 'Where should we place it?',
          options: [
            { value: 'today', label: '⚡ Today / Active', desc: 'Execute today', recommended: validList === 'today' },
            { value: 'eventually', label: '🗓️ Eventually', desc: 'Soon, not today', recommended: validList === 'eventually' },
            { value: 'ideas', label: '💡 Ideas Backlog', desc: 'Explore later', recommended: validList === 'ideas' }
          ]
        }
      ]
    };
  } catch {
    return fallback;
  }
}

// ============================================================================
// 2. SQL Study Plan Parser & Daily Recommendation Engine
// ============================================================================

function fallbackParseSqlPlan(rawText) {
  const lines = String(rawText || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const modules = [];
  let current = null;
  let dayCounter = 1;

  for (const line of lines) {
    const isHeader =
      /^#{1,4}\s+/.test(line) ||
      /^(day|week|module|unit|lesson|section|topic)\s*\d+/i.test(line) ||
      /:$/.test(line);

    if (isHeader || !current) {
      const cleanTitle = line.replace(/^#{1,4}\s+/, '').replace(/[:\-–—]+$/, '').trim();
      current = {
        id: `sql-mod-${Date.now()}-${dayCounter}`,
        dayNumber: dayCounter++,
        courseTitle: cleanTitle || `SQL Study Day ${dayCounter - 1}`,
        topic: cleanTitle || 'SQL Practice',
        concepts: [],
        estimatedMinutes: 60,
        problems: []
      };
      modules.push(current);
      continue;
    }

    const cleanedItem = line.replace(/^[-*•\d.)\]]+\s*/, '').trim();
    if (!cleanedItem) continue;

    // Detect LeetCode / DataLemur / StrataScratch / HackerRank problem references or bullet items
    const lcMatch = cleanedItem.match(/\b(LC|LeetCode)\s*#?(\d+)\b/i);
    const diffMatch = cleanedItem.match(/\b(easy|medium|hard)\b/i);
    const urlMatch = cleanedItem.match(/https?:\/\/[^\s)]+/);

    if (lcMatch || /\b(problem|question|solve|exercise|query|stratascratch|datalemur|hackerrank|pgexercises)\b/i.test(cleanedItem) || current.problems.length > 0) {
      const code = lcMatch ? `LC ${lcMatch[2]}` : `SQL-${current.dayNumber}.${current.problems.length + 1}`;
      current.problems.push({
        id: `${current.id}-p${current.problems.length + 1}`,
        code,
        title: cleanedItem.replace(/https?:\/\/[^\s)]+/g, '').trim(),
        difficulty: diffMatch ? diffMatch[1].charAt(0).toUpperCase() + diffMatch[1].slice(1).toLowerCase() : 'Medium',
        platform: lcMatch ? 'LeetCode' : /datalemur/i.test(cleanedItem) ? 'DataLemur' : /stratascratch/i.test(cleanedItem) ? 'StrataScratch' : 'SQL',
        url: urlMatch ? urlMatch[0] : '',
        completed: false
      });
    } else {
      current.concepts.push(cleanedItem);
    }
  }

  // Ensure every module has at least one actionable problem
  for (const mod of modules) {
    if (mod.problems.length === 0) {
      mod.problems.push({
        id: `${mod.id}-p1`,
        code: `SQL-${mod.dayNumber}.1`,
        title: `Practice query on ${mod.topic}`,
        difficulty: 'Medium',
        platform: 'SQL',
        url: '',
        completed: false
      });
    }
  }

  return {
    title: 'My SQL Interview Study Plan',
    rawPlan: rawText,
    updatedAt: new Date().toISOString(),
    modules,
    reviews: []
  };
}

export async function parseSqlStudyPlan(rawPlanText, apiKey = '') {
  const trimmed = String(rawPlanText || '').trim();
  if (!trimmed) throw new Error('Paste your SQL study plan or syllabus first.');

  if (!apiKey) {
    return fallbackParseSqlPlan(trimmed);
  }

  const prompt = `You are a Senior Data Engineering & Analytics Interview Coach.
Parse the user's SQL study plan below into a structured day-by-day curriculum with exact SQL problems to solve each day.
If a module mentions a topic/course without specific problems, suggest 2-3 well-known real interview SQL problems (e.g. LeetCode / DataLemur / StrataScratch) that directly test that exact topic!

User's SQL Study Plan:
"""
${trimmed}
"""

Return ONLY valid JSON matching this exact structure:
{
  "title": "Short title for this SQL study plan",
  "modules": [
    {
      "dayNumber": 1,
      "courseTitle": "Course / Module name to complete on this day",
      "topic": "Core SQL concept focus",
      "concepts": ["Concept 1", "Concept 2"],
      "estimatedMinutes": 60,
      "problems": [
        {
          "code": "LC 185 or DataLemur #1",
          "title": "Department Top Three Salaries",
          "difficulty": "Easy | Medium | Hard",
          "platform": "LeetCode | DataLemur | StrataScratch | Mode | SQL",
          "url": "optional direct link if known, else empty string",
          "hint": "one-line interview angle to watch out for"
        }
      ]
    }
  ]
}`;

  try {
    const parsed = await callGeminiJson(apiKey, [{ text: prompt }], { temperature: 0.3 });
    const modules = (parsed.modules || []).map((mod, idx) => ({
      id: `sql-mod-${Date.now()}-${idx + 1}`,
      dayNumber: Number(mod.dayNumber || idx + 1),
      courseTitle: mod.courseTitle || mod.topic || `Day ${idx + 1}`,
      topic: mod.topic || mod.courseTitle || 'SQL Practice',
      concepts: Array.isArray(mod.concepts) ? mod.concepts : [],
      estimatedMinutes: Number(mod.estimatedMinutes || 60),
      problems: (mod.problems || []).map((p, pIdx) => ({
        id: `sql-prob-${Date.now()}-${idx + 1}-${pIdx + 1}`,
        code: p.code || `SQL-${idx + 1}.${pIdx + 1}`,
        title: p.title || 'SQL Practice Problem',
        difficulty: p.difficulty || 'Medium',
        platform: p.platform || 'SQL',
        url: p.url || '',
        hint: p.hint || '',
        completed: false
      }))
    }));

    if (modules.length === 0) return fallbackParseSqlPlan(trimmed);

    return {
      title: parsed.title || 'My SQL Interview Study Plan',
      rawPlan: trimmed,
      updatedAt: new Date().toISOString(),
      modules,
      reviews: []
    };
  } catch (err) {
    console.warn('Gemini SQL plan parse failed, using local parser:', err.message);
    return fallbackParseSqlPlan(trimmed);
  }
}

// ============================================================================
// 3. Video / Audio SQL Solution Explanation Interview Evaluator
// ============================================================================

export async function evaluateSqlVideoExplanation({
  file,
  problemTitle,
  courseTopic,
  sqlQuery = '',
  apiKey = '',
  onProgress
}) {
  if (!apiKey) {
    throw new Error('Add your Gemini API Key in Settings to evaluate video explanations.');
  }
  if (!file) {
    throw new Error('Record or upload a short video/audio explanation first.');
  }

  let mediaPart;
  // Inline base64 for recordings <= 12MB (faster, fewer CORS edge cases); resumable Files API for larger videos
  if (file.size <= 12 * 1024 * 1024) {
    onProgress?.('Encoding video for Gemini interview analysis...');
    const b64 = await fileToBase64(file);
    mediaPart = {
      inline_data: {
        mime_type: file.type || 'video/webm',
        data: b64
      }
    };
  } else {
    const uploaded = await uploadMediaToGeminiFiles(apiKey, file, onProgress);
    mediaPart = {
      file_data: {
        mime_type: uploaded.mimeType || file.type || 'video/mp4',
        file_uri: uploaded.uri
      }
    };
  }

  onProgress?.('AI Interviewer is evaluating your SQL explanation...');

  const prompt = `You are a Principal Data Engineer conducting a real SQL technical interview at a top tech company.
Watch and listen carefully to the candidate's explanation video/audio.

Interview Context:
- SQL Topic / Course: ${courseTopic || 'SQL Interview Prep'}
- Problem Being Explained: ${problemTitle || 'SQL Solution Walkthrough'}
${sqlQuery ? `- Candidate's SQL Query:\n\`\`\`sql\n${sqlQuery}\n\`\`\`` : ''}

Evaluate the candidate's explanation strictly from an interview preparation perspective:
1. Did they state the grain of the data, assumptions, and approach clearly before diving into syntax?
2. Is the SQL logic correct (joins, GROUP BY, HAVING, window frames, DENSE_RANK vs RANK vs ROW_NUMBER, NULL handling, duplicates, ties)?
3. Did they mention edge cases and query performance / indexing / scalability?
4. Generate 4 tough, realistic follow-up interview questions to test their understanding deeply!

Return ONLY valid JSON with this exact structure:
{
  "overallScore": 0-10,
  "hireSignal": "Strong Hire | Hire | Lean Hire | Needs Practice",
  "scores": {
    "clarity": 0-10,
    "correctness": 0-10,
    "edgeCases": 0-10,
    "optimization": 0-10
  },
  "transcriptSummary": "2-3 sentence summary of what the candidate explained",
  "strengths": ["specific strength 1", "specific strength 2"],
  "gaps": ["specific missing detail or interview red flag 1", "gap 2"],
  "betterPhrasing": "How a Senior Data Engineer would concisely pitch this solution in an interview (3-4 sentences)",
  "followUpQuestions": [
    {
      "id": "q1",
      "question": "Realistic interviewer follow-up question",
      "focusArea": "Edge Cases | Performance | Window Functions | Data Modeling | NULLs",
      "expectedKeyPoints": "Key technical points a strong candidate must mention"
    }
  ]
}`;

  const result = await callGeminiJson(apiKey, [mediaPart, { text: prompt }], { temperature: 0.3 });

  return {
    id: `review-${Date.now()}`,
    createdAt: new Date().toISOString(),
    problemTitle: problemTitle || 'SQL Explanation',
    courseTopic: courseTopic || '',
    sqlQuery,
    fileName: file.name || 'recorded-explanation.webm',
    overallScore: Number(result.overallScore || 0),
    hireSignal: result.hireSignal || 'Needs Practice',
    scores: {
      clarity: Number(result.scores?.clarity || 0),
      correctness: Number(result.scores?.correctness || 0),
      edgeCases: Number(result.scores?.edgeCases || 0),
      optimization: Number(result.scores?.optimization || 0)
    },
    transcriptSummary: result.transcriptSummary || '',
    strengths: Array.isArray(result.strengths) ? result.strengths : [],
    gaps: Array.isArray(result.gaps) ? result.gaps : [],
    betterPhrasing: result.betterPhrasing || '',
    followUpQuestions: (result.followUpQuestions || []).map((q, idx) => ({
      id: q.id || `q${idx + 1}`,
      question: q.question || '',
      focusArea: q.focusArea || 'SQL Depth',
      expectedKeyPoints: q.expectedKeyPoints || '',
      userAnswer: '',
      evaluation: null
    }))
  };
}

export async function gradeFollowUpAnswer({
  question,
  expectedKeyPoints,
  userAnswer,
  problemTitle,
  apiKey = ''
}) {
  if (!apiKey) {
    throw new Error('Add your Gemini API Key in Settings to grade follow-up answers.');
  }
  const prompt = `You are a Principal Data Engineer grading a candidate's follow-up answer in a SQL interview.
Problem: ${problemTitle}
Interviewer Question: ${question}
Expected Key Points: ${expectedKeyPoints}
Candidate's Answer: "${userAnswer}"

Return ONLY valid JSON:
{
  "score": 0-10,
  "verdict": "Strong | Good | Partial | Missed",
  "feedback": "Direct, constructive 2-sentence critique",
  "idealAnswer": "Concise 2-3 sentence model interview answer"
}`;

  return await callGeminiJson(apiKey, [{ text: prompt }], { temperature: 0.25 });
}
