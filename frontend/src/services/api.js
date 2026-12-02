import {
  SEED_PROFILES,
  SEED_COURSES,
  SEED_QUIZZES,
  SEED_ASSIGNMENTS,
  SEED_STUDY_DOCS
} from './seedFallback';
import {
  safeGetStorageItem as getStorageItem,
  safeSetStorageItem as setStorageItem,
  safeJsonParse
} from '../utils/storage';

let activeApiBase = null;

function getCandidateBases() {
  const envUrl = import.meta.env.VITE_API_BASE_URL;
  const isLocalHost = typeof window !== 'undefined' && (
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1'
  );

  const list = [];
  if (isLocalHost) {
    list.push('http://localhost:8000');
    if (envUrl && envUrl !== 'http://localhost:8000') list.push(envUrl);
    list.push('https://edulearn-backend-n787.onrender.com');
  } else {
    if (envUrl && !envUrl.includes('localhost') && !envUrl.includes('127.0.0.1')) {
      list.push(envUrl);
    }
    list.push('https://edulearn-backend-n787.onrender.com');
  }
  return [...new Set(list.filter(Boolean))];
}

function resolveApiUrl(pathOrUrl) {
  if (!pathOrUrl) return pathOrUrl;
  if (/^https?:\/\//i.test(pathOrUrl) || pathOrUrl.startsWith('blob:') || pathOrUrl.startsWith('data:')) {
    return pathOrUrl;
  }
  const cleanPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  const base = activeApiBase || getCandidateBases()[0] || 'https://edulearn-backend-n787.onrender.com';
  return `${base.replace(/\/$/, '')}${cleanPath}`;
}

function getAuthHeaders(isFormData = false) {
  const token = getStorageItem('accessed_auth_token');
  const headers = {};
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

function resolveTimeoutMs(endpoint, explicitMs) {
  if (typeof explicitMs === 'number' && explicitMs > 0) return explicitMs;
  if (
    endpoint.includes('/documents/upload') ||
    endpoint.startsWith('/api/ai') ||
    endpoint.includes('/publish') ||
    endpoint.includes('/explain-mistake')
  ) {
    return 45000;
  }
  if (endpoint.startsWith('/api/tts')) {
    return 45000;
  }
  if (endpoint.startsWith('/api/speech') || endpoint.startsWith('/api/auth')) {
    return 25000;
  }
  return 8000;
}

async function request(endpoint, options = {}, timeoutMs = null) {
  const bases = getCandidateBases();
  const effectiveTimeout = resolveTimeoutMs(endpoint, timeoutMs);
  let lastError = null;
  let lastNotFoundRes = null;

  for (let i = 0; i < bases.length; i++) {
    const base = bases[i];
    const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const url = `${base}${path}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), effectiveTimeout);

    try {
      const res = await fetch(url, { ...options, signal: controller.signal });
      if (res.status !== 404) {
        activeApiBase = base;
        return res;
      }
      lastNotFoundRes = res;
      if (i === bases.length - 1) {
        activeApiBase = base;
        return res;
      }
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  if (lastNotFoundRes) return lastNotFoundRes;
  throw lastError || new Error('Network service unavailable. Please verify connection.');
}

async function parseErrorMessage(res, fallbackMsg) {
  try {
    const body = await res.json();
    if (body?.detail) return body.detail;
    if (body?.error) return body.error;
  } catch {
    // ignore non-JSON body
  }
  return fallbackMsg;
}

function normalizeQuizOptions(rawOptions = []) {
  return (Array.isArray(rawOptions) ? rawOptions : []).map((opt, idx) => {
    if (opt && typeof opt === 'object') {
      return {
        id: String(opt.id || `opt-${idx + 1}`),
        text: String(opt.text ?? opt.label ?? `Option ${idx + 1}`)
      };
    }
    return {
      id: `opt-${idx + 1}`,
      text: String(opt)
    };
  });
}

function resolveCorrectOptionIds(rawCorrect, formattedOptions) {
  const items = Array.isArray(rawCorrect)
    ? rawCorrect
    : (rawCorrect !== undefined && rawCorrect !== null ? [rawCorrect] : []);

  const idSet = new Set(formattedOptions.map(o => o.id));
  const textToId = new Map(
    formattedOptions.map(o => [o.text.trim().toLowerCase(), o.id])
  );

  const resolved = [];
  for (const c of items) {
    if (typeof c === 'number' && Number.isInteger(c) && c >= 0 && c < formattedOptions.length) {
      const id = formattedOptions[c].id;
      if (!resolved.includes(id)) resolved.push(id);
    } else if (c !== null && c !== undefined) {
      const s = String(c).trim();
      if (idSet.has(s)) {
        if (!resolved.includes(s)) resolved.push(s);
      } else if (textToId.has(s.toLowerCase())) {
        const id = textToId.get(s.toLowerCase());
        if (!resolved.includes(id)) resolved.push(id);
      } else if (/^\d+$/.test(s)) {
        const idx = Number(s);
        if (idx >= 0 && idx < formattedOptions.length) {
          const id = formattedOptions[idx].id;
          if (!resolved.includes(id)) resolved.push(id);
        }
      }
    }
  }
  if (resolved.length === 0 && formattedOptions.length > 0) {
    resolved.push(formattedOptions[0].id);
  }
  return resolved;
}

function normalizeQuiz(quiz) {
  if (!quiz) return quiz;
  const normalizedQuestions = (Array.isArray(quiz.questions) ? quiz.questions : []).map((q, idx) => {
    const options = normalizeQuizOptions(q.options);
    const hasCorrect = (q.correct_answer !== undefined && q.correct_answer !== null) ||
      (q.correct_options !== undefined && q.correct_options !== null);
    const correctAnswer = hasCorrect
      ? resolveCorrectOptionIds(q.correct_answer ?? q.correct_options, options)
      : undefined;

    return {
      ...q,
      id: String(q.id || `q-${idx + 1}`),
      question_text: q.question_text || q.question || `Question ${idx + 1}`,
      question_type: q.question_type || 'MULTIPLE_CHOICE',
      options,
      ...(correctAnswer ? { correct_answer: correctAnswer } : {})
    };
  });

  return {
    ...quiz,
    id: String(quiz.id),
    total_questions: normalizedQuestions.length || quiz.total_questions || 0,
    passing_score: quiz.passing_score || 70,
    questions: normalizedQuestions
  };
}

function gradeQuizLocally(quiz, answersPayload) {
  const normalized = normalizeQuiz(quiz);
  const qMap = new Map((normalized.questions || []).map(q => [String(q.id), q]));
  const totalQuestions = qMap.size;
  let score = 0;
  const seen = new Set();
  const feedbackDetails = [];

  for (const ans of (Array.isArray(answersPayload) ? answersPayload : [])) {
    const qId = String(ans?.question_id || '');
    if (!qId || seen.has(qId) || !qMap.has(qId)) continue;
    seen.add(qId);

    const q = qMap.get(qId);
    const selected = Array.isArray(ans.selected_options) ? ans.selected_options.map(String) : [];
    const correct = Array.isArray(q.correct_answer) ? q.correct_answer.map(String) : [];
    const selectedSet = new Set(selected);
    const correctSet = new Set(correct);
    const isCorrect = correctSet.size > 0 &&
      selectedSet.size === correctSet.size &&
      [...correctSet].every(c => selectedSet.has(c));

    if (isCorrect) score += 1;

    feedbackDetails.push({
      question_id: q.id,
      question_text: q.question_text,
      selected_options: selected,
      correct_options: correct,
      is_correct: isCorrect,
      explanation: q.explanation || 'Review the corresponding lesson section for details.'
    });
  }

  const percentage = Math.round((score / Math.max(totalQuestions, 1)) * 1000) / 10;
  const isPassed = percentage >= (normalized.passing_score || 70);

  return {
    id: `local-att-${Date.now()}`,
    quiz_id: normalized.id,
    score,
    total_questions: totalQuestions,
    percentage,
    is_passed: isPassed,
    feedback_details: feedbackDetails,
    submitted_announcement: `Quiz submitted. Your score is ${score} out of ${totalQuestions}. ${isPassed ? 'Mastery achieved.' : 'Review suggested mistakes below.'}`
  };
}

function normalizeAssignmentRecord(asg) {
  if (!asg) return asg;
  const content = asg.submission_content ?? asg.submission ?? null;
  return {
    ...asg,
    submission_content: content,
    submission: content
  };
}

export const api = {
  resolveUrl(pathOrUrl) {
    return resolveApiUrl(pathOrUrl);
  },

  async fetchDocumentBlob(pathOrUrl) {
    const targetUrl = resolveApiUrl(pathOrUrl);
    const res = await fetch(targetUrl, {
      method: 'GET',
      headers: getAuthHeaders(true)
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch protected file (HTTP ${res.status})`);
    }
    return await res.blob();
  },

  // Authentication
  async login({ email, password, role_hint = 'STUDENT' }) {
    let serverRes = null;
    try {
      serverRes = await request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, role_hint })
      });
    } catch (err) {
      console.warn("Live API login unreachable:", err);
    }

    if (serverRes) {
      if (serverRes.ok) {
        return await serverRes.json();
      }
      throw new Error(await parseErrorMessage(serverRes, 'Authentication failed. Please check your credentials.'));
    }

    if (import.meta.env.VITE_DEMO_MODE === 'true') {
      const cleanEmail = (email || '').trim().toLowerCase();
      const cleanPw = (password || '').trim();
      const matched = SEED_PROFILES.find(p => p.email.toLowerCase() === cleanEmail);

      if (matched && cleanPw.length >= 4) {
        const expectedRole = (role_hint || '').trim().toUpperCase();
        const actualRole = (matched.role || '').trim().toUpperCase();
        if (expectedRole && actualRole !== expectedRole) {
          throw new Error(`Account is registered as ${actualRole}. Switch workspace role to sign in.`);
        }
        return {
          access_token: `demo_${matched.id}`,
          token_type: 'bearer',
          user: { ...matched }
        };
      }

      if (cleanEmail && cleanPw.length >= 6) {
        const safeRole = (role_hint || 'STUDENT').trim().toUpperCase() === 'TEACHER' ? 'TEACHER' : 'STUDENT';
        const synthetic = {
          id: `user-${Date.now()}`,
          email: cleanEmail,
          full_name: cleanEmail.split('@')[0].toUpperCase(),
          role: safeRole,
          organization: 'AccessEd Learning Community',
          selected_teacher_id: '59a50a3f-19d9-43ef-8fde-86c2b465cfeb'
        };
        return {
          access_token: `demo_${synthetic.id}`,
          token_type: 'bearer',
          user: synthetic
        };
      }
    }

    throw new Error('Authentication service unavailable or invalid credentials.');
  },

  async signup({ email, password, full_name, role = 'STUDENT', organization = '', teacher_id = null }) {
    const cleanEmail = (email || '').trim().toLowerCase();
    let serverRes = null;
    try {
      serverRes = await request('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password, full_name, role, organization, teacher_id })
      });
    } catch (err) {
      console.warn("Live API signup unreachable:", err);
    }

    if (serverRes) {
      if (serverRes.ok) {
        return await serverRes.json();
      }
      throw new Error(await parseErrorMessage(serverRes, 'Registration failed. Please verify your details.'));
    }

    if (import.meta.env.VITE_DEMO_MODE === 'true') {
      const requestedRole = (role || 'STUDENT').trim().toUpperCase();
      if (requestedRole === 'ADMIN') {
        throw new Error('Administrator accounts cannot be self-registered.');
      }
      const safeRole = requestedRole === 'TEACHER' ? 'TEACHER' : 'STUDENT';
      const newUser = {
        id: `student-${Date.now()}`,
        email: cleanEmail,
        full_name: full_name || 'Enrolled Student',
        role: safeRole,
        organization: organization || 'AccessEd Community',
        selected_teacher_id: teacher_id || '59a50a3f-19d9-43ef-8fde-86c2b465cfeb'
      };
      return {
        access_token: `demo_${newUser.id}`,
        token_type: 'bearer',
        user: newUser
      };
    }

    throw new Error('Registration service unavailable. Please check your connection and retry.');
  },

  async getMe() {
    let serverRes = null;
    try {
      serverRes = await request('/api/auth/me', { headers: getAuthHeaders() });
      if (serverRes.ok) {
        const data = await serverRes.json();
        return { ...data, fromLiveServer: true };
      }
    } catch {
      // network unreachable
    }
    if (serverRes) {
      if (serverRes.status === 401) {
        return { unauthorized: true };
      }
      throw new Error(await parseErrorMessage(serverRes, 'Session verification failed.'));
    }
    const cachedUser = safeJsonParse(getStorageItem('accessed_auth_user'), null);
    return { user: cachedUser || null, fromLiveServer: false };
  },

  // Courses & Lessons
  async getCourses(teacherId = null) {
    const currentUser = safeJsonParse(getStorageItem('accessed_auth_user'), null);
    const effectiveTeacherId = teacherId || (currentUser?.role?.toUpperCase() === 'TEACHER' ? currentUser.id : null);

    let serverRes = null;
    try {
      const query = (effectiveTeacherId && effectiveTeacherId !== 'ALL') ? `?teacher_id=${encodeURIComponent(effectiveTeacherId)}` : '';
      serverRes = await request(`/api/courses${query}`, { headers: getAuthHeaders() });
      if (serverRes.ok) {
        const raw = await serverRes.json();
        if (Array.isArray(raw)) {
          if (effectiveTeacherId && effectiveTeacherId !== 'ALL') {
            return raw.filter(c => String(c.teacher_id) === String(effectiveTeacherId));
          }
          return raw;
        }
      }
    } catch (err) {
      console.warn("getCourses live network note, using fallback:", err);
    }

    if (serverRes && !serverRes.ok && serverRes.status !== 401) {
      throw new Error(await parseErrorMessage(serverRes, 'Failed to load courses.'));
    }

    if (effectiveTeacherId && effectiveTeacherId !== 'ALL') {
      return SEED_COURSES.filter(c => String(c.teacher_id) === String(effectiveTeacherId));
    }
    return SEED_COURSES;
  },

  async getCourse(idOrSlug) {
    let serverRes = null;
    try {
      serverRes = await request(`/api/courses/${encodeURIComponent(idOrSlug)}`, { headers: getAuthHeaders() });
      if (serverRes.ok) return await serverRes.json();
    } catch (err) {
      console.warn("getCourse live network note, using fallback:", err);
    }

    if (serverRes && serverRes.status === 404) {
      throw new Error('Course not found.');
    }

    const found = SEED_COURSES.find(c => c.id === idOrSlug || c.slug === idOrSlug);
    if (!found) {
      throw new Error('Course not found.');
    }

    const localLessons = safeJsonParse(getStorageItem('accessed_local_lessons'), []);
    if (!Array.isArray(localLessons) || localLessons.length === 0) {
      return found;
    }

    const courseCopy = {
      ...found,
      modules: (found.modules || []).map(mod => ({
        ...mod,
        lessons: [
          ...(mod.lessons || []),
          ...localLessons.filter(l => String(l.module_id) === String(mod.id))
        ]
      }))
    };
    return courseCopy;
  },

  async getLesson(idOrSlug) {
    let serverRes = null;
    try {
      serverRes = await request(`/api/lessons/${encodeURIComponent(idOrSlug)}`, { headers: getAuthHeaders() });
      if (serverRes.ok) return await serverRes.json();
    } catch (err) {
      console.warn("getLesson live network note, using fallback:", err);
    }

    const localLessons = safeJsonParse(getStorageItem('accessed_local_lessons'), []);
    if (Array.isArray(localLessons)) {
      const localMatch = localLessons.find(l => l.id === idOrSlug || l.slug === idOrSlug);
      if (localMatch) return localMatch;
    }

    if (serverRes && serverRes.status === 404) {
      throw new Error('Lesson not found.');
    }

    for (const c of SEED_COURSES) {
      for (const m of (c.modules || [])) {
        for (const l of (m.lessons || [])) {
          if (l.id === idOrSlug || l.slug === idOrSlug) {
            return { ...l, course_id: c.id, course_title: c.title, course_slug: c.slug };
          }
        }
      }
    }
    throw new Error('Lesson not found.');
  },

  async createCourse(payload) {
    const title = (payload.title || '').trim();
    const baseSlug = (payload.slug || title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'course';
    const body = {
      title,
      slug: payload.slug || `${baseSlug}-${Date.now().toString(36).slice(-4)}`,
      description: (payload.description || '').trim() || 'Accessible multi-modal curriculum.',
      category: payload.category || 'Computer Science',
      difficulty_level: payload.difficulty_level || 'Beginner',
      is_published: payload.is_published !== undefined ? Boolean(payload.is_published) : true,
      default_module_title: payload.default_module_title || 'Module 1: Core Foundations'
    };

    const res = await request('/api/courses', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Failed to create course.'));
    }
    return await res.json();
  },

  async updateCourse(courseId, updates) {
    const res = await request(`/api/courses/${encodeURIComponent(courseId)}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(updates)
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Failed to update course.'));
    }
    return await res.json();
  },

  async createModule(courseId, payload) {
    const res = await request(`/api/courses/${encodeURIComponent(courseId)}/modules`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        title: (payload.title || '').trim(),
        description: (payload.description || '').trim(),
        order_index: payload.order_index ?? null
      })
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Failed to create module.'));
    }
    return await res.json();
  },

  async createLesson(payload) {
    const createBody = {
      module_id: payload.module_id,
      title: payload.title,
      slug: payload.slug,
      content_raw: payload.content_raw,
      content_simplified: payload.content_simplified || payload.content_raw,
      summary: payload.summary || 'Lesson overview',
      estimated_minutes: payload.estimated_minutes || 15
    };

    let serverRes = null;
    try {
      serverRes = await request('/api/lessons', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(createBody)
      });
    } catch (err) {
      console.warn("createLesson live network note, saving locally:", err);
    }

    if (serverRes) {
      if (serverRes.ok) {
        const created = await serverRes.json();
        if (payload.is_published && created?.id && !created.is_published) {
          try {
            const pubRes = await request(`/api/lessons/${encodeURIComponent(created.id)}`, {
              method: 'PUT',
              headers: getAuthHeaders(),
              body: JSON.stringify({ is_published: true })
            });
            if (pubRes.ok) return await pubRes.json();
          } catch (err) {
            console.warn("createLesson publish note:", err);
          }
        }
        return created;
      }
      throw new Error(await parseErrorMessage(serverRes, 'Failed to save lesson.'));
    }

    const created = {
      id: `lesson-${Date.now()}`,
      module_id: payload.module_id,
      course_id: payload.course_id || null,
      title: payload.title,
      slug: payload.slug,
      content_raw: payload.content_raw,
      content_simplified: payload.content_simplified || payload.content_raw,
      summary: payload.summary || 'Lesson overview',
      estimated_minutes: payload.estimated_minutes || 15,
      is_published: Boolean(payload.is_published ?? true),
      created_at: new Date().toISOString()
    };
    const existing = safeJsonParse(getStorageItem('accessed_local_lessons'), []);
    const list = Array.isArray(existing) ? existing : [];
    list.unshift(created);
    setStorageItem('accessed_local_lessons', JSON.stringify(list));
    return created;
  },

  async markLessonComplete(id) {
    try {
      const res = await request(`/api/progress/lesson/${encodeURIComponent(id)}/complete`, {
        method: 'POST',
        headers: getAuthHeaders()
      });
      if (res.ok) return await res.json();
    } catch {
      // offline fallback
    }
    return { status: 'COMPLETED', lesson_id: id, is_completed: true };
  },

  // Contextual AI
  async aiChat(data) {
    let serverRes = null;
    try {
      serverRes = await request('/api/ai/chat', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(data)
      });
      if (serverRes.ok) return await serverRes.json();
    } catch (err) {
      console.warn("aiChat live network note, using local fallback:", err);
    }

    const q = (data?.message || data?.prompt || '').toLowerCase();
    const courseHint = data?.context?.course_title || data?.context?.lesson_title || 'your active course';
    let reply = `AccessEd AI Tutor: Connecting clear examples in ${courseHint} with plain-language steps helps deepen understanding! Ask for an analogy, code walkthrough, or practice question.`;
    if (q.includes('analogy') || q.includes('aliasing') || q.includes('memory')) {
      reply = "Everyday Analogy: Think of a variable or object reference like a contact name in your phone's address book pointing to an actual house. If two references point to the same underlying object in memory, changes to that object are visible through both.";
    } else if (q.includes('quiz') || q.includes('question') || q.includes('practice')) {
      reply = `Practice Question: In ${courseHint}, how do modular abstractions and clear interfaces prevent unintended side effects across components?`;
    }
    return {
      content: reply,
      response: reply,
      reply,
      provider_used: 'AccessEd Offline Engine',
      grounded_in_lesson: true
    };
  },

  async aiSimplify(content) {
    try {
      const res = await request('/api/ai/simplify', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ content })
      });
      if (res.ok) return await res.json();
    } catch {
      // offline fallback
    }
    const simplified = `# Plain Language Summary\n\nThis lesson explains the core ideas in short steps so you can review concepts across visual and auditory modes without cognitive fatigue.`;
    return {
      content: simplified,
      simplified_content: simplified,
      provider_used: 'AccessEd Offline Engine'
    };
  },

  async aiSummarize(content) {
    try {
      const res = await request('/api/ai/summarize', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ content })
      });
      if (res.ok) return await res.json();
    } catch {
      // offline fallback
    }
    const summary = "Key takeaways: 1) Core principles build incrementally on canonical mental models. 2) Multimodal review pairs plain-language examples with structured recall.";
    return {
      content: summary,
      summary,
      provider_used: 'AccessEd Offline Engine'
    };
  },

  async aiTeacherAssist(prompt, lessonContent = null) {
    const res = await request('/api/ai/teacher-assist', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({
        prompt,
        task_type: 'lesson_outline',
        lesson_content: lessonContent
      })
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Teacher AI co-pilot unavailable'));
    return res.json();
  },

  async aiGenerateAssignment(payload) {
    try {
      const res = await request('/api/ai/generate-assignment', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        return await res.json();
      }
    } catch (err) {
      console.warn("Backend AI assignment endpoint note (using client-side generator):", err);
    }

    const topic = (payload?.topic || 'Core Programming & Data Structures').trim();
    const course = payload?.course_title || 'Curriculum Course';
    const diff = payload?.difficulty || 'Intermediate';

    return {
      title: `Assignment: ${topic} Implementation & Verification`,
      instructions: `## Learning Objectives
- Demonstrate hands-on conceptual mastery of **${topic}** within **${course}**.
- Formulate, implement, and verify a modular solution in the course's target language with edge-case handling.
- Articulate tradeoffs, memory behavior, and complexity of your solution.

## Technical Challenge (${diff} Level)
1. Write a clean, modular component or program in the target stack of **${course}** addressing **${topic}**.
2. Design test cases covering standard inputs and boundary edge cases.
3. Provide technical reasoning detailing your implementation choices.

## Evaluation Rubric (100 Points Total)
- **Functional Correctness (50 pts)**: Passes test cases and satisfies requirements.
- **Code Quality & Accessibility (30 pts)**: Idiomatic structure, clear naming, and inline documentation.
- **Complexity Analysis (20 pts)**: Explanation of time and space complexity.`,
      suggested_due_days: 7,
      max_score: 100
    };
  },

  // Text to Speech (Strictly Edge Neural TTS: en-IN-PrabhatNeural & kn-IN-SapnaNeural)
  async synthesizeTTS(text, language = 'en', voice_id = null, signalOrOpts = null) {
    const isSignal = signalOrOpts && typeof signalOrOpts === 'object' && 'aborted' in signalOrOpts;
    const signal = isSignal ? signalOrOpts : signalOrOpts?.signal || null;
    const speed = isSignal ? 1.0 : Number(signalOrOpts?.speed) || 1.0;
    const hasAuth = Boolean(getStorageItem('accessed_auth_token'));
    const safeLang = language === 'kn' ? 'kn' : 'en';
    const safeVoiceId = safeLang === 'kn' ? 'kn-IN-SapnaNeural' : 'en-IN-PrabhatNeural';

    const endpoint = hasAuth ? '/api/tts' : '/api/tts/preview';
    const payload = hasAuth
      ? { text, language: safeLang, voice_id: voice_id || safeVoiceId, speed }
      : { text: String(text || '').slice(0, 600), language: safeLang, speed };

    const fetchOpts = {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload)
    };
    if (signal) fetchOpts.signal = signal;
    const res = await request(endpoint, fetchOpts);
    if (!res.ok) throw new Error('TTS service unavailable');
    const data = await res.json();
    return {
      ...data,
      audio_url: data?.audio_url ? resolveApiUrl(data.audio_url) : null
    };
  },

  async getTTSVoices() {
    const res = await request('/api/tts/voices', {
      headers: getAuthHeaders()
    });
    if (!res.ok) throw new Error('Failed to fetch TTS voices');
    return res.json();
  },

  // Speech to Text (Groq Whisper / Gemini Audio + Web Speech fallback)
  async transcribeSpeech(audioBlob, language = 'en', filename = 'voice-input.webm') {
    const formData = new FormData();
    formData.append('file', audioBlob, filename);
    if (language) formData.append('language', language);

    const res = await request('/api/speech/transcribe', {
      method: 'POST',
      headers: getAuthHeaders(true),
      body: formData
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Speech recognition unavailable'));
    }
    return res.json();
  },

  // Accessible Quizzes
  async listQuizzes(lessonId = null, courseId = null) {
    let serverRes = null;
    try {
      const params = new URLSearchParams();
      if (lessonId) params.append('lesson_id', lessonId);
      if (courseId) params.append('course_id', courseId);
      const qs = params.toString() ? `?${params.toString()}` : '';
      serverRes = await request(`/api/quizzes${qs}`, { headers: getAuthHeaders() });
      if (serverRes.ok) {
        const data = await serverRes.json();
        if (Array.isArray(data)) return data;
      }
    } catch (err) {
      console.warn("listQuizzes live network note, using fallback:", err);
    }

    if (serverRes && !serverRes.ok && serverRes.status !== 401) {
      throw new Error(await parseErrorMessage(serverRes, 'Failed to fetch quizzes.'));
    }

    const localQuizzes = safeJsonParse(getStorageItem('accessed_local_quizzes'), []);
    let list = [
      ...(Array.isArray(localQuizzes) ? localQuizzes : []),
      ...SEED_QUIZZES
    ];
    if (courseId) list = list.filter(q => String(q.course_id) === String(courseId));
    if (lessonId) list = list.filter(q => String(q.lesson_id) === String(lessonId));
    return list;
  },

  async createQuiz(payload) {
    const normalizedPayload = normalizeQuiz({
      id: 'pending',
      ...payload
    });
    const cleanPayload = {
      course_id: payload.course_id || null,
      lesson_id: payload.lesson_id || null,
      title: normalizedPayload.title || 'Curriculum Quiz',
      description: normalizedPayload.description || 'Interactive Mastery Assessment',
      passing_score: normalizedPayload.passing_score || 70,
      questions: normalizedPayload.questions
    };

    let serverRes = null;
    try {
      serverRes = await request('/api/quizzes', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(cleanPayload)
      });
    } catch (err) {
      console.warn("createQuiz live network note, saving locally:", err);
    }

    if (serverRes) {
      if (serverRes.ok) {
        return normalizeQuiz(await serverRes.json());
      }
      throw new Error(await parseErrorMessage(serverRes, 'Failed to create quiz.'));
    }

    const created = normalizeQuiz({
      id: `quiz-${Date.now()}`,
      ...cleanPayload,
      created_at: new Date().toISOString()
    });
    const savedLocal = safeJsonParse(getStorageItem('accessed_local_quizzes'), []);
    const list = Array.isArray(savedLocal) ? savedLocal : [];
    list.unshift(created);
    setStorageItem('accessed_local_quizzes', JSON.stringify(list));
    return created;
  },

  async getQuiz(id) {
    let serverRes = null;
    try {
      serverRes = await request(`/api/quizzes/${encodeURIComponent(id)}`, { headers: getAuthHeaders() });
      if (serverRes.ok) return normalizeQuiz(await serverRes.json());
    } catch {
      // network unavailable
    }

    const localQuizzes = safeJsonParse(getStorageItem('accessed_local_quizzes'), []);
    if (Array.isArray(localQuizzes)) {
      const localMatch = localQuizzes.find(q => String(q.id) === String(id));
      if (localMatch) return normalizeQuiz(localMatch);
    }

    if (serverRes && serverRes.status === 404) {
      throw new Error('Quiz not found.');
    }

    const seedMatch = SEED_QUIZZES.find(q => String(q.id) === String(id));
    if (seedMatch) return normalizeQuiz(seedMatch);
    throw new Error('Quiz not found.');
  },

  async submitQuiz(id, answers) {
    const payloadAnswers = (Array.isArray(answers) ? answers : []).map(a => ({
      question_id: String(a.question_id),
      selected_options: Array.isArray(a.selected_options) ? a.selected_options.map(String) : []
    }));

    let serverRes = null;
    try {
      serverRes = await request(`/api/quizzes/${encodeURIComponent(id)}/attempt`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ quiz_id: String(id), answers: payloadAnswers })
      });
    } catch {
      // network unavailable
    }

    if (serverRes) {
      if (serverRes.ok) {
        return await serverRes.json();
      }
      throw new Error(await parseErrorMessage(serverRes, 'Failed to submit quiz attempt.'));
    }

    const localQuizzes = safeJsonParse(getStorageItem('accessed_local_quizzes'), []);
    const offlinePool = [...(Array.isArray(localQuizzes) ? localQuizzes : []), ...SEED_QUIZZES];
    const targetQuiz = offlinePool.find(q => String(q.id) === String(id));
    if (!targetQuiz) {
      throw new Error('Quiz unavailable for offline grading.');
    }
    return gradeQuizLocally(targetQuiz, payloadAnswers);
  },

  async explainQuizMistake(payload) {
    let serverRes = null;
    try {
      serverRes = await request('/api/quizzes/explain-mistake', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      if (serverRes.ok) return await serverRes.json();
    } catch {
      // offline fallback
    }

    const fallbackText = payload?.explanation
      ? `Key Concept: ${payload.explanation}${payload.correct_answer ? ` (Expected option: ${payload.correct_answer}).` : ''}`
      : 'Review the core principles in the corresponding lesson section before retaking this question.';
    return {
      explanation: fallbackText,
      provider: 'AccessEd Offline Engine'
    };
  },

  async generateQuiz(lessonId) {
    const quizzes = await this.listQuizzes(lessonId, null);
    if (Array.isArray(quizzes) && quizzes.length > 0) {
      return this.getQuiz(quizzes[0].id);
    }
    return normalizeQuiz(SEED_QUIZZES[0]);
  },

  // Assignments
  async getAssignments(courseId = null, teacherId = null) {
    let serverRes = null;
    try {
      const params = new URLSearchParams();
      if (courseId) params.append('course_id', courseId);
      if (teacherId) params.append('teacher_id', teacherId);
      const query = params.toString() ? `?${params.toString()}` : '';

      serverRes = await request(`/api/assignments${query}`, { headers: getAuthHeaders() });
      if (serverRes.ok) {
        const data = await serverRes.json();
        if (Array.isArray(data)) {
          return data.map(normalizeAssignmentRecord);
        }
      }
    } catch (err) {
      console.warn("getAssignments live network note, using fallback:", err);
    }

    if (serverRes && !serverRes.ok && serverRes.status !== 401) {
      throw new Error(await parseErrorMessage(serverRes, 'Failed to fetch assignments.'));
    }

    const savedLocal = safeJsonParse(getStorageItem('accessed_local_assignments'), null);
    let list = (Array.isArray(savedLocal) ? savedLocal : SEED_ASSIGNMENTS).map(normalizeAssignmentRecord);

    if (courseId) {
      list = list.filter(a => String(a.course_id) === String(courseId));
    }
    if (teacherId && teacherId !== 'ALL') {
      list = list.filter(a => String(a.teacher_id) === String(teacherId));
    }
    return list;
  },

  async createAssignment(payload) {
    let serverRes = null;
    try {
      serverRes = await request('/api/assignments', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
    } catch (err) {
      console.warn("createAssignment live network note, using local update:", err);
    }

    if (serverRes) {
      if (serverRes.ok) return normalizeAssignmentRecord(await serverRes.json());
      throw new Error(await parseErrorMessage(serverRes, 'Failed to create assignment.'));
    }

    const currentUser = safeJsonParse(getStorageItem('accessed_auth_user'), null);
    const matchingCourse = SEED_COURSES.find(c => String(c.id) === String(payload.course_id));
    const newAsg = {
      id: `asg-${Date.now()}`,
      course_id: payload.course_id,
      teacher_id: currentUser?.id || matchingCourse?.teacher_id || null,
      course_title: matchingCourse?.title || 'Curriculum Course',
      instructor_name: currentUser?.full_name || matchingCourse?.instructor_name || 'Faculty Educator',
      title: payload.title,
      instructions: payload.instructions,
      max_score: payload.max_score || 100,
      due_date: payload.due_date || new Date(Date.now() + 7 * 86400000).toISOString(),
      status: 'ASSIGNED',
      submission_content: null,
      submission: null,
      score: null,
      feedback: null
    };
    const savedLocal = safeJsonParse(getStorageItem('accessed_local_assignments'), null);
    const list = Array.isArray(savedLocal) ? savedLocal : [...SEED_ASSIGNMENTS];
    list.unshift(newAsg);
    setStorageItem('accessed_local_assignments', JSON.stringify(list));
    return newAsg;
  },

  async updateAssignment(id, payload) {
    let serverRes = null;
    try {
      serverRes = await request(`/api/assignments/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
    } catch {
      // network unavailable
    }

    if (serverRes) {
      if (serverRes.ok) return normalizeAssignmentRecord(await serverRes.json());
      throw new Error(await parseErrorMessage(serverRes, 'Failed to update assignment.'));
    }

    const savedLocal = safeJsonParse(getStorageItem('accessed_local_assignments'), null);
    if (Array.isArray(savedLocal)) {
      const idx = savedLocal.findIndex(a => a.id === id);
      if (idx !== -1) {
        savedLocal[idx] = { ...savedLocal[idx], ...payload };
        setStorageItem('accessed_local_assignments', JSON.stringify(savedLocal));
        return normalizeAssignmentRecord(savedLocal[idx]);
      }
    }
    return { id, ...payload };
  },

  async gradeAssignment(id, { score, feedback, student_id = null }) {
    let serverRes = null;
    try {
      serverRes = await request(`/api/assignments/${encodeURIComponent(id)}/grade`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ score, feedback, ...(student_id ? { student_id } : {}) })
      });
    } catch (err) {
      console.warn("gradeAssignment live network note, using local update:", err);
    }

    if (serverRes) {
      if (serverRes.ok) return normalizeAssignmentRecord(await serverRes.json());
      throw new Error(await parseErrorMessage(serverRes, 'Failed to grade assignment.'));
    }

    const savedLocal = safeJsonParse(getStorageItem('accessed_local_assignments'), null);
    const list = Array.isArray(savedLocal) ? savedLocal : [...SEED_ASSIGNMENTS];
    const idx = list.findIndex(a => a.id === id);
    const updated = idx !== -1 ? { ...list[idx], status: 'GRADED', score, feedback } : { id, status: 'GRADED', score, feedback };
    if (idx !== -1) list[idx] = updated;
    setStorageItem('accessed_local_assignments', JSON.stringify(list));
    return normalizeAssignmentRecord(updated);
  },

  async deleteAssignment(id) {
    let serverRes = null;
    try {
      serverRes = await request(`/api/assignments/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
    } catch {
      // network unavailable
    }

    if (serverRes) {
      if (serverRes.ok) return await serverRes.json();
      throw new Error(await parseErrorMessage(serverRes, 'Failed to delete assignment.'));
    }

    const savedLocal = safeJsonParse(getStorageItem('accessed_local_assignments'), null);
    if (Array.isArray(savedLocal)) {
      const list = savedLocal.filter(a => a.id !== id);
      setStorageItem('accessed_local_assignments', JSON.stringify(list));
    }
    return { success: true };
  },

  async submitAssignment(id, content) {
    let serverRes = null;
    try {
      serverRes = await request(`/api/assignments/${encodeURIComponent(id)}/submit`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ submission_content: content })
      });
    } catch (err) {
      console.warn("submitAssignment live network note, using local update:", err);
    }

    if (serverRes) {
      if (serverRes.ok) return normalizeAssignmentRecord(await serverRes.json());
      throw new Error(await parseErrorMessage(serverRes, 'Failed to submit assignment.'));
    }

    const currentUser = safeJsonParse(getStorageItem('accessed_auth_user'), null);
    const nowIso = new Date().toISOString();
    const savedLocal = safeJsonParse(getStorageItem('accessed_local_assignments'), null);
    const list = Array.isArray(savedLocal) ? savedLocal : [...SEED_ASSIGNMENTS];
    const idx = list.findIndex(a => a.id === id);
    const updated = idx !== -1
      ? {
          ...list[idx],
          status: 'SUBMITTED',
          submission_content: content,
          submission: content,
          submitted_at: nowIso,
          student_name: currentUser?.full_name || 'Student'
        }
      : {
          id,
          title: 'Submitted Assignment',
          status: 'SUBMITTED',
          submission_content: content,
          submission: content,
          submitted_at: nowIso,
          student_name: currentUser?.full_name || 'Student',
          max_score: 100
        };
    if (idx !== -1) list[idx] = updated;
    else list.unshift(updated);
    setStorageItem('accessed_local_assignments', JSON.stringify(list));
    return normalizeAssignmentRecord(updated);
  },

  // Progress & Dashboard
  async getStudentDashboard(teacherId = null) {
    const savedTid = getStorageItem('accessed_selected_teacher_id');
    const effectiveTeacherId = teacherId || savedTid;
    const query = effectiveTeacherId ? `?teacher_id=${encodeURIComponent(effectiveTeacherId)}` : '';

    let liveDash = null;
    try {
      const res = await request(`/api/students/dashboard${query}`, { headers: getAuthHeaders() });
      if (res.ok) {
        liveDash = await res.json();
      }
    } catch (err) {
      console.warn("Backend student dashboard request note:", err);
    }

    if (liveDash) {
      return {
        ...liveDash,
        study_documents: (Array.isArray(liveDash.study_documents) ? liveDash.study_documents : []).map(d => ({
          ...d,
          file_url: resolveApiUrl(d.file_url || `/api/documents/${d.job_id}/file`),
          download_url: resolveApiUrl(d.download_url || `/api/documents/${d.job_id}/download`)
        })),
        upcoming_assignments: (Array.isArray(liveDash.upcoming_assignments) ? liveDash.upcoming_assignments : []).map(normalizeAssignmentRecord)
      };
    }

    // Offline / Seed fallback when backend is unreachable
    const offlineTeachers = SEED_PROFILES.filter(p => (p.role || '').toUpperCase() === 'TEACHER').map(t => ({
      id: t.id,
      full_name: t.full_name,
      email: t.email,
      organization: t.organization,
      courses_count: SEED_COURSES.filter(c => String(c.teacher_id) === String(t.id)).length
    }));

    const activeTid = effectiveTeacherId || offlineTeachers[0]?.id;
    const assignedTeacher = offlineTeachers.find(t => String(t.id) === String(activeTid)) || offlineTeachers[0] || null;
    const educatorCourses = assignedTeacher
      ? SEED_COURSES.filter(c => String(c.teacher_id) === String(assignedTeacher.id))
      : [];

    const firstCourse = educatorCourses[0] || null;
    const firstLesson = firstCourse?.modules?.[0]?.lessons?.[0] || null;
    const continueLearning = firstCourse && firstLesson
      ? {
          has_content: true,
          course_title: firstCourse.title,
          course_slug: firstCourse.slug,
          lesson_title: firstLesson.title,
          lesson_slug: firstLesson.slug,
          estimated_minutes: firstLesson.estimated_minutes || 15,
          progress_percentage: 0
        }
      : null;

    let studyDocuments = [];
    try {
      studyDocuments = await this.getStudyDocuments(assignedTeacher?.id || null);
    } catch {
      studyDocuments = [];
    }

    let upcomingAssignments = [];
    try {
      const asgs = await this.getAssignments(null, assignedTeacher?.id || null);
      upcomingAssignments = asgs.filter(a => a.status === 'ASSIGNED');
    } catch {
      upcomingAssignments = [];
    }

    const totalLessons = educatorCourses.reduce(
      (sum, c) => sum + (c.modules || []).reduce((mSum, m) => mSum + (m.lessons?.length || 0), 0),
      0
    );

    const localNotes = safeJsonParse(getStorageItem('accessed_local_notes'), []);
    const localBookmarks = safeJsonParse(getStorageItem('accessed_local_bookmarks'), []);
    const currentUser = safeJsonParse(getStorageItem('accessed_auth_user'), null);
    return {
      student: currentUser || { full_name: 'Student', email: '' },
      assigned_teacher: assignedTeacher,
      instructors: offlineTeachers,
      continue_learning: continueLearning,
      upcoming_assignments: upcomingAssignments,
      study_documents: studyDocuments,
      courses_count: educatorCourses.length,
      recent_notes: Array.isArray(localNotes) ? localNotes.slice(0, 5) : [],
      bookmarks: Array.isArray(localBookmarks) ? localBookmarks.slice(0, 5) : [],
      overall_progress: { completed_lessons: 0, total_lessons: totalLessons, percentage: 0 }
    };
  },

  async selectTeacher(teacherId) {
    setStorageItem('accessed_selected_teacher_id', teacherId);
    const res = await request('/api/students/select-teacher', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ teacher_id: teacherId })
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Failed to update selected educator.'));
    }
    return res.json();
  },

  async getTeachers() {
    const knownTeachers = SEED_PROFILES.filter(p => (p.role || '').toUpperCase() === 'TEACHER').map(t => ({
      id: t.id,
      full_name: t.full_name,
      email: t.email,
      organization: t.organization,
      courses_count: SEED_COURSES.filter(c => String(c.teacher_id) === String(t.id)).length
    }));

    try {
      const res = await request('/api/teachers/list');
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list) && list.length > 0) return list;
      }
    } catch (err) {
      console.warn("Remote teachers list note:", err);
    }

    return knownTeachers;
  },

  async getProgress() {
    const res = await request('/api/progress', { headers: getAuthHeaders() });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to load learning progress'));
    return res.json();
  },

  // Teacher Endpoints
  async getTeacherDashboard() {
    const res = await request('/api/teachers/dashboard', { headers: getAuthHeaders() });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to load teacher dashboard'));
    return res.json();
  },

  async getClasses() {
    const res = await request('/api/teachers/classes', { headers: getAuthHeaders() });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to load classes'));
    return res.json();
  },

  async createClass(data) {
    const res = await request('/api/teachers/classes', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to create class cohort'));
    return res.json();
  },

  async getDocumentJobs(teacherId = null) {
    const currentUser = safeJsonParse(getStorageItem('accessed_auth_user'), null);
    const effectiveTeacherId = teacherId || (currentUser?.role?.toUpperCase() === 'TEACHER' ? currentUser.id : null);

    let list = [];
    try {
      const query = effectiveTeacherId ? `?teacher_id=${encodeURIComponent(effectiveTeacherId)}` : '';
      const res = await request(`/api/documents${query}`, { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          list = data;
        }
      }
    } catch (err) {
      console.warn("getDocumentJobs remote note:", err);
    }

    list = (Array.isArray(list) ? list : []).map(d => ({
      ...d,
      file_url: resolveApiUrl(d.file_url || `/api/documents/${d.job_id}/file`),
      download_url: resolveApiUrl(d.download_url || `/api/documents/${d.job_id}/download`),
      markdown_preview: (d.markdown_preview || d.extracted_markdown || '').replace(/#{1,6}\s*/g, '').replace(/\s+/g, ' ').trim().slice(0, 260) + '...'
    }));

    if (effectiveTeacherId) {
      return list.filter(d => String(d.teacher_id) === String(effectiveTeacherId));
    }
    return list;
  },

  async getStudyDocuments(teacherId = null) {
    let result = [];
    let backendSucceeded = false;
    try {
      const query = (teacherId && teacherId !== 'ALL') ? `?teacher_id=${encodeURIComponent(teacherId)}` : '';
      const res = await request(`/api/documents${query}`, { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          result = data;
          backendSucceeded = true;
        }
      }
    } catch (err) {
      console.warn("Remote documents endpoint note:", err);
    }

    result = (Array.isArray(result) ? result : []).map(d => ({
      ...d,
      file_url: resolveApiUrl(d.file_url || `/api/documents/${d.job_id}/file`),
      download_url: resolveApiUrl(d.download_url || `/api/documents/${d.job_id}/download`),
      markdown_preview: (d.markdown_preview || d.extracted_markdown || '').replace(/#{1,6}\s*/g, '').replace(/\s+/g, ' ').trim().slice(0, 260) + '...',
      concepts_detected: Array.isArray(d.concepts_detected)
        ? d.concepts_detected.map(c => typeof c === 'object' && c !== null ? (c.term || c.name || c.title || c.definition || '') : String(c)).filter(Boolean)
        : ['Curriculum Study Guide']
    }));

    if (!backendSucceeded && result.length === 0) {
      result = SEED_STUDY_DOCS;
    }

    if (teacherId && teacherId !== 'ALL') {
      return result.filter(d => String(d.teacher_id) === String(teacherId));
    }
    return result;
  },

  async uploadDocument(file, courseId = null) {
    const formData = new FormData();
    formData.append('file', file);
    if (courseId) formData.append('course_id', courseId);

    const res = await request('/api/documents/upload', {
      method: 'POST',
      headers: getAuthHeaders(true),
      body: formData
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Document upload failed. Please check file format, size, and connection.'));
    }
    const job = await res.json();
    return {
      ...job,
      file_url: resolveApiUrl(job.file_url || `/api/documents/${job.job_id}/file`),
      download_url: resolveApiUrl(job.download_url || `/api/documents/${job.job_id}/download`)
    };
  },

  async reviewDocument(jobId, updates) {
    const res = await request(`/api/documents/${encodeURIComponent(jobId)}/review`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(updates)
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Failed to save document review.'));
    }
    const job = await res.json();
    return {
      ...job,
      file_url: resolveApiUrl(job.file_url || `/api/documents/${job.job_id}/file`),
      download_url: resolveApiUrl(job.download_url || `/api/documents/${job.job_id}/download`)
    };
  },

  async publishDocument(jobId, courseId = null) {
    const query = courseId ? `?course_id=${encodeURIComponent(courseId)}` : '';
    const res = await request(`/api/documents/${encodeURIComponent(jobId)}/publish${query}`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to publish document'));
    return res.json();
  },

  async deleteDocument(jobId) {
    const res = await request(`/api/documents/${encodeURIComponent(jobId)}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to delete document'));
    return res.json();
  },

  // Accessibility Preferences
  async getPreferences() {
    const res = await request('/api/accessibility/preferences', { headers: getAuthHeaders() });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to fetch preferences'));
    return res.json();
  },

  async updatePreferences(updates) {
    const res = await request('/api/accessibility/preferences', {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(updates)
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to update preferences'));
    return res.json();
  },

  // Bookmarks, Notes, Revision & Contact (M-12)
  async createBookmark({ lesson_id, lesson_title = '', section = null }) {
    try {
      const res = await request('/api/progress/bookmarks', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ lesson_id, lesson_title, section })
      });
      if (res.ok) return res.json();
      if (res.status >= 400 && res.status < 500 && res.status !== 401) {
        throw new Error(await parseErrorMessage(res, 'Failed to save bookmark.'));
      }
    } catch (err) {
      if (err?.message && err.message !== 'All backend hosts are currently unreachable.') throw err;
    }

    const existing = safeJsonParse(getStorageItem('accessed_local_bookmarks'), []);
    const list = Array.isArray(existing) ? existing : [];
    const found = list.find(b => String(b.lesson_id) === String(lesson_id));
    if (found) return { ...found, localOnly: true };
    const created = {
      id: `bm-${Date.now()}`,
      lesson_id,
      lesson_title,
      section,
      created_at: new Date().toISOString(),
      localOnly: true
    };
    list.unshift(created);
    setStorageItem('accessed_local_bookmarks', JSON.stringify(list));
    return created;
  },

  async deleteBookmark(idOrLessonId) {
    try {
      const res = await request(`/api/progress/bookmarks/${encodeURIComponent(idOrLessonId)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      if (res.ok) return res.json();
    } catch {
      // offline fallback
    }
    const existing = safeJsonParse(getStorageItem('accessed_local_bookmarks'), []);
    if (Array.isArray(existing)) {
      const filtered = existing.filter(
        b => String(b.id) !== String(idOrLessonId) && String(b.lesson_id) !== String(idOrLessonId)
      );
      setStorageItem('accessed_local_bookmarks', JSON.stringify(filtered));
    }
    return { status: 'deleted', id: idOrLessonId, localOnly: true };
  },

  async createNote({ lesson_id, lesson_title = '', content }) {
    try {
      const res = await request('/api/progress/notes', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ lesson_id, lesson_title, content })
      });
      if (res.ok) return res.json();
      if (res.status >= 400 && res.status < 500 && res.status !== 401) {
        throw new Error(await parseErrorMessage(res, 'Failed to save learning note.'));
      }
    } catch (err) {
      if (err?.message && err.message !== 'All backend hosts are currently unreachable.') throw err;
    }
    const existing = safeJsonParse(getStorageItem('accessed_local_notes'), []);
    const list = Array.isArray(existing) ? existing : [];
    const created = {
      id: `note-${Date.now()}`,
      lesson_id,
      lesson_title,
      content,
      created_at: new Date().toISOString(),
      localOnly: true
    };
    list.unshift(created);
    setStorageItem('accessed_local_notes', JSON.stringify(list));
    return created;
  },

  async createRevisionItem({ course_title = '', topic, reason, recommended_action }) {
    const res = await request('/api/progress/revision', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ course_title, topic, reason, recommended_action })
    });
    if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to add revision item.'));
    return res.json();
  },

  async toggleRevisionItem(itemId) {
    try {
      const res = await request(`/api/progress/revision/${encodeURIComponent(itemId)}/toggle`, {
        method: 'POST',
        headers: getAuthHeaders()
      });
      if (res.ok) return res.json();
      if (res.status >= 400 && res.status < 500 && res.status !== 401) {
        throw new Error(await parseErrorMessage(res, 'Failed to update revision status.'));
      }
    } catch (err) {
      if (err?.message && err.message !== 'All backend hosts are currently unreachable.') throw err;
    }
    return { id: itemId, toggled: true, localOnly: true };
  },

  async submitContact({ name, email, role, message }) {
    const res = await request('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, role, message })
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, 'Unable to send message right now.'));
    }
    return res.json();
  }
};
