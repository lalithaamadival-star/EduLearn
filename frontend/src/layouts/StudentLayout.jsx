import React, { useState, useEffect, useMemo } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { OrientationBar } from '../features/accessibility/OrientationBar';
import { useAuditoryOrientation } from '../features/accessibility/AuditoryOrientationContext';
import { useAccessibility } from '../features/accessibility/AccessibilityContext';
import { useAuth } from '../features/auth/AuthContext';
import { getTranslation } from '../lib/i18n';
import { SymbolIcon } from '../components/ui/SymbolIcon';
import { Button } from '../components/ui/Button';
import { Drawer } from '../components/ui/Drawer';
import {
  LayoutDashboard,
  BookOpen,
  Compass,
  FileCheck2,
  RotateCcw,
  Sparkles,
  TrendingUp,
  Sliders,
  User,
  LogOut,
  Menu,
  HelpCircle,
  FileText
} from 'lucide-react';

export function StudentLayout() {
  const { user, logout } = useAuth();
  const { preferences } = useAccessibility();
  const location = useLocation();
  const navigate = useNavigate();
  const { updateOrientation } = useAuditoryOrientation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const lang = preferences.selected_language || 'en';

  const studentNavItems = useMemo(() => [
    { to: '/student', label: getTranslation(lang, 'nav.dashboard', 'Dashboard'), icon: LayoutDashboard, exact: true },
    { to: '/student/courses', label: getTranslation(lang, 'nav.myLearning', 'My Learning'), icon: BookOpen },
    { to: '/student/documents', label: 'Study Materials', icon: FileText },
    { to: '/student/explore', label: getTranslation(lang, 'nav.explore', 'Explore Courses'), icon: Compass },
    { to: '/student/assignments', label: getTranslation(lang, 'nav.assignments', 'Assignments'), icon: FileCheck2 },
    { to: '/student/revision', label: getTranslation(lang, 'nav.revision', 'Revision'), icon: RotateCcw },
    { to: '/student/ai-tutor', label: getTranslation(lang, 'nav.aiTutor', 'AI Tutor'), icon: Sparkles },
    { to: '/student/progress', label: getTranslation(lang, 'nav.progress', 'Progress & Mastery'), icon: TrendingUp },
    { to: '/student/accessibility-center', label: getTranslation(lang, 'nav.accessibilityCenter', 'Accessibility Center'), icon: Sliders },
    { to: '/student/profile', label: getTranslation(lang, 'nav.profile', 'Profile'), icon: User },
    { to: '/contact', label: getTranslation(lang, 'nav.contact', 'Support & Contact'), icon: HelpCircle }
  ], [lang]);

  useEffect(() => {
    const current = studentNavItems.find((item) =>
      item.exact ? location.pathname === item.to : location.pathname.startsWith(item.to)
    );
    const locTitle = current ? `Student ${current.label}` : 'Student Learning Portal';
    document.title = `${locTitle} — AccessEd`;
    updateOrientation({
      location: locTitle,
      section: 'Primary Student Workspace',
      actions: ['Navigate courses', 'Launch Lesson Reader', 'Consult AI Tutor', 'Review mistakes']
    });
  }, [location.pathname, studentNavItems, updateOrientation]);

  const handleSignOut = () => {
    setSidebarOpen(false);
    logout();
    navigate('/signin');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      <a href="#student-main" className="skip-to-content">
        Skip to student workspace
      </a>

      <div className="sticky top-0 z-40">
        <OrientationBar />

        {/* Mobile Top Navigation Trigger */}
        <div className="lg:hidden flex items-center justify-between px-4 py-2.5 bg-slate-900 border-b border-slate-800">
          <Link to="/student" className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
              <SymbolIcon name="accessibility" className="w-4 h-4 text-indigo-400" />
            </div>
            <span className="font-bold text-white font-mono text-sm">AccessEd Student</span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open full student navigation menu"
            aria-expanded={sidebarOpen}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 border border-slate-700 text-xs font-semibold cursor-pointer"
          >
            <Menu className="w-4 h-4" />
            <span>Menu</span>
          </button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        <aside
          aria-label="Student Navigation"
          className="hidden lg:flex flex-col w-64 bg-slate-900/90 border-r border-slate-800 shrink-0"
        >
          <div className="p-4 border-b border-slate-800 flex items-center justify-between">
            <Link to="/student" className="flex items-center gap-2" aria-label="AccessEd Student Portal">
              <div className="w-8 h-8 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
                <SymbolIcon name="accessibility" className="w-4 h-4 text-indigo-400" />
              </div>
              <div>
                <span className="font-bold text-white font-mono text-sm">AccessEd</span>
                <span className="block text-3xs text-indigo-400 uppercase tracking-widest">Student Portal</span>
              </div>
            </Link>
          </div>

          <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
            {studentNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = item.exact
                ? location.pathname === item.to
                : location.pathname.startsWith(item.to);

              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                    isActive
                      ? 'bg-indigo-600/20 text-indigo-300 font-semibold border border-indigo-500/30'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0 text-slate-400" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="p-3 border-t border-slate-800/80 bg-slate-950/40 space-y-2">
            <div className="flex items-center justify-between px-2 text-2xs text-slate-400">
              <span>ACTIVE LEARNER</span>
              <span className="text-emerald-400 font-semibold">ONLINE</span>
            </div>
            <div className="px-2 py-1.5 rounded-md bg-slate-900 border border-slate-800 text-xs">
              <div className="font-semibold text-slate-200 truncate">{user?.full_name || 'Enrolled Student'}</div>
              <div className="text-3xs text-slate-400 truncate">{user?.email || user?.organization || 'AccessEd Cohort'}</div>
            </div>

            <Button
              variant="outline"
              size="sm"
              icon={LogOut}
              className="w-full text-xs text-rose-300 hover:text-rose-200 hover:border-rose-700/60"
              onClick={handleSignOut}
            >
              {getTranslation(lang, 'nav.signOut', 'Sign Out')}
            </Button>
          </div>
        </aside>

        {/* Full Mobile Navigation Drawer exposing all 11 student routes & Sign Out */}
        <Drawer
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          title="Student Workspace Navigation"
          position="left"
          width="w-80"
        >
          <nav className="space-y-1">
            {studentNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = item.exact
                ? location.pathname === item.to
                : location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setSidebarOpen(false)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-indigo-600/20 text-indigo-300 font-semibold border border-indigo-500/30'
                      : 'text-slate-200 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0 text-slate-400" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="pt-4 border-t border-slate-800 space-y-3">
            <div className="px-2 py-1.5 rounded-md bg-slate-950 border border-slate-800 text-xs">
              <div className="font-semibold text-slate-200 truncate">{user?.full_name || 'Enrolled Student'}</div>
              <div className="text-3xs text-slate-400 truncate">{user?.email || 'AccessEd Cohort'}</div>
            </div>
            <Button
              variant="outline"
              size="sm"
              icon={LogOut}
              className="w-full text-xs text-rose-300 hover:text-rose-200 hover:border-rose-700/60"
              onClick={handleSignOut}
            >
              {getTranslation(lang, 'nav.signOut', 'Sign Out')}
            </Button>
          </div>
        </Drawer>

        {/* Mobile Bottom Quick Bar */}
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-slate-900 border-t border-slate-800 py-2 px-4 flex justify-around items-center">
          <Link to="/student" className="flex flex-col items-center gap-1 text-xs text-slate-300">
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-3xs">Home</span>
          </Link>
          <Link to="/student/courses" className="flex flex-col items-center gap-1 text-xs text-slate-300">
            <BookOpen className="w-5 h-5" />
            <span className="text-3xs">Lessons</span>
          </Link>
          <Link to="/student/documents" className="flex flex-col items-center gap-1 text-xs text-slate-300">
            <FileText className="w-5 h-5" />
            <span className="text-3xs">Docs</span>
          </Link>
          <Link to="/student/ai-tutor" className="flex flex-col items-center gap-1 text-xs text-indigo-400">
            <Sparkles className="w-5 h-5" />
            <span className="text-3xs">AI Tutor</span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="flex flex-col items-center gap-1 text-xs text-slate-300 bg-transparent border-none p-0 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
            <span className="text-3xs">More</span>
          </button>
        </div>

        <div className="flex-1 flex flex-col overflow-y-auto">
          <main id="student-main" tabIndex="-1" className="flex-1 p-4 sm:p-6 lg:p-8 pb-20 lg:pb-8 focus-visible:outline-none">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
