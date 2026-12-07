import { useEffect, useRef, useState } from 'react';
import {
  Map as MapIcon, Wand2, ListChecks, Network, Loader2, AlertTriangle, ArrowRight,
  GraduationCap, FlaskConical, RefreshCcw, CheckCircle2, Trash2, Lock, Check, CalendarClock, RefreshCw,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { PageHeader, Progress } from '@/components/ui';
import { subjectOptions } from '@/lib/content';
import { type GeneratedMap, type GeneratedChecklist } from '@/lib/generate';
import { saveGeneratedMap, loadGeneratedMaps, deleteGeneratedMap, type SavedMap } from '@/lib/supabase';
import { buildProfilePayload, formatAiErrorMessage, postAiJson } from '@/lib/ai-client';
import { buildAvailableSubjects, languageOptions } from '@/lib/i18n';
import { createInitialScheduleItem } from '@/lib/spaced-repetition';
import { loadRevisionSchedule, persistRevisionSchedule } from '@/lib/study-store';

type Mode = 'concept-map' | 'checklist';

export default function LearningMap() {
  const { profile, logActivity, toast, tr, go } = useApp();
  const [topic, setTopic] = useState('');
  const [subjectChoice, setSubjectChoice] = useState('auto');
  const [customSubject, setCustomSubject] = useState('');
  const [lang, setLang] = useState(profile?.language ?? 'en');
  const [mode, setMode] = useState<Mode>('concept-map');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [map, setMap] = useState<GeneratedMap | null>(null);
  const [checklist, setChecklist] = useState<GeneratedChecklist | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedMap[]>([]);
  const [progress, setProgress] = useState<Record<string, 'learning' | 'done' | 'revision'>>({});
  const generatingRef = useRef(false);

  useEffect(() => { loadGeneratedMaps().then(setSaved).catch(() => undefined); }, []);
  useEffect(() => { if (profile?.language) setLang(profile.language); }, [profile?.language]);

  const allSubjects = buildAvailableSubjects(profile?.subjects, subjectOptions);
  const resolvedSubject = subjectChoice === 'custom' ? customSubject.trim() : subjectChoice;

  const generate = async (overrideTopic?: string, overrideMode?: Mode) => {
    if (generatingRef.current) return;
    const clean = (overrideTopic ?? topic).trim();
    const activeMode = overrideMode ?? mode;
    if (clean.length < 2) {
      setGenError('Type a topic first — any subject, any idea you want to understand.');
      return;
    }
    generatingRef.current = true;
    setGenerating(true);
    setGenError(null);
    try {
      if (activeMode === 'concept-map') {
        const m = await postAiJson<GeneratedMap>('/api/ai/learning-map', {
          topic: clean,
          subject: resolvedSubject === 'auto' ? undefined : resolvedSubject,
          mode: 'concept-map',
          language: lang,
          profile: buildProfilePayload(profile),
        });
        if (!m || !Array.isArray(m.nodes) || m.nodes.length === 0) {
          throw new Error('No concept map nodes were generated. Please try again.');
        }
        setMap(m); setChecklist(null); setSelected(null); setProgress({});
        const s = await saveGeneratedMap(m.topic || clean, 'concept-map', profile?.grade ?? '', profile?.curriculum ?? '', m);
        if (s) setSaved(prev => [s, ...prev].slice(0, 8));
      } else {
        const c = await postAiJson<GeneratedChecklist>('/api/ai/learning-map', {
          topic: clean,
          subject: resolvedSubject === 'auto' ? undefined : resolvedSubject,
          mode: 'checklist',
          language: lang,
          profile: buildProfilePayload(profile),
        });
        if (!c || !Array.isArray(c.items) || c.items.length === 0) {
          throw new Error('No checklist items were generated. Please try again.');
        }
        setChecklist(c); setMap(null); setSelected(null); setProgress({});
        const s = await saveGeneratedMap(c.topic || clean, 'checklist', profile?.grade ?? '', profile?.curriculum ?? '', c);
        if (s) setSaved(prev => [s, ...prev].slice(0, 8));
      }
      logActivity({
        kind: 'lesson',
        title: `Generated learning ${activeMode === 'concept-map' ? 'map' : 'checklist'}: ${clean}`,
        subject: resolvedSubject === 'auto' ? undefined : resolvedSubject,
      });
    } catch (err) {
      const msg = formatAiErrorMessage(err, 'Generation failed. Try rewording your topic.');
      setGenError(msg);
      toast({ text: msg, tone: 'error' });
    } finally {
      generatingRef.current = false;
      setGenerating(false);
    }
  };

  const openSaved = (item: SavedMap) => {
    setTopic(item.topic);
    setMode(item.mode as Mode);
    setSelected(null);
    setProgress({});
    const payload = item.payload as GeneratedMap | GeneratedChecklist | null;
    if (item.mode === 'concept-map' && payload && 'nodes' in payload && Array.isArray(payload.nodes)) {
      setMap(payload);
      setChecklist(null);
      return;
    }
    if (item.mode === 'checklist' && payload && 'items' in payload && Array.isArray(payload.items)) {
      setChecklist(payload);
      setMap(null);
      return;
    }
    generate(item.topic, item.mode as Mode);
  };

  if (!map && !checklist) {
    return (
      <div className="space-y-6">
        <PageHeader title={tr('nav.map', 'Learning Map')} icon={<MapIcon size={22} />} />

        <div className="max-w-3xl mx-auto text-center pt-6 pb-2 animate-fadeUp">
          <div className="mx-auto w-16 h-16 rounded-3xl bg-primary-500/20 border border-primary-300/30 grid place-items-center text-primary-300 mb-5 animate-float">
            <MapIcon size={30} />
          </div>
          <h1 className="text-3xl md:text-4xl font-extrabold">What would you like to understand?</h1>
          <p className="mt-3 text-ink-muted">Enter any topic in any subject, and ThinkAgain will organise everything you need to learn in your chosen language.</p>
        </div>

        <div className="max-w-3xl mx-auto card p-6 md:p-8 animate-fadeUp">
          <input
            className="input !py-4 !text-base"
            placeholder="e.g. Quadratic equations, World War I, أنواع الخبر, French vocabulary, Photosynthesis…"
            value={topic}
            onChange={e => { setTopic(e.target.value); setGenError(null); }}
            onKeyDown={e => e.key === 'Enter' && !generating && generate()}
            disabled={generating}
          />

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">{tr('common.subject', 'Subject')} (optional)</label>
              <select className="select !py-2 text-xs" value={subjectChoice} onChange={e => setSubjectChoice(e.target.value)} disabled={generating}>
                <option value="auto">{tr('common.autoDetect', 'Auto-detect subject')}</option>
                {allSubjects.map(s => <option key={s} value={s}>{s}</option>)}
                <option value="custom">Custom subject…</option>
              </select>
              {subjectChoice === 'custom' && (
                <input className="input mt-2 !py-2 text-xs" placeholder="Enter custom subject…" value={customSubject} onChange={e => setCustomSubject(e.target.value)} />
              )}
            </div>
            <div>
              <label className="label">{tr('common.language', 'Language')}</label>
              <select className="select !py-2 text-xs" value={lang} onChange={e => setLang(e.target.value)} disabled={generating}>
                {languageOptions.map(l => <option key={l.code} value={l.code}>{l.nativeLabel}</option>)}
              </select>
            </div>
          </div>

          {genError && (
            <div className="mt-3 rounded-xl bg-error-500/10 border border-error-500/30 p-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-error-300 flex items-center gap-2"><AlertTriangle size={15} className="shrink-0" /> {genError}</p>
              <button type="button" className="btn-secondary text-xs !py-1.5" onClick={() => generate()} disabled={generating}>
                <RefreshCw size={12} /> Retry
              </button>
            </div>
          )}

          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              onClick={() => setMode('concept-map')}
              className={`rounded-2xl border p-5 text-left transition-all ${mode === 'concept-map' ? 'border-primary-300/60 bg-primary-500/10 shadow-glow' : 'border-white/10 bg-ink-bg2 hover:border-primary-300/40'}`}
            >
              <Network size={22} className="text-primary-300" />
              <p className="mt-2 font-bold">Generate a Concept Map</p>
              <p className="text-xs text-ink-muted mt-1">Connected nodes showing the main ideas, subtopics and how they link — explore it visually.</p>
            </button>
            <button
              onClick={() => setMode('checklist')}
              className={`rounded-2xl border p-5 text-left transition-all ${mode === 'checklist' ? 'border-primary-300/60 bg-primary-500/10 shadow-glow' : 'border-white/10 bg-ink-bg2 hover:border-primary-300/40'}`}
            >
              <ListChecks size={22} className="text-primary-300" />
              <p className="mt-2 font-bold">Generate a Learning Checklist</p>
              <p className="text-xs text-ink-muted mt-1">A step-by-step list of everything to master, with difficulty and a recommended activity for each item.</p>
            </button>
          </div>

          <button className="btn-primary w-full mt-6 py-3" onClick={() => generate()} disabled={generating}>
            {generating ? <><Loader2 size={17} className="animate-spin" /> Organising your learning journey…</> : <><Wand2 size={17} /> Generate My {mode === 'concept-map' ? 'Concept Map' : 'Learning Checklist'}</>}
          </button>
          <p className="mt-3 text-xs text-ink-muted text-center">Personalised to your {profile?.grade ?? 'grade'}, {profile?.curriculum ?? 'curriculum'} and selected language.</p>

          <div className="mt-5 flex flex-wrap gap-2 justify-center">
            {['Fractions & Percentages', 'World War I', 'أنواع الخبر في الجملة الاسمية', 'Supply & Demand', 'Chemical Bonding'].map(s => (
              <button key={s} className="chip bg-ink-bg2 border border-white/10 text-ink-muted hover:border-primary-300/40 hover:text-ink-body transition-colors"
                onClick={() => { setTopic(s); setGenError(null); }}>
                {s}
              </button>
            ))}
          </div>
        </div>

        {generating && (
          <div className="max-w-3xl mx-auto card p-6 animate-fadeUp">
            <div className="flex items-center gap-3 text-sm text-ink-muted">
              <Loader2 size={17} className="animate-spin text-primary-300" />
              Analysing your topic and organising what you need to learn…
            </div>
            <div className="mt-4 space-y-2"><div className="skeleton h-3 w-full" /><div className="skeleton h-3 w-10/12" /><div className="skeleton h-3 w-7/12" /></div>
          </div>
        )}

        {saved.length > 0 && !generating && (
          <div className="max-w-3xl mx-auto">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-muted mb-3">Your saved maps &amp; checklists</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {saved.map(s => (
                <div key={s.id} className="card card-hover p-4 flex items-center justify-between gap-3">
                  <button className="text-left min-w-0 flex-1" onClick={() => openSaved(s)}>
                    <p className="text-sm font-semibold truncate">{s.topic}</p>
                    <p className="text-xs text-ink-muted">{s.mode === 'concept-map' ? 'Concept map' : 'Checklist'} · {new Date(s.created_at).toLocaleDateString()}</p>
                  </button>
                  <button className="btn-ghost !p-2 shrink-0" aria-label="Delete saved map" onClick={async () => {
                    await deleteGeneratedMap(s.id);
                    setSaved(prev => prev.filter(x => x.id !== s.id));
                  }}><Trash2 size={15} /></button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (checklist) {
    const done = checklist.items.filter(i => progress[i.id] === 'done').length;
    const pct = checklist.items.length ? (done / checklist.items.length) * 100 : 0;
    return (
      <div className="space-y-6 max-w-3xl">
        <PageHeader title={`${checklist.topic} — Learning Checklist`} subtitle={`${checklist.subject} · ${checklist.level}`} icon={<ListChecks size={22} />} />

        <div className="card p-5">
          <div className="flex justify-between text-sm font-semibold mb-2"><span>Topic progress</span><span>{done} of {checklist.items.length}</span></div>
          <Progress value={pct} tone={pct === 100 ? 'success' : 'violet'} />
        </div>

        <div className="space-y-3">
          {checklist.items.map((item, i) => {
            const st = progress[item.id];
            return (
              <div key={item.id} className={`card p-5 ${st === 'done' ? 'opacity-70 border-success-500/30' : ''}`}>
                <div className="flex items-start gap-3">
                  <button
                    aria-label="Toggle complete"
                    className={`mt-0.5 w-6 h-6 rounded-lg grid place-items-center shrink-0 border-2 transition-all ${st === 'done' ? 'bg-success-500 border-success-500 text-white' : st === 'revision' ? 'bg-warning-500/20 border-warning-400 text-warning-300' : 'border-white/20 hover:border-primary-300'}`}
                    onClick={() => {
                      setProgress(p => {
                        const next = { ...p };
                        if (st === 'done') delete next[item.id]; else next[item.id] = 'done';
                        if (st !== 'done') {
                          logActivity({ kind: 'lesson', title: `Checklist item completed: ${item.concept}`, subject: checklist.subject });
                          toast({ text: `Progress updated: ${item.concept}`, tone: 'success' });
                        }
                        return next;
                      });
                    }}
                  >
                    {st === 'done' ? <Check size={14} /> : st === 'revision' ? <RefreshCcw size={13} /> : null}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap justify-between">
                      <p className={`font-semibold text-sm ${st === 'done' ? 'line-through' : ''}`}>{i + 1}. {item.concept}</p>
                      <span className="chip bg-white/5 text-ink-muted border border-white/10 text-[10px]">{item.difficulty}</span>
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">{item.description}</p>
                    <div className="mt-2.5 flex gap-2 flex-wrap">
                      <span className="chip bg-primary-500/10 text-primary-300 border border-primary-300/25 text-[10px]">{item.activity}</span>
                      <button className="text-xs font-semibold text-primary-300 hover:underline" onClick={() => go('tutor')}>Learn it now</button>
                      <button className="text-xs font-semibold text-primary-300 hover:underline" onClick={() => go('practice')}>Practise questions</button>
                      {st === 'done' && (
                        <button className="text-xs font-semibold text-warning-300 hover:underline" onClick={() => setProgress(p => ({ ...p, [item.id]: 'revision' }))}>
                          Mark needs revision
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="card p-5 flex gap-2 justify-between flex-wrap">
          <button className="btn-ghost text-xs" onClick={() => { setChecklist(null); setMap(null); setTopic(''); }}>New topic</button>
          <div className="flex gap-2 flex-wrap">
            <button
              className="btn-ghost text-xs"
              onClick={async () => {
                const list = await loadRevisionSchedule();
                const item = createInitialScheduleItem({
                  topic: checklist.topic,
                  subject: checklist.subject,
                  initialScore: Math.round(pct) || 75,
                  sourceKind: 'learning-map',
                });
                await persistRevisionSchedule([item, ...list]);
                toast({ text: `Scheduled "${checklist.topic}" for revision on ${item.nextReviewAt}`, tone: 'success' });
              }}
            >
              <CalendarClock size={14} /> Schedule Revision
            </button>
            <button className="btn-secondary text-xs" onClick={() => go('tutor')}>Continue with AI Tutor <ArrowRight size={14} /></button>
          </div>
        </div>
      </div>
    );
  }

  const nodes = map!.nodes;
  const sel = nodes.find(n => n.id === selected);

  return (
    <div className="space-y-6">
      <PageHeader title={`${map!.topic} — Concept Map`} subtitle={`${map!.subject} · ${map!.level} · click any node to work with it`} icon={<Network size={22} />} />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 card relative overflow-hidden h-[520px] bg-gradient-to-br from-ink-bg2 to-ink-card">
          <svg className="absolute inset-0 w-full h-full" style={{ opacity: 0.22 }}>
            <defs>
              <pattern id="grid2" width="28" height="28" patternUnits="userSpaceOnUse">
                <circle cx="1" cy="1" r="0.8" fill="rgba(182,154,239,0.35)" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#grid2)" />
          </svg>

          <div className="absolute inset-0">
            {nodes.map(n => n.prereqs.map(p => {
              const parent = nodes.find(m => m.id === p);
              if (!parent) return null;
              return (
                <svg key={`${p}-${n.id}`} className="absolute inset-0 w-full h-full pointer-events-none" style={{ opacity: 0.55 }}>
                  <line x1={`${parent.x}%`} y1={`${parent.y}%`} x2={`${n.x}%`} y2={`${n.y}%`}
                    stroke={n.kind === 'prereq' ? '#F5B04C' : n.kind === 'core' ? '#B69AEF' : '#9F7BE0'} strokeWidth="1.6"
                    strokeDasharray={n.kind === 'prereq' ? '5 4' : '0'} />
                </svg>
              );
            }))}
            {nodes.map(n => {
              const color = n.kind === 'core' ? '#B69AEF' : n.kind === 'prereq' ? '#F5B04C' : n.kind === 'main' ? '#9F7BE0' : '#4CC98D';
              const isSel = selected === n.id;
              const st = progress[n.id];
              return (
                <button key={n.id} onClick={() => setSelected(n.id)}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1 group transition-transform hover:scale-105 ${isSel ? 'scale-110' : ''}`}
                  style={{ left: `${n.x}%`, top: `${n.y}%` }}>
                  <span className="grid place-items-center w-11 h-11 rounded-full border-2 bg-ink-card/95 transition-all"
                    style={{ borderColor: color, boxShadow: isSel ? `0 0 22px ${color}66` : 'none' }}>
                    {st === 'done' ? <CheckCircle2 size={17} style={{ color: '#4CC98D' }} /> : n.kind === 'prereq' ? <Lock size={15} style={{ color }} /> : <Network size={16} style={{ color }} />}
                  </span>
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${isSel ? 'bg-primary-500 text-white' : 'bg-ink-card/90 border hairline text-ink-text shadow-card'}`}>
                    {n.label}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="absolute bottom-3 left-3 flex flex-wrap gap-2">
            {[['#B69AEF', 'Core idea'], ['#9F7BE0', 'Main concept'], ['#4CC98D', 'Subtopic'], ['#F5B04C', 'Prerequisite']].map(([c, l]) => (
              <span key={l} className="chip bg-ink-card/90 border hairline text-ink-text text-xs shadow-card">
                <span className="w-2 h-2 rounded-full" style={{ background: c }} /> {l}
              </span>
            ))}
          </div>
        </div>

        <div className="card p-6 h-[520px] overflow-y-auto scrollbar-thin">
          {!sel ? (
            <div className="h-full grid place-items-center text-center">
              <div>
                <div className="mx-auto w-14 h-14 grid place-items-center rounded-2xl bg-primary-500/15 text-primary-300"><Network size={26} /></div>
                <h3 className="mt-4 font-bold">Select a concept</h3>
                <p className="mt-1 text-sm text-ink-muted">Click any node to see what to learn, and jump straight into the right activity.</p>
              </div>
            </div>
          ) : (
            <div className="animate-fadeUp space-y-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-lg font-bold">{sel.label}</h3>
                <span className="chip bg-white/5 text-ink-muted border border-white/10 capitalize">{sel.kind === 'core' ? 'Core' : sel.kind}</span>
              </div>
              <p className="text-sm text-ink-muted">{sel.description}</p>
              <div className="rounded-xl bg-primary-500/10 border border-primary-300/25 p-3.5">
                <p className="text-xs font-bold text-primary-300">Learning objective</p>
                <p className="text-sm mt-1">{sel.objective}</p>
              </div>
              <div className="grid grid-cols-1 gap-2">
                <button className="btn-primary" onClick={() => go('tutor')}><GraduationCap size={16} /> Learn with AI Tutor</button>
                <div className="grid grid-cols-2 gap-2">
                  <button className="btn-secondary text-xs" onClick={() => go('practice')}>Practise questions</button>
                  <button className="btn-secondary text-xs" onClick={() => go('lab')}><FlaskConical size={14} /> Generate experiment</button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button className="btn-ghost text-xs" onClick={() => {
                    setProgress(p => ({ ...p, [sel.id]: 'done' }));
                    logActivity({ kind: 'lesson', title: `Concept studied: ${sel.label}`, subject: map!.subject });
                    toast({ text: `${sel.label} marked as learned — evidence logged`, tone: 'success' });
                  }}><CheckCircle2 size={14} /> Mark learned</button>
                  <button className="btn-ghost text-xs" onClick={() => {
                    setProgress(p => ({ ...p, [sel.id]: 'revision' }));
                    toast({ text: `${sel.label} queued for revision`, tone: 'info' });
                  }}><RefreshCcw size={14} /> Mark revision</button>
                </div>
                <button
                  className="btn-ghost text-xs"
                  onClick={async () => {
                    const list = await loadRevisionSchedule();
                    const item = createInitialScheduleItem({
                      topic: `${map!.topic}: ${sel.label}`,
                      subject: map!.subject,
                      initialScore: progress[sel.id] === 'done' ? 85 : 65,
                      sourceKind: 'concept-map',
                    });
                    await persistRevisionSchedule([item, ...list]);
                    toast({ text: `Scheduled "${sel.label}" for revision (${item.nextReviewAt})`, tone: 'success' });
                  }}
                >
                  <CalendarClock size={14} /> Add to Revision Scheduler
                </button>
              </div>
              <button className="btn-ghost w-full text-xs" onClick={() => setSelected(null)}>Back to map</button>
            </div>
          )}
        </div>
      </div>

      <div className="card p-5 flex gap-2 justify-between flex-wrap items-center">
        <p className="text-xs text-ink-muted">Generated for {profile?.grade} · {profile?.curriculum}. Progress you record here feeds your dashboard.</p>
        <button className="btn-ghost text-xs" onClick={() => { setMap(null); setChecklist(null); setTopic(''); }}>New topic <MapIcon size={14} /></button>
      </div>
    </div>
  );
}
