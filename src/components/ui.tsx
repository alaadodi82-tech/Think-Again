import type { ReactNode } from 'react';
import { X, CheckCircle2, AlertTriangle, Info, Sparkles } from 'lucide-react';
import { useApp } from '@/context/AppContext';

export function PageHeader({ title, subtitle, icon }: { title: string; subtitle?: string; icon?: ReactNode }) {
  return (
    <div className="flex items-start gap-4 mb-6 animate-fadeUp">
      {icon && (
        <div className="shrink-0 grid place-items-center w-12 h-12 rounded-2xl bg-primary-500/20 border border-primary-300/30 text-primary-300">
          {icon}
        </div>
      )}
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold">{title}</h1>
        {subtitle && <p className="mt-1 text-sm md:text-base text-ink-muted">{subtitle}</p>}
      </div>
    </div>
  );
}

export function StatCard({ label, value, sub, tone = 'violet' }: { label: string; value: string; sub?: string; tone?: 'violet' | 'success' | 'warning' | 'error' }) {
  const tones: Record<string, string> = {
    violet: 'text-primary-300',
    success: 'text-success-400',
    warning: 'text-warning-400',
    error: 'text-error-400',
  };
  return (
    <div className="card card-hover p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
      <p className={`mt-2 text-3xl font-extrabold ${tones[tone]}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-ink-muted">{sub}</p>}
    </div>
  );
}

export function Progress({ value, tone = 'violet', showLabel }: { value: number; tone?: 'violet' | 'success' | 'warning' | 'error'; showLabel?: boolean }) {
  const colors: Record<string, string> = {
    violet: 'bg-primary-400',
    success: 'bg-success-400',
    warning: 'bg-warning-400',
    error: 'bg-error-400',
  };
  return (
    <div className="flex items-center gap-3">
      <div className="h-2 flex-1 rounded-full bg-white/10 overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-700 ${colors[tone]}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
      {showLabel && <span className="text-xs font-semibold text-ink-muted w-9 text-right">{Math.round(value)}%</span>}
    </div>
  );
}

export function StatusChip({ status }: { status: string }) {
  const map: Record<string, string> = {
    Mastered: 'bg-success-500/15 text-success-300 border border-success-500/30',
    Learning: 'bg-primary-500/15 text-primary-300 border border-primary-300/30',
    'Needs Revision': 'bg-warning-500/15 text-warning-300 border border-warning-500/30',
    Locked: 'bg-white/5 text-ink-muted border border-white/10',
    Ready: 'bg-success-500/15 text-success-300 border border-success-500/30',
    Processing: 'bg-warning-500/15 text-warning-300 border border-warning-500/30',
    strong: 'bg-success-500/15 text-success-300 border border-success-500/30',
    partial: 'bg-warning-500/15 text-warning-300 border border-warning-500/30',
    missing: 'bg-error-500/15 text-error-300 border border-error-500/30',
    misconception: 'bg-error-500/15 text-error-300 border border-error-500/30',
  };
  return <span className={`chip ${map[status] ?? map.Locked}`}>{status}</span>;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className={`relative card p-6 w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} max-h-[85vh] overflow-y-auto scrollbar-thin animate-fadeUp shadow-panel`}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold flex items-center gap-2"><Sparkles size={18} className="text-primary-300" />{title}</h3>
          <button onClick={onClose} className="p-2 rounded-lg text-ink-muted hover:text-ink-text hover:bg-white/10 transition-colors" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Tabs({ tabs, active, onChange }: { tabs: string[]; active: string; onChange: (t: string) => void }) {
  return (
    <div className="flex gap-1 p-1 rounded-xl bg-ink-bg2 border border-white/10 overflow-x-auto scrollbar-thin">
      {tabs.map(t => (
        <button
          key={t}
          onClick={() => onChange(t)}
          className={`px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-all ${
            active === t ? 'bg-primary-500 text-white shadow-glow' : 'text-ink-muted hover:text-ink-text hover:bg-white/5'
          }`}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <div className="card p-10 text-center">
      <div className="mx-auto w-14 h-14 grid place-items-center rounded-2xl bg-primary-500/15 text-primary-300 mb-4">{icon}</div>
      <h3 className="font-bold">{title}</h3>
      <p className="mt-1 text-sm text-ink-muted max-w-sm mx-auto">{body}</p>
    </div>
  );
}

export function ToolCard({ icon, title, desc, action }: { icon: ReactNode; title: string; desc: string; action: ReactNode }) {
  return (
    <div className="card card-hover p-5 flex flex-col">
      <div className="w-11 h-11 grid place-items-center rounded-xl bg-primary-500/15 text-primary-300 mb-3">{icon}</div>
      <h3 className="font-bold">{title}</h3>
      <p className="mt-1 text-sm text-ink-muted flex-1">{desc}</p>
      <div className="mt-4">{action}</div>
    </div>
  );
}

export function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-xs">
      {toasts.map(t => (
        <div
          key={t.id}
          className={`card px-4 py-3 flex items-center gap-2.5 text-sm shadow-panel animate-fadeUp ${
            t.tone === 'success' ? 'border-success-500/40' : t.tone === 'error' ? 'border-error-500/40' : 'border-primary-300/40'
          }`}
        >
          {t.tone === 'success' ? <CheckCircle2 size={18} className="text-success-400 shrink-0" />
            : t.tone === 'error' ? <AlertTriangle size={18} className="text-error-400 shrink-0" />
            : <Info size={18} className="text-primary-300 shrink-0" />}
          <span className="text-ink-body">{t.text}</span>
        </div>
      ))}
    </div>
  );
}
