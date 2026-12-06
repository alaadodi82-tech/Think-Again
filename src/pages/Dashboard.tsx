import { useEffect, useMemo, useState } from 'react';
import {
  PlayCircle, Map as MapIcon, FlaskConical, Search, BookOpenCheck, Clock,
  Sparkles, ArrowRight, TrendingUp, Flame, Target,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { PageHeader, StatCard, Progress } from '@/components/ui';
import { Donut } from '@/components/charts';
import { subjectMastery, revisionToday } from '@/lib/content';
import { classifyRevisionItem, type RevisionScheduleItem } from '@/lib/spaced-repetition';
import { loadRevisionSchedule } from '@/lib/study-store';

export default function Dashboard() {
  const { profile, activities, activitiesLoading, go, openTool, t, tr } = useApp();
  const name = profile?.nickname ?? 'Layla';
  const [scheduledRevisions, setScheduledRevisions] = useState<RevisionScheduleItem[]>([]);

  useEffect(() => {
    loadRevisionSchedule().then(setScheduledRevisions).catch(() => undefined);
  }, []);

  const counts = useMemo(() => ({ mastered: 14, learning: 6, revision: 3, locked: 5 }), []);
  void counts;

  const masteryBySubject = subjectMastery;
  const overall = Math.round(masteryBySubject.reduce((s, m) => s + m.mastery, 0) / masteryBySubject.length);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${t('Hello', 'مرحبا')}, ${name}! · ${tr('nav.dashboard', 'Dashboard')}`}
        subtitle={`${profile?.grade ?? 'Grade 9'} · ${profile?.curriculum ?? 'British Curriculum / IGCSE'}`}
        icon={<Sparkles size={22} />}
      />

      <div className="card p-6 relative overflow-hidden animate-fadeUp">
        <div className="absolute -top-20 -right-20 w-64 h-64 rounded-full bg-primary-500/20 blur-3xl" />
        <div className="relative flex flex-col md:flex-row md:items-center gap-6 justify-between">
          <div>
            <p className="chip bg-primary-500/15 text-primary-300 border border-primary-300/30 w-fit">
              <Flame size={13} /> Continue Learning
            </p>
            <h2 className="mt-3 text-xl md:text-2xl font-bold">Biology — Cell Respiration</h2>
            <p className="mt-1 text-sm text-ink-muted max-w-md">
              You are 58% through this topic. Next: compare aerobic and anaerobic respiration.
            </p>
            <div className="mt-4 max-w-xs"><Progress value={58} showLabel /></div>
          </div>
          <div className="flex flex-col gap-2">
            <button className="btn-primary px-6" onClick={() => go('tutor')}>{t('Continue Learning', 'متابعة التعلم')} <PlayCircle size={18} /></button>
            <button className="btn-ghost" onClick={() => go('map', 'n-cellrespiration')}>Open in Learning Map <MapIcon size={16} /></button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard label="Overall Progress" value={`${overall}%`} sub="Across 4 subjects" />
        <StatCard label="Mastered Concepts" value="14" tone="success" sub="Ready for exam questions" />
        <StatCard label="Currently Studying" value="6" sub="Active learning topics" />
        <StatCard label="Needs Revision" value="3" tone="warning" sub="Scheduled this week" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="card p-6 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold flex items-center gap-2"><TrendingUp size={18} className="text-primary-300" /> Learning Overview</h3>
            <button className="text-xs font-semibold text-primary-300 hover:underline" onClick={() => go('progress')}>Full report</button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
            <Donut value={overall} label="Overall mastery" />
            <div className="space-y-4">
              {masteryBySubject.map(s => (
                <div key={s.subject}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="font-semibold">{s.subject}</span>
                    <span className="text-ink-muted">{s.mastery}%</span>
                  </div>
                  <Progress value={s.mastery} tone={s.mastery >= 65 ? 'success' : s.mastery >= 50 ? 'violet' : 'warning'} />
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card p-6">
          <h3 className="font-bold flex items-center gap-2 mb-4"><MapIcon size={18} className="text-primary-300" /> Learning Map Preview</h3>
          <button onClick={() => go('map')} className="block w-full text-left group">
            <div className="relative h-44 rounded-xl bg-ink-bg2 border border-white/10 overflow-hidden">
              <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full">
                {[
                  [22, 30, 40, 42], [40, 42, 58, 30], [58, 30, 74, 48], [40, 42, 46, 66],
                ].map(([x1, y1, x2, y2], i) => (
                  <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(182,154,239,0.35)" strokeWidth="0.8" />
                ))}
                {[
                  [22, 30, '#4CC98D'], [40, 42, '#9F7BE0'], [58, 30, '#4CC98D'], [74, 48, '#F5B04C'], [46, 66, '#6F6390'],
                ].map(([x, y, c], i) => (
                  <circle key={i} cx={x as number} cy={y as number} r="4.5" fill={c as string} opacity="0.9" />
                ))}
              </svg>
              <div className="absolute inset-0 grid place-items-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/40">
                <span className="chip bg-primary-500 text-white">Open full map <MapIcon size={14} /></span>
              </div>
            </div>
          </button>
          <p className="mt-3 text-xs text-ink-muted">5 of 15 concepts mastered · 2 ready to unlock</p>
        </div>
      </div>

      <div>
        <h3 className="font-bold flex items-center gap-2 mb-4"><Target size={18} className="text-primary-300" /> Recommended For You</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[
            { icon: <BookOpenCheck size={18} />, title: 'Review a difficult concept', body: 'Wave calculations tripped you up in your last quiz. A 10-minute targeted review is ready.', cta: 'Review now', page: 'tutor' as const },
            { icon: <FlaskConical size={18} />, title: 'Try a virtual experiment', body: 'Explore how light intensity changes photosynthesis in the Virtual Laboratory.', cta: 'Open experiment', page: 'lab' as const },
            { icon: <Search size={18} />, title: 'Complete a Detective challenge', body: 'A new case is open: catch the AI making 3 mistakes about enzymes.', cta: 'Start investigation', page: 'detective' as const },
            { icon: <PlayCircle size={18} />, title: 'Practise a specific topic', body: 'Generate 5 questions on Algebraic Fractions at your level.', cta: 'Practise now', page: 'practice' as const },
          ].map(r => (
            <div key={r.title} className="card card-hover p-5 flex flex-col">
              <div className="w-10 h-10 grid place-items-center rounded-xl bg-primary-500/15 text-primary-300">{r.icon}</div>
              <h4 className="mt-3 font-bold text-sm">{r.title}</h4>
              <p className="mt-1 text-xs text-ink-muted flex-1">{r.body}</p>
              <button className="btn-secondary mt-4 text-xs" onClick={() => go(r.page)}>{r.cta} <ArrowRight size={14} /></button>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold flex items-center gap-2"><Clock size={18} className="text-primary-300" /> Revision Reminder</h3>
            <button
              className="text-xs font-semibold text-primary-300 hover:underline"
              onClick={() => openTool({ targetTab: 'Revision Scheduler' })}
            >
              Open scheduler
            </button>
          </div>
          <div className="space-y-3">
            {scheduledRevisions.length > 0 ? (
              scheduledRevisions
                .filter(it => it.status !== 'completed')
                .slice(0, 3)
                .map(it => {
                  const bucket = classifyRevisionItem(it);
                  return (
                    <div key={it.id} className="flex items-start justify-between gap-3 rounded-xl bg-ink-bg2 border border-white/10 p-3">
                      <div>
                        <p className="font-semibold text-sm">{it.topic} <span className="text-[11px] text-primary-300">· {it.subject}</span></p>
                        <p className="text-xs text-ink-muted mt-0.5">
                          Next review: {it.nextReviewAt} · Last score {it.lastScore}%
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openTool({ targetTab: 'Revision Scheduler', topic: it.topic, subject: it.subject })}
                        className={`chip shrink-0 ${
                          bucket === 'overdue'
                            ? 'bg-error-500/15 text-error-300 border border-error-500/30'
                            : bucket === 'today'
                              ? 'bg-warning-500/15 text-warning-300 border border-warning-500/30'
                              : 'bg-primary-500/15 text-primary-300 border border-primary-300/30'
                        }`}
                      >
                        {bucket === 'overdue' ? 'Overdue · Revise' : bucket === 'today' ? 'Today · Revise' : it.nextReviewAt}
                      </button>
                    </div>
                  );
                })
            ) : (
              revisionToday.map(r => (
                <div key={r.topic} className="flex items-start justify-between gap-3 rounded-xl bg-ink-bg2 border border-white/10 p-3">
                  <div>
                    <p className="font-semibold text-sm">{r.topic}</p>
                    <p className="text-xs text-ink-muted mt-0.5">{r.reason}</p>
                  </div>
                  <span className={`chip shrink-0 ${r.urgency === 'high' ? 'bg-error-500/15 text-error-300 border border-error-500/30' : r.urgency === 'medium' ? 'bg-warning-500/15 text-warning-300 border border-warning-500/30' : 'bg-white/5 text-ink-muted border border-white/10'}`}>
                    {r.urgency === 'high' ? 'Today' : r.urgency === 'medium' ? 'Soon' : 'Scheduled'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card p-6">
          <h3 className="font-bold flex items-center gap-2 mb-4"><Sparkles size={18} className="text-primary-300" /> Recent Activity</h3>
          {activitiesLoading || activities.length === 0 ? (
            <div className="space-y-2">{[0, 1, 2].map(i => <div key={i} className="skeleton h-10" />)}</div>
          ) : (
            <div className="space-y-2.5">
              {activities.slice(0, 5).map(a => (
                <div key={a.id} className="flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{a.title}</p>
                    <p className="text-xs text-ink-muted">{new Date(a.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · {a.kind}</p>
                  </div>
                  {a.score != null && <span className="chip bg-primary-500/15 text-primary-300 border border-primary-300/30 shrink-0">{a.score}%</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
