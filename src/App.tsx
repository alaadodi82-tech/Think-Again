import { Component, useState, type ErrorInfo, type ReactNode } from 'react';
import {
  LayoutDashboard, Bot, Map as MapIcon, FlaskConical, Search, ClipboardList,
  TrendingUp, BookOpen, Layers, Settings, Brain, ChevronLeft, Menu, X,
  Sun, Moon, Focus, PartyPopper,
} from 'lucide-react';
import { useApp, type Page } from '@/context/AppContext';
import { AppProvider } from '@/context/AppContext';
import { Toasts } from '@/components/ui';
import Dashboard from '@/pages/Dashboard';
import Tutor from '@/pages/Tutor';
import LearningMap from '@/pages/LearningMap';
import Laboratory from '@/pages/Laboratory';
import Detective from '@/pages/Detective';
import Practice from '@/pages/Practice';
import ProgressPage from '@/pages/Progress';
import { Tools } from '@/pages/Tools';
import Textbooks from '@/pages/Textbooks';
import SettingsPage from '@/pages/Settings';

const navItems: { page: Page; key: string; label: string; icon: typeof LayoutDashboard }[] = [
  { page: 'dashboard', key: 'nav.dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { page: 'tutor', key: 'nav.tutor', label: 'AI Tutor', icon: Bot },
  { page: 'map', key: 'nav.map', label: 'Learning Map', icon: MapIcon },
  { page: 'lab', key: 'nav.lab', label: 'Virtual Laboratory', icon: FlaskConical },
  { page: 'detective', key: 'nav.detective', label: 'Be the Detective', icon: Search },
  { page: 'practice', key: 'nav.practice', label: 'Practice & Assess', icon: ClipboardList },
  { page: 'progress', key: 'nav.progress', label: 'My Progress', icon: TrendingUp },
  { page: 'textbooks', key: 'nav.textbooks', label: 'My Textbooks', icon: BookOpen },
  { page: 'tools', key: 'nav.tools', label: 'Learning Tools', icon: Layers },
];

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ThinkAgain] Render error:', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-screen bg-ink-bg text-ink-text flex items-center justify-center p-6">
        <div className="card p-6 max-w-md w-full space-y-4">
          <h1 className="text-xl font-bold">Something went wrong</h1>
          <p className="text-sm text-ink-muted">
            {this.state.error.message || 'An unexpected display error occurred.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-primary"
              onClick={() => window.location.reload()}
            >
              Reload page
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                try {
                  window.localStorage.removeItem('thinkagain_workspace_profile_v1');
                } catch {
                  /* ignore */
                }
                window.location.reload();
              }}
            >
              Reset workspace & reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </AppErrorBoundary>
  );
}

function AppShell() {
  const { page, go, profile, theme, toggleTheme, focusMode, toggleFocusMode, playful, tr } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const PageBody = {
    dashboard: Dashboard, tutor: Tutor, map: LearningMap, lab: Laboratory,
    detective: Detective, practice: Practice, progress: ProgressPage,
    textbooks: Textbooks, tools: Tools, settings: SettingsPage,
  }[page];

  const displayName = profile?.nickname || profile?.full_name || 'Student';
  const initials = displayName.slice(0, 2).toUpperCase();

  return (
    <div className="min-h-screen bg-ink-bg flex">
      <Toasts />

      {/* Mobile overlay */}
      {mobileOpen && <div className="fixed inset-0 bg-black/60 z-40 lg:hidden" onClick={() => setMobileOpen(false)} />}

      <aside className={`fixed lg:sticky top-0 z-50 h-screen shrink-0 transition-all duration-300 flex flex-col bg-ink-card border-r border-white/10 ${
        collapsed ? 'w-[76px]' : 'w-64'
      } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="flex items-center gap-3 p-5">
          <div className="w-10 h-10 rounded-xl bg-primary-500 grid place-items-center shrink-0 shadow-glow">
            <Brain size={20} className="text-white" />
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="font-extrabold tracking-tight leading-none">Think<span className="text-gradient">Again</span></p>
              <p className="text-[10px] text-ink-muted mt-1">{tr('nav.tagline', 'Learn step by step')}</p>
            </div>
          )}
          <button className="lg:hidden p-1.5 text-ink-muted hover:text-ink-text" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X size={18} /></button>
        </div>

        <nav className="flex-1 overflow-y-auto scrollbar-thin px-3 py-2 space-y-1">
          {navItems.map(item => {
            const Icon = item.icon;
            const active = page === item.page;
            const itemLabel = tr(item.key, item.label);
            return (
              <button
                key={item.page}
                onClick={() => { go(item.page); setMobileOpen(false); }}
                title={itemLabel}
                className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all ${
                  active ? 'bg-primary-500 text-white shadow-glow' : 'text-ink-muted hover:text-ink-text hover:bg-white/5'
                }`}
              >
                <Icon size={19} className="shrink-0" />
                {!collapsed && <span className="truncate">{itemLabel}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-1">
          <button
            onClick={() => { go('settings'); setMobileOpen(false); }}
            className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all ${page === 'settings' ? 'bg-primary-500 text-white' : 'text-ink-muted hover:text-ink-text hover:bg-white/5'}`}
          >
            <Settings size={19} className="shrink-0" />
            {!collapsed && <span>{tr('nav.settings', 'Settings')}</span>}
          </button>
          <div className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${collapsed ? 'justify-center' : ''}`}>
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary-400 to-primary-600 grid place-items-center text-white text-xs font-bold shrink-0">
              {initials}
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold truncate">{displayName}</p>
                <p className="text-[11px] text-ink-muted truncate">{profile?.grade ?? 'Grade 9'}</p>
              </div>
            )}
          </div>
          <button
            onClick={() => setCollapsed(c => !c)}
            className="hidden lg:flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-semibold text-ink-muted hover:text-ink-text hover:bg-white/5 transition-all"
          >
            <ChevronLeft size={16} className={`transition-transform ${collapsed ? 'rotate-180' : ''}`} />
            {!collapsed && 'Collapse'}
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 px-4 md:px-8 h-16 border-b border-white/10 bg-ink-bg/90 backdrop-blur">
          <button className="lg:hidden btn-ghost !p-2.5" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu size={18} /></button>
          <p className="text-sm font-bold text-ink-muted hidden md:block">
            {(() => {
              const found = navItems.find(n => n.page === page);
              return found ? tr(found.key, found.label) : tr('nav.settings', 'Settings');
            })()}
          </p>
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={toggleFocusMode}
              className={`chip border transition-all ${!playful ? 'bg-primary-500/20 text-primary-300 border-primary-300/40' : 'bg-warning-500/10 text-warning-300 border-warning-500/30'}`}
              title="Switch learning mode"
            >
              {focusMode ? <><Focus size={13} /> {tr('mode.focus', 'Focus')}</> : <><PartyPopper size={13} /> {tr('mode.playful', 'Playful')}</>}
            </button>
            <button
              onClick={toggleTheme}
              className="btn-ghost !p-2.5"
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {theme === 'dark' ? <Moon size={17} /> : <Sun size={17} />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-8 max-w-[1500px] w-full mx-auto">
          <PageBody />
        </main>
      </div>
    </div>
  );
}
