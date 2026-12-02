import React, { useState, useEffect } from 'react';
import { AudioPlayer } from '../../components/ui/AudioPlayer';
import { api } from '../../services/api';
import { useAuth } from '../../features/auth/AuthContext';
import { cleanSpokenText, StructuredContentRenderer } from '../../components/common/StructuredContentRenderer';

const FALLBACK_LESSON = {
  id: 'sample-preview',
  title: 'Variables, Data Types and Memory References',
  content:
    'In Python, variables are symbolic names that act as references (pointers) to objects residing in memory. Unlike statically typed languages where a variable is an allocated box of fixed byte width, a Python variable is simply a pointer tag bound to a heap-allocated object.\n\n```python\nx = 42\ny = x\n# y points to the exact same memory id as x\n```',
  simplified_content:
    '• A variable is like a sticky name tag on a box.\n• When you write x = 42, Python puts the tag "x" on the number 42.\n• If two tags are on the same list, changing one changes both!',
  transcript:
    'Welcome to Variables, Data Types, and Memory References. In this lesson, we explore how Python handles object references in memory.',
};

export function TeacherAccessibilityPreview() {
  const { user } = useAuth();
  const [activeMode, setActiveMode] = useState('normal');
  const [lessons, setLessons] = useState([FALLBACK_LESSON]);
  const [selectedLessonId, setSelectedLessonId] = useState(FALLBACK_LESSON.id);
  const [loadingLessons, setLoadingLessons] = useState(true);

  useEffect(() => {
    let active = true;
    const loadLessons = async () => {
      try {
        const courseList = await api.getCourses(user?.id);
        const targetCourses = Array.isArray(courseList) ? courseList.slice(0, 6) : [];
        const details = await Promise.all(
          targetCourses.map((c) => api.getCourse(c.id).catch(() => null))
        );
        const hydrated = details
          .filter(Boolean)
          .flatMap((course) =>
            (course.modules || []).flatMap((mod) =>
              (mod.lessons || []).map((lesson) => ({
                ...lesson,
                courseTitle: course.title,
              }))
            )
          );
        if (active && hydrated.length > 0) {
          setLessons(hydrated);
          setSelectedLessonId(String(hydrated[0].id));
        }
      } catch {
        // Keep fallback sample lesson on failure
      } finally {
        if (active) setLoadingLessons(false);
      }
    };
    loadLessons();
    return () => {
      active = false;
    };
  }, [user?.id]);

  const previewLesson =
    lessons.find((l) => String(l.id) === String(selectedLessonId)) || FALLBACK_LESSON;
  const lessonTitle = previewLesson.title || FALLBACK_LESSON.title;
  const lessonContent = previewLesson.content || FALLBACK_LESSON.content;
  const simplifiedText =
    previewLesson.simplified_content ||
    previewLesson.key_takeaways ||
    cleanSpokenText(lessonContent, 420);
  const spokenTranscript =
    previewLesson.transcript || cleanSpokenText(lessonContent, 600);
  const plainSnippet = cleanSpokenText(lessonContent, 180);

  const modes = [
    { id: 'normal', label: 'Standard Dark', desc: 'Default layout' },
    { id: 'lightmode', label: 'Light Mode', desc: 'Daytime clean contrast' },
    { id: 'screenreader', label: 'Screen Reader Tree', desc: 'ARIA landmarks & labels' },
    { id: 'largetext', label: 'Large Text (150%)', desc: 'Scaled typography' },
    { id: 'highcontrast', label: 'High Contrast (WCAG AAA)', desc: '7:1 luminance ratio' },
    { id: 'focusmode', label: 'Distraction-Free Focus', desc: 'Periphery dimmed' },
    { id: 'audio', label: 'Audio & Transcripts', desc: 'Neural TTS readout' },
    { id: 'simplified', label: 'Cognitive Simplified', desc: 'Plain language view' }
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-8 font-sans">
      <div className="space-y-4 border-b border-slate-800 pb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-2">
          <span className="text-2xs font-mono text-amber-400 font-bold uppercase tracking-wider">
            Curriculum Quality Assurance
          </span>
          <h1 className="text-3xl font-extrabold text-white">
            Teacher Accessibility Previewer
          </h1>
          <p className="text-xs text-slate-400">
            Test-drive how your curriculum renders across 8 distinct sensory and cognitive configurations before publishing.
          </p>
        </div>

        <div className="space-y-1 min-w-[260px]">
          <label htmlFor="preview-lesson-select" className="block text-2xs font-mono uppercase text-slate-400 font-semibold">
            Preview Target Lesson {loadingLessons ? '(Loading...)' : ''}
          </label>
          <select
            id="preview-lesson-select"
            value={selectedLessonId}
            onChange={(e) => setSelectedLessonId(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-xl bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400"
          >
            {lessons.map((l) => (
              <option key={l.id} value={l.id}>
                {l.courseTitle ? `${l.courseTitle} — ` : ''}{l.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="flex flex-wrap gap-2">
        {modes.map(m => (
          <button
            key={m.id}
            type="button"
            onClick={() => setActiveMode(m.id)}
            className={`px-4 py-2.5 rounded-xl text-xs font-semibold border transition-all ${
              activeMode === m.id
                ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-md font-bold'
                : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Simulated Device / Viewport Container */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8 space-y-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4 text-xs font-mono text-slate-400">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
            <span>Simulating Mode: <strong className="text-white uppercase">{activeMode}</strong></span>
          </div>
          <span className="text-emerald-400 font-semibold">WCAG 2.2 Compliant</span>
        </div>

        {/* Dynamic Simulation Content */}
        <div className="min-h-[300px]">
          {activeMode === 'normal' && (
            <div className="space-y-4">
              <h2 className="text-2xl font-bold text-white">{lessonTitle}</h2>
              <StructuredContentRenderer content={lessonContent} />
            </div>
          )}

          {activeMode === 'lightmode' && (
            <div className="light-mode space-y-4 p-6 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 shadow-sm">
              <span className="text-2xs font-mono uppercase text-indigo-600 font-bold">Light Mode Simulation (Clean Daytime Contrast)</span>
              <h2 className="text-2xl font-bold text-slate-950">{lessonTitle}</h2>
              <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                {plainSnippet}
              </div>
            </div>
          )}

          {activeMode === 'screenreader' && (
            <div className="space-y-3 font-mono text-xs">
              <div className="text-sky-400 font-bold uppercase tracking-wider">Screen Reader Semantic Tree</div>
              <div className="p-4 bg-slate-950 border border-slate-850 rounded-xl space-y-2 text-slate-300">
                <div>[ROLE: main, ACCESSIBLE NAME: &quot;{lessonTitle}&quot;]</div>
                <div className="pl-4">[HEADING 1]: &quot;{lessonTitle}&quot;</div>
                <div className="pl-4">[PARAGRAPH]: &quot;{plainSnippet}...&quot;</div>
                <div className="pl-4">[STATUS REGION, ARIA-LIVE: &quot;polite&quot;]: &quot;End of lesson preview.&quot;</div>
              </div>
            </div>
          )}

          {activeMode === 'largetext' && (
            <div className="space-y-6 text-lg sm:text-xl leading-relaxed text-slate-100">
              <h2 className="text-3xl font-extrabold text-white">{lessonTitle}</h2>
              <p className="whitespace-pre-wrap">{plainSnippet}</p>
            </div>
          )}

          {activeMode === 'highcontrast' && (
            <div className="p-6 bg-black border-4 border-yellow-300 rounded-xl text-white space-y-4 font-mono">
              <div className="text-xs text-yellow-300 font-bold uppercase">WCAG AAA Contrast Active</div>
              <h2 className="text-2xl font-bold text-yellow-300">{lessonTitle}</h2>
              <p className="text-sm text-white leading-relaxed">{plainSnippet}</p>
              <div className="p-3 border-2 border-yellow-300 text-yellow-300 text-xs">
                Verified High Contrast Token // Monochrome Borders Enforced
              </div>
            </div>
          )}

          {activeMode === 'focusmode' && (
            <div className="max-w-xl mx-auto p-6 bg-slate-950 border border-slate-700 rounded-xl space-y-4 text-center">
              <span className="text-2xs font-mono uppercase text-sky-400 font-bold">Focus Mode Active</span>
              <h2 className="text-xl font-bold text-white">{lessonTitle}</h2>
              <p className="text-sm text-slate-200 leading-relaxed">{plainSnippet}</p>
            </div>
          )}

          {activeMode === 'audio' && (
            <div className="space-y-4">
              <AudioPlayer
                title={`${lessonTitle} (Neural Voice)`}
                voiceName="Neural Speech / Human Narration"
                transcript={spokenTranscript}
              />
            </div>
          )}

          {activeMode === 'simplified' && (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-white">{lessonTitle} (Plain Language)</h2>
              <div className="text-sm text-slate-300 whitespace-pre-wrap leading-relaxed">
                {simplifiedText}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
