import { Bot, TrendingUp, Target, Zap, Award } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { PageHeader, StatCard, Progress, Tabs } from '@/components/ui';
import { BarChart, SparkLine } from '@/components/charts';
import { subjectMastery, quizHistory, strengths, weaknesses, revisionToday } from '@/lib/content';

export default function ProgressPage() {
  const { profile, tr } = useApp();
  const overall = Math.round(subjectMastery.reduce((s, m) => s + m.mastery, 0) / subjectMastery.length);

  return (
    <div className="space-y-6">
      <PageHeader title={tr('nav.progress', 'My Progress')} subtitle="Real understanding — not just hours studied." icon={<TrendingUp size={22} />} />

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard label="Overall Mastery" value={`${overall}%`} sub="Understanding-based" />
        <StatCard label="Mastered Topics" value="14" tone="success" />
        <StatCard label="In Progress" value="6" />
        <StatCard label="Needs Revision" value="3" tone="warning" />
      </div>

      <Tabs tabs={['Overview', 'Performance', 'AI Learning Report']} active="Overview" onChange={() => undefined} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-6">
          <h3 className="font-bold mb-4">Subject progress</h3>
          <div className="space-y-4">
            {subjectMastery.map(s => (
              <div key={s.subject}>
                <div className="flex justify-between text-sm mb-1"><span className="font-semibold">{s.subject}</span><span className="text-ink-muted">{s.mastery}%</span></div>
                <Progress value={s.mastery} tone={s.mastery >= 65 ? 'success' : s.mastery >= 50 ? 'violet' : 'warning'} />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-3 mt-6 text-center">
            <div className="rounded-xl bg-success-500/10 border border-success-500/25 p-3">
              <p className="text-xl font-extrabold text-success-300">14</p><p className="text-[11px] text-ink-muted">Mastered</p>
            </div>
            <div className="rounded-xl bg-primary-500/10 border border-primary-300/25 p-3">
              <p className="text-xl font-extrabold text-primary-300">6</p><p className="text-[11px] text-ink-muted">In progress</p>
            </div>
            <div className="rounded-xl bg-warning-500/10 border border-warning-500/25 p-3">
              <p className="text-xl font-extrabold text-warning-300">3</p><p className="text-[11px] text-ink-muted">Revision</p>
            </div>
          </div>
        </div>

        <div className="card p-6">
          <h3 className="font-bold mb-4 flex items-center gap-2"><DonutMini /> Understanding trend</h3>
          <SparkLine points={quizHistory.map(q => q.score).reverse()} />
          <p className="text-xs text-ink-muted mt-2">Quiz scores over recent assessments — the trend matters more than any single result.</p>
          <div className="mt-4"><BarChart data={subjectMastery.map(s => ({ label: s.subject, value: s.mastery }))} /></div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="card p-6">
          <h3 className="font-bold flex items-center gap-2 mb-4"><Award size={17} className="text-success-400" /> Strengths</h3>
          {strengths.map(s => (
            <div key={s.area} className="mb-3">
              <div className="flex justify-between text-sm mb-1"><span>{s.area}</span><span className="text-success-300 font-semibold">{s.score}%</span></div>
              <Progress value={s.score} tone="success" />
            </div>
          ))}
        </div>
        <div className="card p-6">
          <h3 className="font-bold flex items-center gap-2 mb-4"><Target size={17} className="text-error-400" /> Weaknesses</h3>
          {weaknesses.map(s => (
            <div key={s.area} className="mb-3">
              <div className="flex justify-between text-sm mb-1"><span>{s.area}</span><span className="text-error-300 font-semibold">{s.score}%</span></div>
              <Progress value={s.score} tone="error" />
            </div>
          ))}
        </div>
        <div className="card p-6">
          <h3 className="font-bold flex items-center gap-2 mb-4"><Zap size={17} className="text-primary-300" /> Feature activity</h3>
          <div className="space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-ink-muted">Quiz average</span><span className="font-bold">72%</span></div>
            <div className="flex justify-between"><span className="text-ink-muted">Detective accuracy</span><span className="font-bold">82%</span></div>
            <div className="flex justify-between"><span className="text-ink-muted">Lab experiments done</span><span className="font-bold">7</span></div>
            <div className="flex justify-between"><span className="text-ink-muted">Teach-Back score</span><span className="font-bold">88%</span></div>
            <div className="flex justify-between"><span className="text-ink-muted">Revision sessions</span><span className="font-bold">12</span></div>
          </div>
        </div>
      </div>

      <div className="card p-6">
        <h3 className="font-bold flex items-center gap-2 mb-4"><Bot size={18} className="text-primary-300" /> AI-generated learning report</h3>
        <p className="text-sm text-ink-body">
          {profile?.nickname ?? 'Layla'}, your strongest gains this month came from {subjectMastery[0].subject} (+12% mastery), driven by consistent quiz practice and one Detective challenge.
          Wave calculations remain your weakest area — the trend line dipped after Nov 14. Your revision queue already prioritises it: two short sessions this week should restore it above 65%.
          Your Detective accuracy of 82% shows strong critical thinking; keep catching those planted mistakes — it directly improves exam error-spotting.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {revisionToday.slice(0, 3).map(r => (
            <span key={r.topic} className="chip bg-primary-500/15 text-primary-300 border border-primary-300/30">Next: {r.topic}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

function DonutMini() { return <span />; }
