import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { useAuth } from '../../features/auth/AuthContext';
import { useToast } from '../../components/common/ToastContext';
import { useAuditoryOrientation } from '../../features/accessibility/AuditoryOrientationContext';
import { SymbolIcon } from '../../components/ui/SymbolIcon';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { StructuredContentRenderer } from '../../components/common/StructuredContentRenderer';
import {
  Save,
  BookOpen,
  Clock,
  CheckCircle2,
  AlertCircle,
  Plus,
  Eye,
  Edit3
} from 'lucide-react';

export function LessonBuilderPage() {
  const { user } = useAuth();
  const toast = useToast();
  const { announce, updateOrientation } = useAuditoryOrientation();

  const [courses, setCourses] = useState([]);
  const [modules, setModules] = useState([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [selectedModuleId, setSelectedModuleId] = useState('');
  const [loadingCurriculum, setLoadingCurriculum] = useState(true);

  const [title, setTitle] = useState('Dynamic Memory Allocation & Garbage Collection');
  const [summary, setSummary] = useState('Explains reference counting and generational garbage collection in Python.');
  const [estimatedMinutes, setEstimatedMinutes] = useState(15);
  const [content, setContent] = useState(
    '# Dynamic Memory Allocation & Garbage Collection\n\n' +
    'Python manages memory automatically using reference counting combined with a generational cycle detector.\n\n' +
    '### Reference Counting Mechanism\n' +
    'Every object maintains an ob_refcnt counter. When a reference is dropped to zero, memory is immediately deallocated.'
  );
  const [aiDraft, setAiDraft] = useState('');
  const [loadingAi, setLoadingAi] = useState(false);
  const [contentViewMode, setContentViewMode] = useState('edit'); // 'edit' | 'preview'
  const [savingLesson, setSavingLesson] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState(null);

  // Quick-Create Course modal state
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [newCourseTitle, setNewCourseTitle] = useState('');
  const [newCourseCategory, setNewCourseCategory] = useState('Computer Science');
  const [newCourseLevel, setNewCourseLevel] = useState('Beginner');
  const [newCourseDescription, setNewCourseDescription] = useState('');
  const [newCourseModuleTitle, setNewCourseModuleTitle] = useState('Module 1: Core Foundations');
  const [newCoursePublish, setNewCoursePublish] = useState(true);

  // Quick-Create Module modal state
  const [moduleModalOpen, setModuleModalOpen] = useState(false);
  const [creatingModule, setCreatingModule] = useState(false);
  const [newModuleTitle, setNewModuleTitle] = useState('');

  useEffect(() => {
    updateOrientation({
      location: 'Lesson Builder & AI Co-pilot',
      section: 'Curriculum Authoring',
      actions: ['Select target course & module', 'Edit lesson markdown', 'Generate AI draft', 'Publish lesson']
    });
  }, [updateOrientation]);

  useEffect(() => {
    let active = true;
    const loadCourses = async () => {
      setLoadingCurriculum(true);
      try {
        const list = await api.getCourses(user?.id || null);
        if (!active) return;
        const safeList = Array.isArray(list) ? list : [];
        setCourses(safeList);
        if (safeList.length > 0) {
          setSelectedCourseId((prev) => prev || String(safeList[0].id));
        }
      } catch (err) {
        if (active) {
          console.warn('Unable to load teacher courses in LessonBuilderPage:', err);
        }
      } finally {
        if (active) setLoadingCurriculum(false);
      }
    };
    loadCourses();
    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    const loadModules = async () => {
      if (!selectedCourseId) {
        setModules([]);
        setSelectedModuleId('');
        return;
      }
      try {
        const detail = await api.getCourse(selectedCourseId);
        if (!active) return;
        const mods = Array.isArray(detail?.modules) ? detail.modules : [];
        setModules(mods);
        setSelectedModuleId(mods[0]?.id ? String(mods[0].id) : '');
      } catch (err) {
        if (active) {
          console.warn('Unable to load modules for selected course:', err);
          setModules([]);
          setSelectedModuleId('');
        }
      }
    };
    loadModules();
    return () => {
      active = false;
    };
  }, [selectedCourseId]);

  const handleAiAction = async (actionType) => {
    setLoadingAi(true);
    announce(`Requesting Teacher AI assistance: ${actionType}.`, 'polite');
    try {
      const res = await api.aiTeacherAssist(
        `Perform task: ${actionType} on this lesson content:`,
        content
      );
      setAiDraft(res?.content || '');
      announce('AI Co-pilot generated draft for your review.', 'polite');
    } catch (err) {
      toast.error(err?.message || 'Teacher AI assistant unavailable.');
      announce('Teacher AI assistant unavailable.', 'assertive');
    } finally {
      setLoadingAi(false);
    }
  };

  const handleAcceptAiDraft = () => {
    setContent(aiDraft);
    setAiDraft('');
    setContentViewMode('preview');
    announce('AI draft applied to lesson and switched to formatted preview.', 'polite');
  };

  const handleCreateCourse = async (e) => {
    e.preventDefault();
    if (!newCourseTitle.trim()) {
      toast.error('Please enter a course title.');
      return;
    }
    setCreatingCourse(true);
    try {
      const created = await api.createCourse({
        title: newCourseTitle.trim(),
        description: newCourseDescription.trim() || `Accessible curriculum for ${newCourseTitle.trim()}.`,
        category: newCourseCategory,
        difficulty_level: newCourseLevel,
        is_published: newCoursePublish,
        default_module_title: newCourseModuleTitle.trim() || 'Module 1: Core Foundations'
      });
      setCourses((prev) => [created, ...prev]);
      setSelectedCourseId(String(created.id));
      const mods = Array.isArray(created.modules) ? created.modules : [];
      setModules(mods);
      setSelectedModuleId(mods[0]?.id ? String(mods[0].id) : '');
      setCourseModalOpen(false);
      setNewCourseTitle('');
      setNewCourseDescription('');
      setSaveError(null);
      toast.success(`Course "${created.title}" created${created.is_published ? ' & published' : ''}!`);
      announce(`Course ${created.title} created with Module 1 ready.`, 'polite');
    } catch (err) {
      toast.error(err?.message || 'Failed to create course.');
    } finally {
      setCreatingCourse(false);
    }
  };

  const handleCreateModule = async (e) => {
    e.preventDefault();
    if (!selectedCourseId || !newModuleTitle.trim()) {
      toast.error('Please enter a module title.');
      return;
    }
    setCreatingModule(true);
    try {
      const created = await api.createModule(selectedCourseId, { title: newModuleTitle.trim() });
      setModules((prev) => [...prev, created]);
      setSelectedModuleId(String(created.id));
      setModuleModalOpen(false);
      setNewModuleTitle('');
      setSaveError(null);
      toast.success(`Module "${created.title}" added!`);
    } catch (err) {
      toast.error(err?.message || 'Failed to add module.');
    } finally {
      setCreatingModule(false);
    }
  };

  const handleSaveLesson = async () => {
    setSaveError(null);
    if (!selectedModuleId) {
      const msg = 'Please select a target course and module before publishing.';
      setSaveError(msg);
      toast.error(msg);
      announce(msg, 'assertive');
      return;
    }
    if (!title.trim() || !content.trim()) {
      const msg = 'Lesson title and markdown content are required.';
      setSaveError(msg);
      toast.error(msg);
      announce(msg, 'assertive');
      return;
    }

    const baseSlug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'lesson';
    const uniqueSlug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;

    setSavingLesson(true);
    try {
      await api.createLesson({
        course_id: selectedCourseId || null,
        module_id: selectedModuleId,
        title: title.trim(),
        slug: uniqueSlug,
        content_raw: content,
        content_simplified: content,
        summary: summary.trim() || title.trim(),
        estimated_minutes: Math.max(5, Math.min(240, Number(estimatedMinutes) || 15)),
        is_published: true
      });
      const activeCourse = courses.find((c) => String(c.id) === String(selectedCourseId));
      if (activeCourse && !activeCourse.is_published) {
        try {
          const updatedCourse = await api.updateCourse(selectedCourseId, { is_published: true });
          setCourses((prev) => prev.map((c) => (String(c.id) === String(selectedCourseId) ? { ...c, ...updatedCourse } : c)));
        } catch {
          // Keep lesson published even if course update is unavailable offline
        }
      }
      setSavedSuccess(true);
      toast.success('Lesson saved and published to live course!');
      announce('Lesson curriculum saved and published.', 'polite');
      setTimeout(() => setSavedSuccess(false), 3500);
    } catch (err) {
      const msg = err?.message || 'Failed to save lesson to backend.';
      setSaveError(msg);
      toast.error(msg);
      announce('Failed to publish lesson.', 'assertive');
    } finally {
      setSavingLesson(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-slate-800 gap-4">
        <div>
          <span className="text-2xs font-mono text-amber-400 font-bold uppercase tracking-wider">
            Curriculum Authoring
          </span>
          <h1 className="text-3xl font-extrabold text-white">Lesson Builder & AI Co-pilot</h1>
          <p className="text-xs text-slate-400">
            Author rich accessible markdown lessons with assistive AI scaffolding and mandatory review gates.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="accent"
            size="sm"
            onClick={handleSaveLesson}
            loading={savingLesson}
            disabled={loadingCurriculum || !selectedModuleId}
            icon={savedSuccess ? CheckCircle2 : Save}
          >
            {savedSuccess ? 'Saved & Published' : 'Publish Lesson'}
          </Button>
        </div>
      </div>

      {saveError && (
        <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-700/70 text-rose-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{saveError}</span>
        </div>
      )}

      {!loadingCurriculum && courses.length === 0 && (
        <div className="p-4 rounded-2xl bg-amber-950/25 border border-amber-600/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-amber-300">Create your first course to unlock publishing</div>
            <p className="text-xs text-slate-300">
              Your instructor workspace has no courses yet. Creating a course automatically adds Module 1 so you can publish lessons immediately.
            </p>
          </div>
          <Button variant="accent" size="sm" icon={Plus} onClick={() => setCourseModalOpen(true)} className="shrink-0">
            Create Course Now
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Lesson Editor */}
        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="builder-course" className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <BookOpen className="w-3.5 h-3.5 text-amber-400" />
                  <span>Target Course</span>
                </label>
                <button
                  type="button"
                  onClick={() => setCourseModalOpen(true)}
                  className="text-2xs font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  New Course
                </button>
              </div>
              <select
                id="builder-course"
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                disabled={loadingCurriculum || courses.length === 0}
                className="w-full p-2.5 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                {courses.length === 0 ? (
                  <option value="">{loadingCurriculum ? 'Loading courses...' : 'No courses available'}</option>
                ) : (
                  courses.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.title}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="builder-module" className="block text-xs font-semibold text-slate-200">
                  Target Module
                </label>
                <button
                  type="button"
                  onClick={() => setModuleModalOpen(true)}
                  disabled={!selectedCourseId}
                  className="text-2xs font-semibold text-amber-400 hover:text-amber-300 disabled:opacity-40 flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Plus className="w-3 h-3" />
                  New Module
                </button>
              </div>
              <select
                id="builder-module"
                value={selectedModuleId}
                onChange={(e) => setSelectedModuleId(e.target.value)}
                disabled={modules.length === 0}
                className="w-full p-2.5 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                {modules.length === 0 ? (
                  <option value="">No modules found in selected course</option>
                ) : (
                  modules.map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      {m.title}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="builder-title" className="block text-xs font-semibold text-slate-200">
              Lesson Title
            </label>
            <input
              id="builder-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full p-3 bg-slate-900 border border-slate-700 rounded-xl text-white font-bold text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="sm:col-span-3 space-y-1.5">
              <label htmlFor="builder-summary" className="block text-xs font-semibold text-slate-200">
                Accessible Summary
              </label>
              <input
                id="builder-summary"
                type="text"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Brief learning objective summary..."
                className="w-full p-2.5 bg-slate-900 border border-slate-700 rounded-xl text-slate-200 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="builder-minutes" className="flex items-center gap-1 text-xs font-semibold text-slate-200">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>Minutes</span>
              </label>
              <input
                id="builder-minutes"
                type="number"
                min="5"
                max="240"
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(e.target.value)}
                className="w-full p-2.5 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="builder-content" className="block text-xs font-semibold text-slate-200">
                Lesson Content
              </label>
              <div className="inline-flex rounded-lg bg-slate-900 border border-slate-800 p-0.5 text-2xs">
                <button
                  type="button"
                  onClick={() => setContentViewMode('edit')}
                  className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                    contentViewMode === 'edit' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Edit3 className="w-3 h-3" />
                  Edit Text
                </button>
                <button
                  type="button"
                  onClick={() => setContentViewMode('preview')}
                  className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                    contentViewMode === 'preview' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  Clean Preview
                </button>
              </div>
            </div>

            {contentViewMode === 'edit' ? (
              <textarea
                id="builder-content"
                rows={16}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className="w-full p-4 bg-slate-950 border border-slate-700 rounded-2xl text-slate-100 font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 leading-relaxed"
              />
            ) : (
              <div className="p-5 bg-slate-950 border border-slate-700 rounded-2xl max-h-[420px] overflow-y-auto">
                <StructuredContentRenderer rawContent={content} />
              </div>
            )}
          </div>
        </div>

        {/* Right: Teacher AI Assistive Toolkit */}
        <div className="lg:col-span-5 space-y-4">
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-800">
              <div className="p-1.5 bg-amber-500/20 text-amber-400 rounded-lg">
                <SymbolIcon name="ai" className="w-4 h-4" />
              </div>
              <h2 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                Teacher AI Co-pilot
              </h2>
            </div>

            <p className="text-xs text-slate-400">
              Generate pedagogical variations. All drafts require your review before applying.
            </p>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => handleAiAction('improve_explanation')}
                disabled={loadingAi}
                className="p-2.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-200 border border-slate-800 text-left transition-colors"
              >
                ✨ Improve Clarity
              </button>
              <button
                type="button"
                onClick={() => handleAiAction('simplify_content')}
                disabled={loadingAi}
                className="p-2.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-200 border border-slate-800 text-left transition-colors"
              >
                🔍 Simplify Cognitively
              </button>
              <button
                type="button"
                onClick={() => handleAiAction('generate_quiz_questions')}
                disabled={loadingAi}
                className="p-2.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-200 border border-slate-800 text-left transition-colors"
              >
                📝 Generate Quiz
              </button>
              <button
                type="button"
                onClick={() => handleAiAction('audit_accessibility')}
                disabled={loadingAi}
                className="p-2.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-200 border border-slate-800 text-left transition-colors"
              >
                ♿ A11y Audit
              </button>
            </div>

            {loadingAi && (
              <div className="text-xs text-amber-400 animate-pulse p-2 flex items-center gap-2">
                <SymbolIcon name="processing" className="w-4 h-4" />
                <span>AI Co-pilot generating pedagogical draft...</span>
              </div>
            )}

            {/* AI Review Gate */}
            {aiDraft && (
              <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-700/60 space-y-3">
                <div className="flex items-center justify-between text-2xs font-bold text-amber-300 uppercase font-mono">
                  <span>AI Draft for Review</span>
                  <Badge variant="warning">Awaiting Approval</Badge>
                </div>
                <div className="max-h-72 overflow-y-auto p-3.5 bg-slate-950 rounded-lg border border-slate-800">
                  <StructuredContentRenderer rawContent={aiDraft} isCompact />
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <Button variant="ghost" size="sm" onClick={() => setAiDraft('')}>
                    Discard
                  </Button>
                  <Button variant="accent" size="sm" onClick={handleAcceptAiDraft}>
                    Accept &amp; Preview
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Create Course Modal */}
      <Modal isOpen={courseModalOpen} onClose={() => setCourseModalOpen(false)} title="Create New Course">
        <form onSubmit={handleCreateCourse} className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <label htmlFor="lb-course-title" className="block font-bold text-slate-200">
              Course Title *
            </label>
            <input
              id="lb-course-title"
              type="text"
              required
              value={newCourseTitle}
              onChange={(e) => setNewCourseTitle(e.target.value)}
              placeholder="e.g. Applied Artificial Intelligence & RAG Systems"
              className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-lg text-slate-100 focus:ring-2 focus:ring-amber-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="lb-course-category" className="block font-bold text-slate-200">
                Subject Category
              </label>
              <input
                id="lb-course-category"
                type="text"
                value={newCourseCategory}
                onChange={(e) => setNewCourseCategory(e.target.value)}
                className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-lg text-slate-100 focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="lb-course-level" className="block font-bold text-slate-200">
                Difficulty Level
              </label>
              <select
                id="lb-course-level"
                value={newCourseLevel}
                onChange={(e) => setNewCourseLevel(e.target.value)}
                className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-lg text-slate-100 focus:ring-2 focus:ring-amber-500 focus:outline-none"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="lb-course-module" className="block font-bold text-slate-200">
              First Module Title
            </label>
            <input
              id="lb-course-module"
              type="text"
              value={newCourseModuleTitle}
              onChange={(e) => setNewCourseModuleTitle(e.target.value)}
              className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-lg text-slate-100 focus:ring-2 focus:ring-amber-500 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="lb-course-desc" className="block font-bold text-slate-200">
              Course Description
            </label>
            <textarea
              id="lb-course-desc"
              rows={3}
              value={newCourseDescription}
              onChange={(e) => setNewCourseDescription(e.target.value)}
              placeholder="Briefly describe what learners will master..."
              className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-lg text-slate-100 focus:ring-2 focus:ring-amber-500 focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={newCoursePublish}
              onChange={(e) => setNewCoursePublish(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-amber-500"
            />
            <span>Publish course immediately so enrolled students can access it</span>
          </label>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
            <Button variant="ghost" size="sm" type="button" onClick={() => setCourseModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="accent" size="sm" type="submit" loading={creatingCourse} icon={Plus}>
              Create Course
            </Button>
          </div>
        </form>
      </Modal>

      {/* Create Module Modal */}
      <Modal isOpen={moduleModalOpen} onClose={() => setModuleModalOpen(false)} title="Add Module to Course">
        <form onSubmit={handleCreateModule} className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <label htmlFor="lb-module-title" className="block font-bold text-slate-200">
              Module Title *
            </label>
            <input
              id="lb-module-title"
              type="text"
              required
              value={newModuleTitle}
              onChange={(e) => setNewModuleTitle(e.target.value)}
              placeholder="e.g. Module 2: Vector Indexing & Retrieval"
              className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-lg text-slate-100 focus:ring-2 focus:ring-amber-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
            <Button variant="ghost" size="sm" type="button" onClick={() => setModuleModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="accent" size="sm" type="submit" loading={creatingModule} icon={Plus}>
              Add Module
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
