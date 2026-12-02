import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';
import { useToast } from '../../components/common/ToastContext';
import { useAuditoryOrientation } from '../../features/accessibility/AuditoryOrientationContext';
import { SymbolIcon } from '../../components/ui/SymbolIcon';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { RotateCcw, ArrowRight, CheckCircle2, AlertTriangle, BookOpen, Sparkles } from 'lucide-react';

export function RevisionPage() {
  const toast = useToast();
  const { announce, updateOrientation } = useAuditoryOrientation();
  const [revisionData, setRevisionData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadRevision = useCallback(() => {
    setLoading(true);
    setError(null);
    api.getProgress().then((res) => {
      const items = res.revision_records || [];
      setRevisionData(items);
      announce(`Revision Hub loaded. ${items.length} active revision targets.`, 'polite');
    }).catch((err) => {
      setError(err?.message || 'Unable to load revision queue.');
      announce('Failed to load revision queue.', 'assertive');
    }).finally(() => setLoading(false));
  }, [announce]);

  useEffect(() => {
    updateOrientation({
      location: 'Intelligent Revision Hub',
      section: 'Targeted Conceptual Reinforcement',
      actions: ['Review missed quiz concepts', 'Launch targeted practice', 'Mark concept reviewed']
    });
    loadRevision();
  }, [updateOrientation, loadRevision]);

  const handleToggleReviewed = async (id) => {
    const previous = revisionData;
    setRevisionData((prev) =>
      prev.map((item) => (item.id === id ? { ...item, is_reviewed: !item.is_reviewed } : item))
    );
    try {
      await api.toggleRevisionItem(id);
      announce('Revision target status updated.', 'polite');
    } catch (err) {
      setRevisionData(previous);
      toast.error(err?.message || 'Unable to save revision status.');
      announce('Failed to save revision status.', 'assertive');
    }
  };

  if (loading) {
    return <div className="p-12 animate-pulse text-xs text-slate-400">Loading intelligent revision queue...</div>;
  }

  if (error) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-4">
        <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
        <h2 className="text-lg font-bold text-white">Revision Queue Unavailable</h2>
        <p className="text-xs text-slate-400">{error}</p>
        <Button variant="primary" size="sm" icon={RotateCcw} onClick={loadRevision}>
          Retry Loading Revision Queue
        </Button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div className="space-y-2 border-b border-slate-800 pb-6">
        <span className="text-2xs font-mono text-indigo-400 font-bold uppercase tracking-wider">
          Cognitive Reinforcement
        </span>
        <h1 className="text-3xl font-extrabold text-white">Intelligent Revision Hub</h1>
        <p className="text-xs text-slate-400">
          Targeted study recommendations generated from your quiz performance, conceptual hesitations, and saved notes.
        </p>
      </div>

      <div className="space-y-6">
        {revisionData.length === 0 ? (
          <div className="p-12 text-center rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
            <RotateCcw className="w-10 h-10 text-slate-600 mx-auto" />
            <h3 className="text-base font-bold text-slate-300">Revision Queue Clear</h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              You have no active conceptual revision targets. Complete quizzes and problem sets to automatically diagnose areas for reinforcement.
            </p>
          </div>
        ) : (
          revisionData.map(item => (
            <div
              key={item.id}
              className={`p-6 rounded-2xl border transition-all ${
                item.is_reviewed
                  ? 'bg-slate-900/40 border-slate-800 opacity-75'
                  : 'bg-slate-900 border-indigo-700/50 shadow-lg'
              } space-y-4`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant={item.is_reviewed ? 'neutral' : 'warning'}>
                    {item.is_reviewed ? 'Mastery Verified' : 'Needs Reinforcement'}
                  </Badge>
                  <span className="text-2xs font-mono text-slate-400">{item.course_title}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleReviewed(item.id)}
                  className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold"
                >
                  {item.is_reviewed ? 'Mark for Re-study' : 'Mark Reviewed'}
                </button>
              </div>

              <h2 className="text-xl font-bold text-slate-100">{item.topic}</h2>

              <div className="p-3 bg-slate-950 rounded-xl border border-slate-850 text-xs text-slate-300 space-y-1">
                <div className="font-bold text-amber-400 text-2xs uppercase tracking-wider">Diagnostic Trigger:</div>
                <p>{item.reason}</p>
              </div>

              <div className="p-3 bg-indigo-950/30 rounded-xl border border-indigo-800/40 text-xs text-indigo-200 space-y-1">
                <div className="font-bold text-indigo-300 text-2xs uppercase tracking-wider">Recommended Action:</div>
                <p>{item.recommended_action}</p>
              </div>

              <div className="pt-2 flex flex-wrap gap-3">
                <Link to={item.course_slug && item.lesson_slug ? `/courses/${item.course_slug}/lessons/${item.lesson_slug}` : '/student/courses'}>
                  <Button variant="primary" size="sm" icon={BookOpen}>
                    Open Section in Lesson Reader
                  </Button>
                </Link>
                <Link to={`/student/ai-tutor?prompt=Explain%20why%20I%20might%20get%20confused%20by%20${encodeURIComponent(item.topic)}`}>
                  <Button variant="outline" size="sm" icon={Sparkles}>
                    Ask AI Tutor to Test Me
                  </Button>
                </Link>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
