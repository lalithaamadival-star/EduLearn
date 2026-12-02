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
  Users,
  BookOpen,
  FileCode,
  FileText,
  HelpCircle,
  BarChart3,
  Sparkles,
  Eye,
  Menu,
  LogOut
} from 'lucide-react';

export function TeacherLayout() {
  const { user, logout } = useAuth();
  const { preferences } = useAccessibility();
  const location = useLocation();
  const navigate = useNavigate();
  const { updateOrientation } = useAuditoryOrientation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const lang = preferences.selected_language || 'en';

  const teacherNavItems = useMemo(() => [
    { to: '/teacher', label: getTranslation(lang, 'teacher.dashboard', 'Overview'), icon: LayoutDashboard, exact: true },
    { to: '/teacher/classes', label: getTranslation(lang, 'teacher.classes', 'Class Operations'), icon: Users },
    { to: '/teacher/courses', label: getTranslation(lang, 'teacher.courses', 'Course Management'), icon: BookOpen },
    { to: '/teacher/documents', label: getTranslation(lang, 'teacher.documents', 'Document OCR Pipeline'), icon: FileText },
    { to: '/teacher/assignments', label: getTranslation(lang, 'nav.assignments', 'Assignments & Submissions'), icon: FileCode },
    { to: '/teacher/accessibility-preview', label: getTranslation(lang, 'teacher.accessibilityPreview', 'Accessibility Previewer'), icon: Eye },
    { to: '/teacher/ai-assistant', label: getTranslation(lang, 'teacher.aiAssistant', 'Teacher AI Co-pilot'), icon: Sparkles },
    { to: '/teacher/analytics', label: getTranslation(lang, 'teacher.analytics', 'Pedagogical Analytics'), icon: BarChart3 },
    { to: '/contact', label: getTranslation(lang, 'nav.contact', 'Support & Contact'), icon: HelpCircle }
  ], [lang]);

  useEffect(() => {
    const current = teacherNavItems.find((item) =>
      item.exact ? location.pathname === item.to : location.pathname.startsWith(item.to)
    );
    const locTitle = current ? `Teacher ${current.label}` : 'Teacher Operational Suite';
    document.title = `${locTitle} — AccessEd`;
    updateOrientation({
      location: locTitle,
      section: 'Curriculum & Operational Control',
      actions: ['Review OCR documents', 'Audit accessibility', 'Review student submissions', 'Draft lessons']
    });
  }, [location.pathname, teacherNavItems, updateOrientation]);

  const handleSignOut = () => {
    setSidebarOpen(false);
    logout();
    navigate('/signin');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 font-sans">
      <a href="#teacher-main" className="skip-to-content">
        Skip to teacher console
      </a>

      <div className="sticky top-0 z-40">
        <OrientationBar />

        {/* Mobile Top Header for 320px/200% zoom WCAG Reflow compliance */}
        <div className="lg:hidden flex items-center justify-between px-4 py-2.5 bg-slate-900 border-b border-slate-800">
          <Link to="/teacher" className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-md bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
              <SymbolIcon name="learning" className="w-4 h-4 text-amber-400" />
            </div>
            <span className="font-bold text-white font-mono text-sm">AccessEd Teacher</span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open teacher navigation menu"
            aria-expanded={sidebarOpen}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 border border-slate-700 text-xs font-semibold cursor-pointer"
          >
            <Menu className="w-4 h-4 text-amber-400" />
            <span>Menu</span>
          </button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        <aside
          aria-label="Teacher Administrative Navigation"
          className="hidden lg:flex w-64 bg-slate-925 border-r border-slate-800 flex-col shrink-0"
        >
          <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/60">
            <Link to="/teacher" className="flex items-center gap-2.5" aria-label="AccessEd Teacher Suite">
              <div className="w-8 h-8 rounded-md bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
                <SymbolIcon name="learning" className="w-4 h-4 text-amber-400" />
              </div>
              <div>
                <span className="font-bold text-white font-mono text-sm">AccessEd</span>
                <span className="block text-3xs text-amber-400 uppercase tracking-widest font-semibold">Teacher Suite</span>
              </div>
            </Link>
          </div>

          <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
            <div className="px-3 py-1 text-3xs uppercase font-bold text-slate-400 tracking-wider">
              Management
            </div>
            {teacherNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = item.exact
                ? location.pathname === item.to
                : location.pathname.startsWith(item.to);

              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    isActive
                      ? 'bg-amber-500/15 text-amber-300 font-semibold border-l-2 border-amber-500'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0 text-slate-400" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="p-3 border-t border-slate-800 bg-slate-950/60 space-y-2">
            <div className="px-2 py-1.5 rounded bg-slate-900 border border-slate-800 text-xs">
              <div className="font-semibold text-slate-200 truncate">{user?.full_name || 'Educator Account'}</div>
              <div className="text-3xs text-slate-400 truncate">{user?.email || user?.organization || 'Dept of Computing'}</div>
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

        <Drawer
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          title="Teacher Operational Suite"
          position="left"
          width="w-80"
        >
          <nav className="space-y-1">
            {teacherNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = item.exact
                ? location.pathname === item.to
                : location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setSidebarOpen(false)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-md text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-amber-500/15 text-amber-300 font-semibold border-l-2 border-amber-500'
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
            <div className="px-2 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs">
              <div className="font-semibold text-slate-200 truncate">{user?.full_name || 'Educator Account'}</div>
              <div className="text-3xs text-slate-400 truncate">{user?.email || 'Dept of Computing'}</div>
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

        <div className="flex-1 flex flex-col overflow-y-auto">
          <main id="teacher-main" tabIndex="-1" className="flex-1 p-4 sm:p-6 lg:p-8 focus-visible:outline-none">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
