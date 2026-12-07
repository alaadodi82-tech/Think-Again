import { useEffect, useState } from 'react';
import { Settings as SettingsIcon, Sun, Moon, Focus, PartyPopper, Bell, User, Globe, Save, Plus, Check } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { PageHeader } from '@/components/ui';
import { curriculumOptions, subjectOptions, gradeOptions, countryOptions } from '@/lib/content';
import { buildAvailableSubjects, languageOptions } from '@/lib/i18n';

export default function SettingsPage() {
  const { profile, updateProfile, theme, playful, toast, tr } = useApp();
  const initialLang = profile?.language ?? 'en';
  const isPresetLang = languageOptions.some(l => l.code === initialLang);
  const [form, setForm] = useState({
    full_name: profile?.full_name ?? '', nickname: profile?.nickname ?? '',
    age: profile?.age ?? 14, grade: profile?.grade ?? 'Grade 9',
    country: profile?.country ?? 'Saudi Arabia', curriculum: profile?.curriculum ?? 'British Curriculum / IGCSE',
    language: initialLang,
  });
  const [customSubject, setCustomSubject] = useState('');
  const [customLangInput, setCustomLangInput] = useState(isPresetLang ? '' : initialLang);
  const [customLangMode, setCustomLangMode] = useState(!isPresetLang);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (dirty || !profile) return;
    const lang = profile.language ?? 'en';
    const preset = languageOptions.some(l => l.code === lang);
    setForm({
      full_name: profile.full_name ?? '',
      nickname: profile.nickname ?? '',
      age: profile.age ?? 14,
      grade: profile.grade ?? 'Grade 9',
      country: profile.country ?? 'Saudi Arabia',
      curriculum: profile.curriculum ?? 'British Curriculum / IGCSE',
      language: lang,
    });
    setCustomLangMode(!preset);
    setCustomLangInput(preset ? '' : lang);
  }, [profile, dirty]);

  const set = (k: keyof typeof form, v: string | number) => {
    setDirty(true);
    setForm(f => ({ ...f, [k]: v }));
  };

  const toggleSubject = (s: string) => {
    if (!profile) return;
    const next = profile.subjects.includes(s) ? profile.subjects.filter(x => x !== s) : [...profile.subjects, s];
    updateProfile({ subjects: next });
  };

  const addCustomSubject = () => {
    const clean = customSubject.trim();
    if (!clean || !profile) return;
    if (!profile.subjects.some(s => s.toLowerCase() === clean.toLowerCase())) {
      updateProfile({ subjects: [...profile.subjects, clean] });
    }
    setCustomSubject('');
  };

  const save = async () => {
    const finalLanguage = customLangMode ? (customLangInput.trim() || 'en') : form.language;
    await updateProfile({
      ...form,
      language: finalLanguage,
      curriculum: form.curriculum === 'Other' ? form.curriculum : form.curriculum,
    });
    toast({ text: 'Settings saved', tone: 'success' });
  };

  const allSubjects = buildAvailableSubjects(profile?.subjects, subjectOptions);

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader title={tr('nav.settings', 'Settings')} subtitle={tr('settings.subtitle')} icon={<SettingsIcon size={22} />} />

      <div className="card p-6">
        <h3 className="font-bold flex items-center gap-2 mb-4"><User size={18} className="text-primary-300" /> Personal information</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div><label className="label">Full name</label><input className="input" value={form.full_name} onChange={e => set('full_name', e.target.value)} /></div>
          <div><label className="label">Nickname</label><input className="input" value={form.nickname} onChange={e => set('nickname', e.target.value)} /></div>
          <div><label className="label">Age</label><input className="input" type="number" value={form.age} onChange={e => set('age', Number(e.target.value))} /></div>
          <div>
            <label className="label">Grade</label>
            <select className="select" value={form.grade} onChange={e => set('grade', e.target.value)}>{gradeOptions.map(g => <option key={g}>{g}</option>)}</select>
          </div>
          <div>
            <label className="label">Country</label>
            <select className="select" value={form.country} onChange={e => set('country', e.target.value)}>{countryOptions.map(c => <option key={c}>{c}</option>)}</select>
          </div>
          <div>
            <label className="label">Curriculum</label>
            <select className="select" value={form.curriculum} onChange={e => set('curriculum', e.target.value)}>{curriculumOptions.map(c => <option key={c}>{c}</option>)}</select>
          </div>
        </div>
      </div>

      <div className="card p-6">
        <h3 className="font-bold flex items-center gap-2 mb-4"><Globe size={18} className="text-primary-300" /> Subjects &amp; language</h3>
        <div className="flex flex-wrap gap-2 mb-4">
          {allSubjects.map(s => {
            const on = profile?.subjects.includes(s);
            return (
              <button key={s} onClick={() => toggleSubject(s)} className={`chip transition-all ${on ? 'bg-primary-500 text-white' : 'bg-white/5 text-ink-muted border border-white/10 hover:border-primary-300/40'}`}>
                {on && <Check size={12} />} {s}
              </button>
            );
          })}
        </div>
        <div className="flex gap-2 mb-5 max-w-md">
          <input
            className="input !py-2 text-xs flex-1"
            placeholder="Add any custom subject (e.g. Psychology, Latin, Philosophy…)"
            value={customSubject}
            onChange={e => setCustomSubject(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomSubject(); } }}
          />
          <button type="button" className="btn-secondary text-xs shrink-0" onClick={addCustomSubject}>
            <Plus size={14} /> Add
          </button>
        </div>

        <label className="label">{tr('common.language', 'Preferred learning language')}</label>
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
          <select
            className="select max-w-xs"
            value={customLangMode ? 'other' : form.language}
            onChange={e => {
              const val = e.target.value;
              if (val === 'other') {
                setCustomLangMode(true);
                if (customLangInput.trim()) {
                  set('language', customLangInput.trim());
                  updateProfile({ language: customLangInput.trim() });
                }
              } else {
                setCustomLangMode(false);
                set('language', val);
                updateProfile({ language: val });
              }
            }}
          >
            {languageOptions.map(l => (
              <option key={l.code} value={l.code}>{l.nativeLabel}</option>
            ))}
            <option value="other">Other language…</option>
          </select>
          {customLangMode && (
            <div className="flex gap-2 flex-1 max-w-xs">
              <input
                className="input !py-2 text-xs"
                placeholder="e.g. Turkish, Urdu, Italian"
                value={customLangInput}
                onChange={e => setCustomLangInput(e.target.value)}
              />
              <button
                type="button"
                className="btn-secondary text-xs shrink-0"
                onClick={() => {
                  const clean = customLangInput.trim();
                  if (!clean) return;
                  set('language', clean);
                  updateProfile({ language: clean });
                  toast({ text: `Language updated to ${clean}`, tone: 'success' });
                }}
              >
                Apply
              </button>
            </div>
          )}
        </div>
        <p className="mt-2 text-xs text-ink-muted">
          Shapes explanations, quizzes, feedback, learning maps, virtual labs, detective cases, and revision tools.
        </p>
      </div>

      <div className="card p-6">
        <h3 className="font-bold mb-4">Appearance &amp; learning mode</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button type="button" onClick={() => updateProfile({ theme: 'dark' })} className={`rounded-2xl border p-5 text-left transition-all ${theme === 'dark' ? 'border-primary-400/70 bg-primary-500/10 shadow-glow' : 'border-white/10 bg-ink-bg2'}`}>
            <Moon size={20} className="text-primary-300" />
            <p className="mt-2 font-bold">Dark Mode</p>
            <p className="text-xs text-ink-muted mt-1">Deep purple interface (currently {theme === 'dark' ? 'on' : 'off'})</p>
          </button>
          <button type="button" onClick={() => updateProfile({ theme: 'light' })} className={`rounded-2xl border p-5 text-left transition-all ${theme === 'light' ? 'border-primary-400/70 bg-primary-500/10 shadow-glow' : 'border-white/10 bg-ink-bg2'}`}>
            <Sun size={20} className="text-warning-300" />
            <p className="mt-2 font-bold">Light Mode</p>
            <p className="text-xs text-ink-muted mt-1">Bright, high-contrast interface (currently {theme === 'light' ? 'on' : 'off'})</p>
          </button>
          <button type="button" onClick={() => updateProfile({ focus_mode: true })} className={`rounded-2xl border p-5 text-left transition-all ${!playful ? 'border-primary-400/70 bg-primary-500/10' : 'border-white/10 bg-ink-bg2'}`}>
            <Focus size={20} className="text-primary-300" />
            <p className="mt-2 font-bold">Focus Mode</p>
            <p className="text-xs text-ink-muted mt-1">Calm, minimal-distraction learning</p>
          </button>
          <button type="button" onClick={() => updateProfile({ focus_mode: false })} className={`rounded-2xl border p-5 text-left transition-all ${playful ? 'border-primary-400/70 bg-primary-500/10' : 'border-white/10 bg-ink-bg2'}`}>
            <PartyPopper size={20} className="text-warning-300" />
            <p className="mt-2 font-bold">Playful Mode</p>
            <p className="text-xs text-ink-muted mt-1">Friendly feedback and encouraging messages</p>
          </button>
        </div>
      </div>

      <div className="card p-6">
        <h3 className="font-bold flex items-center gap-2 mb-4"><Bell size={18} className="text-primary-300" /> Notification preferences</h3>
        <div className="space-y-3">
          <label className="flex items-center justify-between rounded-xl bg-ink-bg2 border border-white/10 p-4 cursor-pointer">
            <span><span className="block text-sm font-semibold">Email reminders</span><span className="text-xs text-ink-muted">Revision reminders and weekly summaries</span></span>
            <input type="checkbox" className="w-5 h-5 accent-[#9F7BE0]" checked={profile?.email_notifications ?? true} onChange={e => updateProfile({ email_notifications: e.target.checked })} />
          </label>
          <label className="flex items-center justify-between rounded-xl bg-ink-bg2 border border-white/10 p-4 cursor-pointer">
            <span><span className="block text-sm font-semibold">Product updates</span><span className="text-xs text-ink-muted">New experiments and features</span></span>
            <input type="checkbox" className="w-5 h-5 accent-[#9F7BE0]" checked={profile?.product_updates ?? false} onChange={e => updateProfile({ product_updates: e.target.checked })} />
          </label>
        </div>
      </div>

      <button className="btn-primary px-8" onClick={save}><Save size={16} /> Save changes</button>
    </div>
  );
}
