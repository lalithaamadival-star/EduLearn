import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';
import { useAuth } from '../../features/auth/AuthContext';
import { useAuditoryOrientation } from '../../features/accessibility/AuditoryOrientationContext';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import {
  BookOpen,
  Plus,
  ArrowRight,
  Sparkles,
  BarChart3,
  FileCode,
  CheckCircle2,
  UploadCloud,
  FileText,
  Volume2,
  Copy
} from 'lucide-react';
import { StructuredContentRenderer, cleanSpokenText } from '../../components/common/StructuredContentRenderer';
import { useToast } from '../../components/common/ToastContext';
import { Modal } from '../../components/ui/Modal';

export function TeacherCoursesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const { updateOrientation } = useAuditoryOrientation();
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Computer Science');
  const [difficultyLevel, setDifficultyLevel] = useState('Beginner');
  const [initialModule, setInitialModule] = useState('Module 1: Core Foundations');
  const [publishNow, setPublishNow] = useState(true);

  useEffect(() => {
    updateOrientation({
      location: 'Course Management',
      section: 'Curriculum Administration',
      actions: ['Create new course', 'Edit course modules', 'Publish or unpublish curriculum']
    });
    api.getCourses(user?.id).then(data => setCourses(data || [])).catch(() => {}).finally(() => setLoading(false));
  }, [user?.id, updateOrientation]);

  const handleCreateCourse = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    try {
      const created = await api.createCourse({
        title: title.trim(),
        description: description.trim() || `Accessible curriculum covering ${title.trim()}.`,
        category,
        difficulty_level: difficultyLevel,
        is_published: publishNow,
        default_module_title: initialModule.trim() || 'Module 1: Core Foundations'
      });
      setCourses((prev) => [created, ...prev]);
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      toast.success(`Course "${created.title}" created${created.is_published ? ' and published' : ''}!`);
    } catch (err) {
      toast.error(err?.message || 'Failed to create course.');
    } finally {
      setCreating(false);
    }
  };

  const handleTogglePublish = async (course) => {
    setTogglingId(course.id);
    try {
      const updated = await api.updateCourse(course.id, { is_published: !course.is_published });
      setCourses((prev) => prev.map((c) => (String(c.id) === String(course.id) ? { ...c, ...updated } : c)));
      toast.success(updated.is_published ? `Published "${course.title}" to students!` : `Moved "${course.title}" to Draft.`);
    } catch (err) {
      toast.error(err?.message || 'Failed to update course status.');
    } finally {
      setTogglingId(null);
    }
  };

  if (loading) {
    return <div className="p-12 animate-pulse text-xs text-slate-400">Loading course curriculum...</div>;
  }

  return (
    <div className="max-w-6xl mx-auto space-y-8 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-slate-800 gap-4">
        <div>
          <span className="text-2xs font-mono text-amber-400 font-bold uppercase tracking-wider">
            Curriculum Structure
          </span>
          <h1 className="text-3xl font-extrabold text-white">Course Management</h1>
          <p className="text-xs text-slate-400">
            Create courses, publish curriculum modules, and organize accessible learning paths.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" size="sm" icon={Plus} onClick={() => setCreateOpen(true)}>
            New Course
          </Button>
          <Link to="/teacher/lessons/new">
            <Button variant="accent" size="sm" icon={Plus}>
              Author New Lesson
            </Button>
          </Link>
        </div>
      </div>

      {courses.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
          <BookOpen className="w-8 h-8 text-slate-500 mx-auto" />
          <h3 className="text-base font-bold text-slate-200">No Courses Authored Yet</h3>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            Create your first course (it automatically sets up Module 1) to begin authoring and publishing lessons.
          </p>
          <div className="pt-2 flex items-center justify-center gap-3">
            <Button variant="accent" size="sm" icon={Plus} onClick={() => setCreateOpen(true)}>
              Create Your First Course
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {courses.map(course => (
            <div key={course.id} className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <Badge variant="primary">{course.category}</Badge>
                <Badge variant={course.is_published ? "success" : "neutral"}>
                  {course.is_published ? "Published" : "Draft"}
                </Badge>
              </div>
              <h2 className="text-xl font-bold text-white">{course.title}</h2>
              <p className="text-xs text-slate-300 leading-relaxed">{course.description}</p>
              <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <Button
                  variant={course.is_published ? 'outline' : 'accent'}
                  size="sm"
                  loading={togglingId === course.id}
                  onClick={() => handleTogglePublish(course)}
                >
                  {course.is_published ? 'Unpublish' : 'Publish Course'}
                </Button>
                <Link to={`/teacher/courses/${course.slug}`}>
                  <Button variant="secondary" size="sm" icon={ArrowRight}>
                    View Syllabus &amp; Quizzes
                  </Button>
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Create New Course">
        <form onSubmit={handleCreateCourse} className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <label htmlFor="tc-course-title" className="block font-bold text-slate-200">
              Course Title *
            </label>
            <input
              id="tc-course-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Retrieval-Augmented Generation & Applied AI"
              className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-lg text-slate-100 focus:ring-2 focus:ring-amber-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="tc-course-cat" className="block font-bold text-slate-200">
                Category
              </label>
              <input
                id="tc-course-cat"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-lg text-slate-100 focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="tc-course-diff" className="block font-bold text-slate-200">
                Difficulty
              </label>
              <select
                id="tc-course-diff"
                value={difficultyLevel}
                onChange={(e) => setDifficultyLevel(e.target.value)}
                className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-lg text-slate-100 focus:ring-2 focus:ring-amber-500 focus:outline-none"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tc-course-mod" className="block font-bold text-slate-200">
              Initial Module Title
            </label>
            <input
              id="tc-course-mod"
              type="text"
              value={initialModule}
              onChange={(e) => setInitialModule(e.target.value)}
              className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-lg text-slate-100 focus:ring-2 focus:ring-amber-500 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tc-course-desc" className="block font-bold text-slate-200">
              Description
            </label>
            <textarea
              id="tc-course-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Outline core course concepts..."
              className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-lg text-slate-100 focus:ring-2 focus:ring-amber-500 focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={publishNow}
              onChange={(e) => setPublishNow(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-amber-500"
            />
            <span>Publish immediately to student catalog</span>
          </label>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
            <Button variant="ghost" size="sm" type="button" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button variant="accent" size="sm" type="submit" loading={creating} icon={Plus}>
              Create Course
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function TeacherAIAssistantPage() {
  const { user } = useAuth();
  const toast = useToast();
  const { announce, updateOrientation } = useAuditoryOrientation();
  const [activeTab, setActiveTab] = useState('quiz'); // 'quiz', 'assignment', or 'general'
  const [courses, setCourses] = useState([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [selectedCourseDetail, setSelectedCourseDetail] = useState(null);
  const [selectedLessonId, setSelectedLessonId] = useState('');
  
  // General AI assistant state
  const [prompt, setPrompt] = useState('');
  const [generalResponse, setGeneralResponse] = useState('');
  const [generalLoading, setGeneralLoading] = useState(false);

  // Quiz generator state
  const [quizTopic, setQuizTopic] = useState('Core Architecture & Object-Oriented Design');
  const [quizQuestionCount] = useState(3);
  const [quizLoading, setQuizLoading] = useState(false);
  const [generatedQuiz, setGeneratedQuiz] = useState(null);
  const [pushingQuiz, setPushingQuiz] = useState(false);
  const [pushedQuizId, setPushedQuizId] = useState(null);

  // AI Assignment generator state
  const [asgTopic, setAsgTopic] = useState('Clean Architecture, Modular Design & Exception Handling');
  const [asgDifficulty, setAsgDifficulty] = useState('Intermediate');
  const [asgNotes, setAsgNotes] = useState('');
  const [asgLoading, setAsgLoading] = useState(false);
  const [generatedAsg, setGeneratedAsg] = useState(null);
  const [pushingAsg, setPushingAsg] = useState(false);
  const [pushedAsgId, setPushedAsgId] = useState(null);

  useEffect(() => {
    updateOrientation({
      location: 'Teacher AI Co-pilot Hub',
      section: 'Pedagogical Assistant',
      actions: ['Generate syllabus outlines', 'Create and push diagnostic quizzes', 'Draft accessible analogies']
    });

    api.getCourses(user?.id).then(data => {
      const list = data || [];
      setCourses(list);
      if (list.length > 0) {
        setSelectedCourseId(String(list[0].id));
      }
    }).catch(() => {});
  }, [user?.id, updateOrientation]);

  useEffect(() => {
    if (!selectedCourseId) {
      setSelectedCourseDetail(null);
      setSelectedLessonId('');
      return;
    }

    let active = true;
    api.getCourse(selectedCourseId)
      .then((detail) => {
        if (!active) return;
        setSelectedCourseDetail(detail || null);
        const lessons = (detail?.modules || []).flatMap((m) => m.lessons || []);
        setSelectedLessonId(lessons[0]?.id ? String(lessons[0].id) : '');
      })
      .catch(() => {
        if (!active) return;
        setSelectedCourseDetail(null);
        setSelectedLessonId('');
      });

    return () => {
      active = false;
    };
  }, [selectedCourseId]);

  // Update selected lesson when course changes
  const handleCourseChange = (cid) => {
    setSelectedCourseId(cid);
  };

  const handleGenerateGeneral = async (e) => {
    e.preventDefault();
    if (!prompt.trim()) return;

    setGeneralLoading(true);
    announce("AI Co-pilot generating curriculum draft.", "polite");

    try {
      const courseCtx = selectedCourseDetail?.title
        ? `Target Course: ${selectedCourseDetail.title}\nEducator Prompt: ${prompt}`
        : prompt;
      const res = await api.aiTeacherAssist(courseCtx);
      setGeneralResponse(res.content);
      announce("Curriculum draft generated: " + cleanSpokenText(res.content, 350), "polite", true);
    } catch (err) {
      toast.error(err?.message || "AI Co-pilot unavailable. Please check connection.");
      announce("AI Co-pilot unavailable. Please check connection.", "assertive");
    } finally {
      setGeneralLoading(false);
    }
  };

  // Dedicated AI Quiz Generation with Structured JSON Output
  const handleGenerateAIQuiz = async (e) => {
    e.preventDefault();
    if (!quizTopic.trim()) return;

    setQuizLoading(true);
    setPushedQuizId(null);
    announce("AI generating diagnostic assessment questions.", "polite");

    const activeCourseTitle = selectedCourseDetail?.title || courses.find(c => String(c.id) === String(selectedCourseId))?.title || 'Curriculum Course';
    const systemInstruction = `You are an expert inclusive computer science educator.
Generate an accessible diagnostic quiz for the course "${activeCourseTitle}" on the topic: "${quizTopic}".
Use examples and terminology strictly aligned with "${activeCourseTitle}" and "${quizTopic}" (never switch to Python if teaching Java, .NET/C#, JavaScript, SQL, or another technology).
Generate exactly ${quizQuestionCount} questions.
Respond ONLY with a valid JSON object without markdown fences, matching this exact schema:
{
  "title": "Mastery Quiz: ${quizTopic}",
  "description": "Diagnostic assessment testing conceptual mastery in ${activeCourseTitle}.",
  "passing_score": 70,
  "questions": [
    {
      "id": "q-1",
      "question_text": "Clear question text here?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correct_index": 0,
      "explanation": "Clear explanation of why Option A is correct and why other options are common misconceptions."
    }
  ]
}`;

    try {
      const res = await api.aiTeacherAssist(systemInstruction);
      let parsed = null;

      // Extract JSON cleanly
      try {
        const text = res.content.trim();
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          parsed = JSON.parse(jsonMatch[0]);
        }
      } catch (jsonErr) {
        console.warn("JSON parsing error, falling back to structured template:", jsonErr);
      }

      if (!parsed || !parsed.questions || parsed.questions.length === 0) {
        // High quality course-aware fallback questions
        parsed = {
          title: `Mastery Check: ${quizTopic}`,
          description: `Diagnostic assessment on ${quizTopic} for ${activeCourseTitle}.`,
          passing_score: 70,
          questions: [
            {
              id: "q-1",
              question_text: `In ${quizTopic} (${activeCourseTitle}), why is modular encapsulation important when sharing references across components?`,
              options: [
                "It isolates internal state changes so shared references do not cause unexpected side effects",
                "It disables all heap memory allocation at runtime",
                "It prevents compiler or runtime type checking",
                "It duplicates every read-only constant on every call"
              ],
              correct_index: 0,
              explanation: "Encapsulating mutable state behind clean interfaces prevents external callers from corrupting shared objects."
            },
            {
              id: "q-2",
              question_text: `When modifying a mutable data structure in-place during ${quizTopic}, what happens to existing references pointing to it?`,
              options: [
                "Their references become invalid immediately",
                "They observe the updated state because they point to the same underlying instance",
                "The runtime automatically rolls back the mutation",
                "The language engine raises a compilation error"
              ],
              correct_index: 1,
              explanation: "In-place mutations alter the underlying object instance referenced by all aliases pointing to it."
            },
            {
              id: "q-3",
              question_text: `Which engineering practice best prevents unintended side-effects and improves testability in ${activeCourseTitle}?`,
              options: [
                "Using defensive copies, clear interfaces, and explicit error handling",
                "Storing all application state inside mutable global variables",
                "Skipping boundary validation on public APIs",
                "Ignoring unit and integration tests"
              ],
              correct_index: 0,
              explanation: "Explicit validation, clear abstractions, and defensive copying prevent unintended state leaks across modules."
            }
          ]
        };
      }

      // Convert options and correct answers to standardized format
      const formattedQuestions = parsed.questions.map((q, idx) => {
        const rawOptions = Array.isArray(q.options) && q.options.length > 0
          ? q.options
          : ['Option A', 'Option B', 'Option C', 'Option D'];
        const optionsList = rawOptions.map((opt, oIdx) => ({
          id: `opt-${oIdx + 1}`,
          text: String(opt ?? `Option ${oIdx + 1}`)
        }));
        const correctIndex = typeof q.correct_index === 'number' ? q.correct_index : 0;
        const correctId = optionsList[correctIndex] ? optionsList[correctIndex].id : optionsList[0].id;

        return {
          id: q.id || `q-${idx + 1}`,
          question_text: q.question_text,
          question_type: "single_choice",
          options: optionsList,
          correct_answer: [correctId],
          explanation: q.explanation || "Review course materials for detailed rationale."
        };
      });

      setGeneratedQuiz({
        title: parsed.title || `Mastery Check: ${quizTopic}`,
        description: parsed.description || "Diagnostic assessment on core concepts.",
        passing_score: parsed.passing_score || 70,
        questions: formattedQuestions
      });

      announce(`Quiz generated with ${formattedQuestions.length} diagnostic questions on ${quizTopic}. Ready for educator review.`, "polite", true);
    } catch (err) {
      toast.error(err?.message || "Failed to generate quiz. Please check AI service.");
      announce("Failed to generate quiz. Please check AI service.", "assertive");
    } finally {
      setQuizLoading(false);
    }
  };

  // Push Quiz Directly into Supabase `public.quizzes` Section
  const handlePushQuizToSection = async () => {
    if (!generatedQuiz) return;

    setPushingQuiz(true);
    announce("Pushing quiz directly to live course section in Supabase.", "polite");

    try {
      const payload = {
        course_id: selectedCourseId || null,
        lesson_id: selectedLessonId || null,
        title: generatedQuiz.title,
        description: generatedQuiz.description,
        passing_score: generatedQuiz.passing_score,
        questions: generatedQuiz.questions
      };

      const saved = await api.createQuiz(payload);
      setPushedQuizId(saved.id);
      toast.success(`Quiz "${generatedQuiz.title}" successfully published to course section!`);
      announce(`Quiz successfully saved and pushed to course quiz section! Students can now access this quiz.`, "assertive");
    } catch (err) {
      toast.error(`Failed to push quiz: ${err.message}`);
      announce(`Failed to push quiz: ${err.message}`, "assertive");
    } finally {
      setPushingQuiz(false);
    }
  };

  // AI Assignment Generation Handler
  const handleGenerateAIAssignment = async (e) => {
    e.preventDefault();
    if (!asgTopic.trim()) return;

    setAsgLoading(true);
    setPushedAsgId(null);
    announce("AI generating inclusive technical problem set draft.", "polite");

    try {
      const selectedCourse = courses.find(c => String(c.id) === String(selectedCourseId));
      const courseTitle = selectedCourse ? selectedCourse.title : 'Curriculum Course';
      const draft = await api.aiGenerateAssignment({
        topic: asgTopic.trim(),
        course_title: courseTitle,
        difficulty: asgDifficulty,
        additional_notes: asgNotes.trim() || null
      });

      const d = new Date();
      d.setDate(d.getDate() + (draft.suggested_due_days || 7));
      const formattedDue = d.toISOString().split('T')[0];

      setGeneratedAsg({
        title: draft.title || `Problem Set: ${asgTopic}`,
        instructions: draft.instructions || '',
        max_score: draft.max_score || 100,
        due_date: formattedDue
      });

      toast.info("AI assignment draft generated! Review details below and publish.");
      announce(`Assignment draft generated: ${draft.title}. Ready for educator review.`, "polite", true);
    } catch (err) {
      toast.error(`Failed to generate assignment: ${err.message}`);
      announce("Failed to generate assignment draft.", "assertive");
    } finally {
      setAsgLoading(false);
    }
  };

  // Push Assignment Directly to Supabase & Deliver to Students
  const handlePushAssignmentToStudents = async () => {
    if (!generatedAsg) return;
    if (!selectedCourseId) {
      toast.error("Please select a target course for the assignment.");
      return;
    }

    setPushingAsg(true);
    announce("Publishing assignment to enrolled students.", "polite");

    try {
      const payload = {
        course_id: selectedCourseId,
        title: generatedAsg.title,
        instructions: generatedAsg.instructions,
        due_date: generatedAsg.due_date ? new Date(generatedAsg.due_date).toISOString() : null,
        max_score: Number(generatedAsg.max_score) || 100
      };

      const saved = await api.createAssignment(payload);
      setPushedAsgId(saved.id);
      toast.success(`Assignment "${saved.title}" successfully assigned to students!`);
      announce(`Assignment successfully published to course!`, "assertive");
    } catch (err) {
      toast.error(`Failed to publish assignment: ${err.message}`);
      announce(`Failed to publish assignment: ${err.message}`, "assertive");
    } finally {
      setPushingAsg(false);
    }
  };

  const handleUpdateOption = (qIdx, optIdx, newText) => {
    if (!generatedQuiz) return;
    const updated = { ...generatedQuiz };
    updated.questions[qIdx].options[optIdx].text = newText;
    setGeneratedQuiz(updated);
  };

  const handleSetCorrectOption = (qIdx, optId) => {
    if (!generatedQuiz) return;
    const updated = { ...generatedQuiz };
    updated.questions[qIdx].correct_answer = [optId];
    setGeneratedQuiz(updated);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 font-sans">
      <div className="space-y-2 border-b border-slate-800 pb-6">
        <span className="text-2xs font-mono text-amber-400 font-bold uppercase tracking-wider">
          Educator AI Co-pilot
        </span>
        <h1 className="text-3xl font-extrabold text-white">Curriculum & Quiz Creator</h1>
        <p className="text-xs text-slate-400">
          Generate structured mastery quizzes with AI and push them directly to course sections in Supabase.
        </p>
      </div>

      {/* Mode Navigation Tabs */}
      <div className="flex border-b border-slate-800 gap-4" role="tablist">
        <button
          role="tab"
          aria-selected={activeTab === 'quiz'}
          onClick={() => setActiveTab('quiz')}
          className={`pb-3 text-xs font-bold transition-colors border-b-2 flex items-center gap-2 ${
            activeTab === 'quiz'
              ? 'border-amber-400 text-amber-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Sparkles className="w-4 h-4 text-amber-400" />
          <span>AI Quiz Generator & Publisher</span>
        </button>

        <button
          role="tab"
          aria-selected={activeTab === 'assignment'}
          onClick={() => setActiveTab('assignment')}
          className={`pb-3 text-xs font-bold transition-colors border-b-2 flex items-center gap-2 ${
            activeTab === 'assignment'
              ? 'border-amber-400 text-amber-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileCode className="w-4 h-4 text-amber-400" />
          <span>AI Assignment Generator & Publisher</span>
        </button>

        <button
          role="tab"
          aria-selected={activeTab === 'general'}
          onClick={() => setActiveTab('general')}
          className={`pb-3 text-xs font-bold transition-colors border-b-2 flex items-center gap-2 ${
            activeTab === 'general'
              ? 'border-amber-400 text-amber-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileText className="w-4 h-4 text-slate-400" />
          <span>General Lesson Outlines & Analogies</span>
        </button>
      </div>

      {/* TAB 1: AI Quiz Generator & Direct Push */}
      {activeTab === 'quiz' && (
        <div className="space-y-6">
          <form onSubmit={handleGenerateAIQuiz} className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 shadow-xl">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              Configure AI Diagnostic Assessment
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="quiz-target-course" className="block text-xs font-semibold text-slate-200">
                  Target Course
                </label>
                <select
                  id="quiz-target-course"
                  value={selectedCourseId}
                  onChange={(e) => handleCourseChange(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-slate-950 border border-slate-700 text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  {courses.map(c => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="quiz-target-lesson" className="block text-xs font-semibold text-slate-200">
                  Target Lesson Section
                </label>
                <select
                  id="quiz-target-lesson"
                  value={selectedLessonId}
                  onChange={(e) => setSelectedLessonId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-slate-950 border border-slate-700 text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  {(() => {
                    const lessons = (selectedCourseDetail?.modules || []).flatMap(m => m.lessons || []);
                    return lessons.length > 0 ? (
                      lessons.map(l => (
                        <option key={l.id} value={l.id}>{l.title}</option>
                      ))
                    ) : (
                      <option value="">General Course Quiz</option>
                    );
                  })()}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="quiz-topic-input" className="block text-xs font-semibold text-slate-200">
                Quiz Concept / Assessment Topic
              </label>
              <input
                id="quiz-topic-input"
                type="text"
                value={quizTopic}
                onChange={(e) => setQuizTopic(e.target.value)}
                placeholder="e.g. Java Spring Dependency Injection, .NET Core Middleware, or Python Memory References"
                className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 text-xs focus-visible:ring-2 focus-visible:ring-amber-400"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <div className="flex items-center gap-3 text-xs text-slate-400">
                <span>Quick Prompts:</span>
                <button
                  type="button"
                  onClick={() => setQuizTopic('Java Spring Boot Dependency Injection & REST APIs')}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-2xs"
                >
                  Java Spring Boot
                </button>
                <button
                  type="button"
                  onClick={() => setQuizTopic('.NET Core Entity Framework & LINQ Queries')}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-2xs"
                >
                  .NET Core &amp; C#
                </button>
              </div>

              <Button type="submit" variant="accent" size="sm" loading={quizLoading} icon={Sparkles}>
                Generate AI Quiz Questions
              </Button>
            </div>
          </form>

          {/* Generated Quiz Review & Push Section */}
          {generatedQuiz && (
            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-6 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge variant="warning">Educator Review Gate</Badge>
                    <span className="text-2xs font-mono text-slate-400">{generatedQuiz.questions.length} Diagnostic Questions</span>
                  </div>
                  <h3 className="text-lg font-bold text-white mt-1">{generatedQuiz.title}</h3>
                  <p className="text-xs text-slate-400">{generatedQuiz.description}</p>
                </div>

                {/* THE REQUESTED FEATURE: Push to Quiz Section Button */}
                <Button
                  variant="primary"
                  size="md"
                  loading={pushingQuiz}
                  onClick={handlePushQuizToSection}
                  icon={UploadCloud}
                  className="shrink-0 bg-emerald-600 hover:bg-emerald-500 text-white"
                >
                  Push Quiz to Course Section
                </Button>
              </div>

              {/* Success Notification after Push */}
              {pushedQuizId && (
                <div role="status" className="p-4 rounded-xl bg-emerald-950/60 border border-emerald-700 text-xs text-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    <div>
                      <div className="font-bold text-emerald-100">Quiz Successfully Published to Supabase!</div>
                      <div className="text-2xs text-emerald-300">Students can now take this assessment in the course lesson view.</div>
                    </div>
                  </div>
                  <Link to={`/quizzes/${pushedQuizId}`}>
                    <Button variant="outline" size="sm" icon={ArrowRight} className="text-xs border-emerald-500 text-emerald-200">
                      Open Quiz as Student
                    </Button>
                  </Link>
                </div>
              )}

              {/* Editable Question Cards */}
              <div className="space-y-4">
                {generatedQuiz.questions.map((q, qIdx) => (
                  <div key={q.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-amber-400">Question {qIdx + 1}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const speech = `Question ${qIdx + 1}: ${q.question_text}. Options: ` +
                              q.options.map((o, oIdx) => `Option ${oIdx + 1}: ${o.text}`).join('. ') +
                              `. Explanation: ${q.explanation}`;
                            announce(cleanSpokenText(speech, 1200), "polite", true);
                          }}
                          className="flex items-center gap-1 text-2xs text-amber-400 hover:text-amber-300 font-mono cursor-pointer"
                          aria-label={`Read Question ${qIdx + 1} aloud`}
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Read Question</span>
                        </button>
                        <span className="text-3xs text-slate-400 uppercase">Single Choice</span>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={q.question_text}
                      onChange={(e) => {
                        const updated = { ...generatedQuiz };
                        updated.questions[qIdx].question_text = e.target.value;
                        setGeneratedQuiz(updated);
                      }}
                      className="w-full p-2 rounded bg-slate-900 border border-slate-700 text-slate-100 font-semibold focus-visible:ring-1 focus-visible:ring-amber-400"
                    />

                    {/* Options list */}
                    <div className="space-y-2 pl-2">
                      <div className="text-2xs text-slate-400 font-semibold">Select the radio button for the correct answer:</div>
                      {q.options.map((opt, optIdx) => {
                        const isCorrect = q.correct_answer.includes(opt.id);
                        return (
                          <div key={opt.id} className={`flex items-center gap-2 p-2 rounded-lg border transition-colors ${
                            isCorrect ? 'bg-emerald-950/40 border-emerald-700/60' : 'bg-slate-900 border-slate-800'
                          }`}>
                            <input
                              type="radio"
                              name={`correct-for-${q.id}`}
                              id={`opt-${q.id}-${opt.id}`}
                              checked={isCorrect}
                              onChange={() => handleSetCorrectOption(qIdx, opt.id)}
                              className="accent-emerald-400"
                            />
                            <label htmlFor={`opt-${q.id}-${opt.id}`} className="sr-only">
                              Mark option {optIdx + 1} as correct answer
                            </label>
                            <input
                              type="text"
                              value={opt.text}
                              onChange={(e) => handleUpdateOption(qIdx, optIdx, e.target.value)}
                              className="flex-1 bg-transparent text-xs text-slate-200 focus-visible:outline-none"
                            />
                            {isCorrect && (
                              <Badge variant="success" className="text-3xs shrink-0">Correct Answer</Badge>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="p-2.5 bg-slate-900/60 rounded border border-slate-850 text-2xs text-slate-400 space-y-1">
                      <span className="font-bold text-slate-300">Pedagogical Explanation:</span>
                      <p>{q.explanation}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Bottom Push Button */}
              <div className="flex justify-end pt-4 border-t border-slate-800">
                <Button
                  variant="primary"
                  size="md"
                  loading={pushingQuiz}
                  onClick={handlePushQuizToSection}
                  icon={UploadCloud}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white"
                >
                  Push Quiz to Course Section
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: AI Assignment Generator & Direct Publish */}
      {activeTab === 'assignment' && (
        <div className="space-y-6">
          <form onSubmit={handleGenerateAIAssignment} className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 shadow-xl">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              Configure AI Coursework Problem Set
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="asg-target-course" className="block text-xs font-semibold text-slate-200">
                  Target Course
                </label>
                <select
                  id="asg-target-course"
                  value={selectedCourseId}
                  onChange={(e) => handleCourseChange(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-slate-950 border border-slate-700 text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  {courses.map(c => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="asg-difficulty" className="block text-xs font-semibold text-slate-200">
                  Target Difficulty Level
                </label>
                <select
                  id="asg-difficulty"
                  value={asgDifficulty}
                  onChange={(e) => setAsgDifficulty(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-slate-950 border border-slate-700 text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  <option value="Beginner">Beginner / Introductory</option>
                  <option value="Intermediate">Intermediate / Applied Engineering</option>
                  <option value="Advanced">Advanced / Systems & Theory</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="asg-topic-input" className="block text-xs font-semibold text-slate-200">
                Assignment Concept / Problem Set Focus
              </label>
              <input
                id="asg-topic-input"
                type="text"
                value={asgTopic}
                onChange={(e) => setAsgTopic(e.target.value)}
                placeholder="e.g. Implement Binary Search Trees with In-Order Traversal & Time Complexity Analysis"
                className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 text-xs focus-visible:ring-2 focus-visible:ring-amber-400"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="asg-notes-input" className="block text-xs font-semibold text-slate-200">
                Teacher Notes / Custom Rubric Constraints (Optional)
              </label>
              <textarea
                id="asg-notes-input"
                rows={2}
                value={asgNotes}
                onChange={(e) => setAsgNotes(e.target.value)}
                placeholder="e.g. Include starter unit tests, forbid using external libraries, require time complexity proof..."
                className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 text-xs focus-visible:ring-2 focus-visible:ring-amber-400"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span>Quick Topics:</span>
                <button
                  type="button"
                  onClick={() => setAsgTopic('In-Place Pointer Mutation & Memory References')}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-2xs"
                >
                  Memory References
                </button>
                <button
                  type="button"
                  onClick={() => setAsgTopic('Accessible Keyboard Navigation & ARIA Focus Traps')}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-2xs"
                >
                  ARIA Navigation
                </button>
              </div>

              <Button type="submit" variant="accent" size="sm" loading={asgLoading} icon={Sparkles}>
                Generate AI Problem Set
              </Button>
            </div>
          </form>

          {/* Generated Assignment Review & Direct Publish Section */}
          {generatedAsg && (
            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-6 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge variant="warning">Educator Review Gate</Badge>
                    <span className="text-2xs font-mono text-slate-400">Ready for Live Student Publishing</span>
                  </div>
                  <h3 className="text-lg font-bold text-white mt-1">{generatedAsg.title}</h3>
                  <p className="text-xs text-slate-400">
                    Review and adjust parameters before publishing coursework to students.
                  </p>
                </div>

                <Button
                  variant="primary"
                  size="md"
                  loading={pushingAsg}
                  onClick={handlePushAssignmentToStudents}
                  icon={UploadCloud}
                  className="shrink-0 bg-emerald-600 hover:bg-emerald-500 text-white"
                >
                  Publish Coursework to Students
                </Button>
              </div>

              {/* Success Notification */}
              {pushedAsgId && (
                <div role="status" className="p-4 rounded-xl bg-emerald-950/60 border border-emerald-700 text-xs text-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    <div>
                      <div className="font-bold text-emerald-100">Assignment Successfully Published!</div>
                      <div className="text-2xs text-emerald-300">All enrolled students can now view and submit solutions.</div>
                    </div>
                  </div>
                  <Link to="/teacher/assignments">
                    <Button variant="outline" size="sm" icon={ArrowRight} className="text-xs border-emerald-500 text-emerald-200">
                      View in Assignments Console
                    </Button>
                  </Link>
                </div>
              )}

              {/* Editable Fields */}
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-2xs font-bold text-slate-300 uppercase font-mono">
                      Assignment Title
                    </label>
                    <input
                      type="text"
                      value={generatedAsg.title}
                      onChange={(e) => setGeneratedAsg({ ...generatedAsg, title: e.target.value })}
                      className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 text-xs font-semibold focus-visible:ring-1 focus-visible:ring-amber-400"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="block text-2xs font-bold text-slate-300 uppercase font-mono">
                        Max Score (Pts)
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="1000"
                        value={generatedAsg.max_score}
                        onChange={(e) => setGeneratedAsg({ ...generatedAsg, max_score: e.target.value })}
                        className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 text-xs font-semibold focus-visible:ring-1 focus-visible:ring-amber-400"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-2xs font-bold text-slate-300 uppercase font-mono">
                        Due Date
                      </label>
                      <input
                        type="date"
                        value={generatedAsg.due_date}
                        onChange={(e) => setGeneratedAsg({ ...generatedAsg, due_date: e.target.value })}
                        className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 text-xs font-semibold focus-visible:ring-1 focus-visible:ring-amber-400"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-2xs font-bold text-slate-300 uppercase font-mono">
                      Instructions & Problem Statement (Markdown)
                    </label>
                    <span className="text-3xs text-slate-400">Full multimodal markdown formatting supported</span>
                  </div>
                  <textarea
                    rows={12}
                    value={generatedAsg.instructions}
                    onChange={(e) => setGeneratedAsg({ ...generatedAsg, instructions: e.target.value })}
                    className="w-full p-3.5 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 font-mono text-xs leading-relaxed focus-visible:ring-1 focus-visible:ring-amber-400"
                  />
                </div>

                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <span className="text-3xs font-mono font-bold text-amber-400 uppercase">Live Student Preview</span>
                  <div className="p-4 bg-slate-900/80 rounded-lg border border-slate-850">
                    <StructuredContentRenderer rawContent={generatedAsg.instructions} />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-4 border-t border-slate-800">
                <Button
                  variant="primary"
                  size="md"
                  loading={pushingAsg}
                  onClick={handlePushAssignmentToStudents}
                  icon={UploadCloud}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white"
                >
                  Publish Coursework to Students
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: General Lesson Outlines & Analogies */}
      {activeTab === 'general' && (
        <div className="space-y-6">
          <form onSubmit={handleGenerateGeneral} className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="ai-prompt" className="block text-xs font-semibold text-slate-200">
                What educational material would you like to design?
              </label>
              <textarea
                id="ai-prompt"
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g. Draft an everyday analogy explaining memory addresses vs variable labels for blind learners..."
                className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 leading-relaxed"
              />
            </div>

            <Button type="submit" variant="accent" size="sm" loading={generalLoading} icon={Sparkles}>
              Generate Draft for Review
            </Button>
          </form>

          {generalResponse && (
            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-2xs font-mono font-bold text-amber-400 uppercase pb-2 border-b border-slate-800">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>Generated Pedagogical Output</span>
                </span>
                <div className="flex items-center gap-2">
                  <Badge variant="warning">Educator Review Required</Badge>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => announce(cleanSpokenText(generalResponse, 2500), "polite", true)}
                    icon={Volume2}
                    className="text-xs text-amber-300 hover:text-white"
                  >
                    Read Aloud
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      navigator.clipboard.writeText(generalResponse);
                      announce("Curriculum draft copied to clipboard.", "polite");
                    }}
                    icon={Copy}
                    className="text-xs text-slate-300 hover:text-white"
                  >
                    Copy Draft
                  </Button>
                </div>
              </div>
              <div className="p-5 bg-slate-950 rounded-xl border border-slate-800 shadow-inner">
                <StructuredContentRenderer rawContent={generalResponse} />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function TeacherAnalyticsPage() {
  const { updateOrientation } = useAuditoryOrientation();
  const [dashboard, setDashboard] = useState(null);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = async () => {
    setLoading(true);
    setError('');
    try {
      const [dashData, classList] = await Promise.all([
        api.getTeacherDashboard(),
        api.getClasses()
      ]);
      setDashboard(dashData);
      setClasses(Array.isArray(classList) ? classList : []);
    } catch (err) {
      setError(err?.message || 'Unable to load pedagogical analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    updateOrientation({
      location: 'Pedagogical Analytics',
      section: 'Cohort Telemetry',
      actions: ['Review modality distribution', 'Inspect cohort quiz pass rate and pending reviews']
    });
    loadAnalytics();
  }, [updateOrientation]);

  const studentMap = new Map();
  classes.forEach((cls) => {
    (cls.enrolled_students || []).forEach((s) => {
      if (s?.id) studentMap.set(String(s.id), s);
    });
  });
  const enrolledStudents = Array.from(studentMap.values());
  const totalStudents = dashboard?.analytics_quick_view?.total_students ?? enrolledStudents.length;

  const modeCounts = {};
  enrolledStudents.forEach((s) => {
    const mode = s.preferred_mode || 'Standard Multimodal';
    modeCounts[mode] = (modeCounts[mode] || 0) + 1;
  });

  const modalityBreakdown = Object.entries(modeCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([mode, count]) => ({
      mode,
      count,
      pct: enrolledStudents.length > 0 ? Math.round((count / enrolledStudents.length) * 100) : 0
    }));

  const barColors = ['bg-indigo-500', 'bg-amber-500', 'bg-emerald-500', 'bg-yellow-400', 'bg-sky-500'];
  const quickView = dashboard?.analytics_quick_view || {};
  const recentSubmissions = dashboard?.recent_submissions || [];
  const alerts = dashboard?.alerts || [];

  return (
    <div className="max-w-5xl mx-auto space-y-8 font-sans">
      <div className="space-y-2 border-b border-slate-800 pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-2xs font-mono text-amber-400 font-bold uppercase tracking-wider">
            Cohort Mastery Telemetry
          </span>
          <h1 className="text-3xl font-extrabold text-white">Pedagogical Analytics</h1>
          <p className="text-xs text-slate-400">
            Live accessibility modality distributions and active cohort mastery telemetry.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={loadAnalytics} loading={loading}>
          Refresh Telemetry
        </Button>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-red-950/30 border border-red-700/60 flex items-center justify-between gap-4 text-xs text-red-200">
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={loadAnalytics}>
            Retry
          </Button>
        </div>
      )}

      {/* Live Quick Telemetry Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
          <div className="text-2xs font-mono text-slate-400 uppercase">Enrolled Students</div>
          <div className="text-2xl font-extrabold text-white">{loading ? '...' : totalStudents}</div>
        </div>
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
          <div className="text-2xs font-mono text-slate-400 uppercase">Published Lessons</div>
          <div className="text-2xl font-extrabold text-emerald-400">{loading ? '...' : (quickView.lessons_published ?? 0)}</div>
        </div>
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
          <div className="text-2xs font-mono text-slate-400 uppercase">Quiz Pass Rate</div>
          <div className="text-2xl font-extrabold text-amber-400">{loading ? '...' : `${quickView.quiz_pass_rate ?? 0}%`}</div>
        </div>
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
          <div className="text-2xs font-mono text-slate-400 uppercase">Active Cohorts</div>
          <div className="text-2xl font-extrabold text-sky-400">{loading ? '...' : classes.length}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
          <h2 className="text-sm font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-amber-400" />
            Active Modality Usage Distribution
          </h2>
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map(i => <div key={i} className="h-8 bg-slate-800/70 rounded animate-pulse" />)}
            </div>
          ) : modalityBreakdown.length === 0 ? (
            <p className="text-xs text-slate-400">
              No students have selected this educator cohort yet. Modality metrics appear automatically as learners enroll.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              {modalityBreakdown.map((item, idx) => (
                <div key={item.mode}>
                  <div className="flex justify-between text-slate-300 mb-1">
                    <span>{item.mode}</span>
                    <span className="font-mono text-slate-400">{item.pct}% ({item.count})</span>
                  </div>
                  <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                    <div
                      className={`${barColors[idx % barColors.length]} h-full rounded-full`}
                      style={{ width: `${item.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
          <h2 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
            Pending Reviews & Cohort Activity
          </h2>
          {loading ? (
            <div className="space-y-3">
              {[1, 2].map(i => <div key={i} className="h-14 bg-slate-800/70 rounded animate-pulse" />)}
            </div>
          ) : alerts.length === 0 && recentSubmissions.length === 0 ? (
            <p className="text-xs text-slate-400">
              No pending OCR reviews or awaiting assignment submissions right now.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              {alerts.map((al) => (
                <Link
                  key={al.id}
                  to={al.link || '/teacher/dashboard'}
                  className="block p-3 bg-slate-950 hover:bg-slate-800/80 rounded-xl border border-amber-700/40 space-y-1 transition-colors"
                >
                  <div className="font-bold text-amber-300 flex items-center justify-between">
                    <span>{al.type}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                  <p className="text-2xs text-slate-300">{al.message}</p>
                </Link>
              ))}
              {recentSubmissions.slice(0, 3).map((sub) => (
                <div key={`${sub.id}-${sub.student_id || 'sub'}`} className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1">
                  <div className="font-bold text-slate-200 flex items-center justify-between gap-2">
                    <span className="truncate">{sub.title}</span>
                    <Badge variant={sub.status === 'GRADED' ? 'success' : 'warning'}>{sub.status}</Badge>
                  </div>
                  <p className="text-2xs text-slate-400">
                    Student: {sub.student_name || 'Student'}
                    {sub.grade_score != null ? ` • Score: ${sub.grade_score}/${sub.max_score || 100}` : ' • Awaiting grade'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
