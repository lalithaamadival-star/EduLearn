-- ============================================================
-- ACCESS-ED: INCLUSIVE LEARNING & ACCESSIBILITY ECOSYSTEM
-- POSTGRESQL & SUPABASE DATABASE SCHEMA SPECIFICATION
-- Authoritative schema reconciled 1:1 with backend `store.py`
-- ============================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ------------------------------------------------------------
-- 1. Profiles (Student / Teacher / Admin)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'STUDENT' CHECK (role IN ('STUDENT', 'TEACHER', 'ADMIN')),
    bio TEXT,
    organization TEXT,
    avatar_url TEXT,
    password_hash TEXT,
    selected_teacher_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- 2. Accessibility Preferences
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS accessibility_preferences (
    user_id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
    auditory_orientation BOOLEAN NOT NULL DEFAULT TRUE,
    read_ai_responses_aloud BOOLEAN NOT NULL DEFAULT FALSE,
    read_lesson_content_aloud BOOLEAN NOT NULL DEFAULT FALSE,
    navigation_announcements BOOLEAN NOT NULL DEFAULT TRUE,
    verbosity TEXT NOT NULL DEFAULT 'STANDARD' CHECK (verbosity IN ('CONCISE', 'STANDARD', 'DETAILED')),
    voice_identifier TEXT DEFAULT 'alloy',
    speech_rate DOUBLE PRECISION NOT NULL DEFAULT 1.00 CHECK (speech_rate >= 0.5 AND speech_rate <= 2.0),
    font_size_scale DOUBLE PRECISION NOT NULL DEFAULT 1.00 CHECK (font_size_scale >= 0.85 AND font_size_scale <= 2.0),
    theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
    high_contrast BOOLEAN NOT NULL DEFAULT FALSE,
    reduced_motion BOOLEAN NOT NULL DEFAULT FALSE,
    focus_mode BOOLEAN NOT NULL DEFAULT FALSE,
    dyslexia_font BOOLEAN NOT NULL DEFAULT FALSE,
    selected_language TEXT NOT NULL DEFAULT 'en',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- 3. Classes
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS classes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    code VARCHAR(100) NOT NULL,
    academic_term VARCHAR(100) DEFAULT 'Fall 2026',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- 4. Courses, Modules, Lessons
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT,
    category TEXT NOT NULL DEFAULT 'Computer Science',
    difficulty_level TEXT NOT NULL DEFAULT 'Beginner',
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    enrollment_count INT NOT NULL DEFAULT 0,
    completion_rate INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS modules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    order_index INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lessons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    module_id UUID NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
    course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    content_raw TEXT NOT NULL,
    content_simplified TEXT,
    summary TEXT,
    order_index INT NOT NULL DEFAULT 0,
    estimated_minutes INT NOT NULL DEFAULT 15,
    audio_transcript TEXT,
    audio_url TEXT,
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- 5. Student Bookmarks, Notes & Revision Items
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS student_bookmarks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    lesson_title TEXT,
    section TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    lesson_title TEXT,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS revision_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    course_title TEXT,
    topic TEXT NOT NULL,
    reason TEXT NOT NULL,
    recommended_action TEXT NOT NULL,
    is_reviewed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- 6. Document Intelligence & OCR Jobs
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS document_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id TEXT NOT NULL UNIQUE,
    file_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'PROCESSING', 'NEEDS_REVIEW', 'READY', 'PUBLISHED', 'FAILED')),
    error_message TEXT,
    extracted_structure JSONB,
    accessible_output JSONB,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    teacher_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    is_shared_with_students BOOLEAN NOT NULL DEFAULT FALSE,
    teacher_notes TEXT
);

-- ------------------------------------------------------------
-- 7. Assignments & Multi-Student Submissions
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    course_title TEXT,
    title TEXT NOT NULL,
    instructions TEXT NOT NULL,
    due_date TIMESTAMPTZ,
    max_score INT NOT NULL DEFAULT 100,
    status TEXT NOT NULL DEFAULT 'ASSIGNED',
    submission_content TEXT,
    submitted_at TIMESTAMPTZ,
    score INT,
    feedback TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    student_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    student_name TEXT,
    teacher_id UUID REFERENCES profiles(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS assignment_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    student_name TEXT,
    submission_content TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('ASSIGNED', 'SUBMITTED', 'GRADED', 'RETURNED')),
    score INT,
    feedback TEXT,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    graded_at TIMESTAMPTZ,
    UNIQUE (assignment_id, student_id)
);

-- Backfill any legacy single-row submissions safely into assignment_submissions
INSERT INTO assignment_submissions (assignment_id, student_id, student_name, submission_content, status, score, feedback, submitted_at)
SELECT id, student_id, student_name, COALESCE(submission_content, ''), COALESCE(status, 'SUBMITTED'), score, feedback, COALESCE(submitted_at, NOW())
FROM assignments
WHERE student_id IS NOT NULL AND status IN ('SUBMITTED', 'GRADED', 'RETURNED')
ON CONFLICT (assignment_id, student_id) DO NOTHING;

-- ------------------------------------------------------------
-- 8. Quizzes & Attempts
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS quizzes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
    lesson_id UUID REFERENCES lessons(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    passing_score INT NOT NULL DEFAULT 70,
    questions JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS quiz_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    score INT NOT NULL DEFAULT 0,
    total_questions INT NOT NULL DEFAULT 0,
    percentage DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    is_passed BOOLEAN NOT NULL DEFAULT FALSE,
    answers JSONB NOT NULL DEFAULT '[]'::jsonb,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- 9. Learning Progress
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS learning_progress (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    is_completed BOOLEAN NOT NULL DEFAULT FALSE,
    time_spent_seconds INT NOT NULL DEFAULT 0,
    completed_at TIMESTAMPTZ,
    CONSTRAINT unq_student_lesson UNIQUE (lesson_id, student_id)
);

-- ------------------------------------------------------------
-- Indexes for Performance
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_profiles_role ON profiles(role);
CREATE INDEX IF NOT EXISTS idx_courses_teacher ON courses(teacher_id);
CREATE INDEX IF NOT EXISTS idx_modules_course ON modules(course_id, order_index);
CREATE INDEX IF NOT EXISTS idx_lessons_module ON lessons(module_id, order_index);
CREATE INDEX IF NOT EXISTS idx_lessons_course ON lessons(course_id);
CREATE INDEX IF NOT EXISTS idx_quizzes_lesson ON quizzes(lesson_id);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_student ON quiz_attempts(student_id, quiz_id);
CREATE INDEX IF NOT EXISTS idx_doc_jobs_teacher_status ON document_jobs(teacher_id, status);
CREATE INDEX IF NOT EXISTS idx_assignments_course ON assignments(course_id);
CREATE INDEX IF NOT EXISTS idx_assignment_submissions_asg ON assignment_submissions(assignment_id, student_id);
CREATE INDEX IF NOT EXISTS idx_learning_progress_student ON learning_progress(student_id);

-- ------------------------------------------------------------
-- Row Level Security (RLS) Enablement & Explicit Policies (All 15 Tables)
-- ------------------------------------------------------------
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE accessibility_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE revision_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignment_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning_progress ENABLE ROW LEVEL SECURITY;

-- Profiles: users can view and update only their own profile
DROP POLICY IF EXISTS profiles_select_own ON profiles;
CREATE POLICY profiles_select_own ON profiles FOR SELECT USING (id = auth.uid());
DROP POLICY IF EXISTS profiles_insert_own ON profiles;
CREATE POLICY profiles_insert_own ON profiles FOR INSERT WITH CHECK (id = auth.uid() AND role = 'STUDENT');
DROP POLICY IF EXISTS profiles_update_own ON profiles;
CREATE POLICY profiles_update_own ON profiles FOR UPDATE USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- Accessibility preferences: owner only
DROP POLICY IF EXISTS a11y_all_own ON accessibility_preferences;
CREATE POLICY a11y_all_own ON accessibility_preferences FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Classes: teacher owner only
DROP POLICY IF EXISTS classes_teacher_manage ON classes;
CREATE POLICY classes_teacher_manage ON classes FOR ALL USING (teacher_id = auth.uid()) WITH CHECK (teacher_id = auth.uid());

-- Courses, Modules, Lessons: published readable by authenticated users; owner teacher manages
DROP POLICY IF EXISTS courses_select_published ON courses;
CREATE POLICY courses_select_published ON courses FOR SELECT USING (
    (auth.role() = 'authenticated' AND is_published = TRUE) OR teacher_id = auth.uid()
);
DROP POLICY IF EXISTS courses_teacher_manage ON courses;
CREATE POLICY courses_teacher_manage ON courses FOR ALL USING (teacher_id = auth.uid()) WITH CHECK (teacher_id = auth.uid());

DROP POLICY IF EXISTS modules_select_published ON modules;
CREATE POLICY modules_select_published ON modules FOR SELECT USING (
    EXISTS (SELECT 1 FROM courses c WHERE c.id = modules.course_id AND ((auth.role() = 'authenticated' AND c.is_published = TRUE) OR c.teacher_id = auth.uid()))
);
DROP POLICY IF EXISTS modules_teacher_manage ON modules;
CREATE POLICY modules_teacher_manage ON modules FOR ALL USING (
    EXISTS (SELECT 1 FROM courses c WHERE c.id = modules.course_id AND c.teacher_id = auth.uid())
) WITH CHECK (
    EXISTS (SELECT 1 FROM courses c WHERE c.id = modules.course_id AND c.teacher_id = auth.uid())
);

DROP POLICY IF EXISTS lessons_select_published ON lessons;
CREATE POLICY lessons_select_published ON lessons FOR SELECT USING (
    (auth.role() = 'authenticated' AND is_published = TRUE)
    OR EXISTS (SELECT 1 FROM courses c WHERE c.id = lessons.course_id AND c.teacher_id = auth.uid())
);
DROP POLICY IF EXISTS lessons_teacher_manage ON lessons;
CREATE POLICY lessons_teacher_manage ON lessons FOR ALL USING (
    EXISTS (SELECT 1 FROM courses c WHERE c.id = lessons.course_id AND c.teacher_id = auth.uid())
) WITH CHECK (
    EXISTS (SELECT 1 FROM courses c WHERE c.id = lessons.course_id AND c.teacher_id = auth.uid())
);

-- Student Notes, Bookmarks, Revision Items
DROP POLICY IF EXISTS notes_student_own ON student_notes;
CREATE POLICY notes_student_own ON student_notes FOR ALL USING (student_id = auth.uid()) WITH CHECK (student_id = auth.uid());

DROP POLICY IF EXISTS bookmarks_student_own ON student_bookmarks;
CREATE POLICY bookmarks_student_own ON student_bookmarks FOR ALL USING (student_id = auth.uid()) WITH CHECK (student_id = auth.uid());

DROP POLICY IF EXISTS revision_student_own ON revision_items;
CREATE POLICY revision_student_own ON revision_items FOR ALL USING (student_id = auth.uid()) WITH CHECK (student_id = auth.uid());

-- Document Jobs: teacher manages own; authenticated students view shared READY/PUBLISHED docs
DROP POLICY IF EXISTS doc_jobs_teacher_manage ON document_jobs;
CREATE POLICY doc_jobs_teacher_manage ON document_jobs FOR ALL USING (teacher_id = auth.uid()) WITH CHECK (teacher_id = auth.uid());
DROP POLICY IF EXISTS doc_jobs_student_shared ON document_jobs;
CREATE POLICY doc_jobs_student_shared ON document_jobs FOR SELECT USING (
    auth.role() = 'authenticated' AND is_shared_with_students = TRUE AND status IN ('READY', 'PUBLISHED')
);

-- Assignments & Submissions
DROP POLICY IF EXISTS assignments_teacher_manage ON assignments;
CREATE POLICY assignments_teacher_manage ON assignments FOR ALL USING (teacher_id = auth.uid()) WITH CHECK (teacher_id = auth.uid());
DROP POLICY IF EXISTS assignments_student_view ON assignments;
CREATE POLICY assignments_student_view ON assignments FOR SELECT USING (
    auth.role() = 'authenticated' AND EXISTS (SELECT 1 FROM courses c WHERE c.id = assignments.course_id AND c.is_published = TRUE)
);

DROP POLICY IF EXISTS submissions_student_own ON assignment_submissions;
CREATE POLICY submissions_student_own ON assignment_submissions FOR ALL USING (student_id = auth.uid()) WITH CHECK (student_id = auth.uid());
DROP POLICY IF EXISTS submissions_teacher_manage ON assignment_submissions;
CREATE POLICY submissions_teacher_manage ON assignment_submissions FOR ALL USING (
    EXISTS (SELECT 1 FROM assignments a WHERE a.id = assignment_submissions.assignment_id AND a.teacher_id = auth.uid())
);

-- Quizzes & Attempts
DROP POLICY IF EXISTS quizzes_teacher_manage ON quizzes;
CREATE POLICY quizzes_teacher_manage ON quizzes FOR ALL USING (
    EXISTS (SELECT 1 FROM courses c WHERE c.id = quizzes.course_id AND c.teacher_id = auth.uid())
);
DROP POLICY IF EXISTS quizzes_student_view ON quizzes;
CREATE POLICY quizzes_student_view ON quizzes FOR SELECT USING (
    auth.role() = 'authenticated' AND EXISTS (SELECT 1 FROM lessons l WHERE l.id = quizzes.lesson_id AND l.is_published = TRUE)
);

DROP POLICY IF EXISTS quiz_attempts_student_own ON quiz_attempts;
CREATE POLICY quiz_attempts_student_own ON quiz_attempts FOR ALL USING (student_id = auth.uid()) WITH CHECK (student_id = auth.uid());
DROP POLICY IF EXISTS quiz_attempts_teacher_view ON quiz_attempts;
CREATE POLICY quiz_attempts_teacher_view ON quiz_attempts FOR SELECT USING (
    EXISTS (SELECT 1 FROM quizzes q JOIN courses c ON c.id = q.course_id WHERE q.id = quiz_attempts.quiz_id AND c.teacher_id = auth.uid())
);

-- Learning Progress
DROP POLICY IF EXISTS learning_progress_student_own ON learning_progress;
CREATE POLICY learning_progress_student_own ON learning_progress FOR ALL USING (student_id = auth.uid()) WITH CHECK (student_id = auth.uid());
DROP POLICY IF EXISTS learning_progress_teacher_view ON learning_progress;
CREATE POLICY learning_progress_teacher_view ON learning_progress FOR SELECT USING (
    EXISTS (SELECT 1 FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id = learning_progress.lesson_id AND c.teacher_id = auth.uid())
);
