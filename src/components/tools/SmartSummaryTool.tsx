import { useEffect, useRef, useState } from 'react';
import {
  FileText, Sparkles, Loader2, Save, Download, Edit3, Check, RefreshCcw,
  Layers, Images, Mic, CalendarClock, ClipboardList, BookMarked, Lightbulb, AlertTriangle, RefreshCw,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import TutorMarkdown from '@/components/TutorMarkdown';
import { buildProfilePayload, formatAiErrorMessage, postAiJson } from '@/lib/ai-client';
import { exportSummaryAsPdf } from '@/lib/export-utils';
import { isRtlLanguage } from '@/lib/i18n';
import { createInitialScheduleItem } from '@/lib/spaced-repetition';
import {
  loadRevisionSchedule,
  persistRevisionSchedule,
  saveStudyArtifact,
  type SavedSummaryArtifact,
} from '@/lib/study-store';

interface SmartSummaryToolProps {
  topic: string;
  subject: string;
  language: string;
  sourceText: string;
  sourceTitle: string;
  initialArtifact?: SavedSummaryArtifact | null;
  autoGenerateSignal?: number;
  onSaved?: (artifact: SavedSummaryArtifact) => void;
}

interface SummaryApiResponse {
  title: string;
  detectedSubject: string;
  introduction: string;
  sections: { heading: string; subheading?: string; bodyMarkdown: string; keyPoints: string[] }[];
  definitions: { term: string; definition: string }[];
  formulas: { label: string; expression: string; note: string }[];
  comparisons: { itemA: string; itemB: string; difference: string }[];
  examples: string[];
  highlights: string[];
  keyTakeaways: string[];
  fullMarkdown: string;
}

export function SmartSummaryTool({
  topic,
  subject,
  language,
  sourceText,
  sourceTitle,
  initialArtifact,
  autoGenerateSignal,
  onSaved,
}: SmartSummaryToolProps) {
  const { profile, toast, logActivity, openTool, openPracticeFromMaterial } = useApp();
  const [length, setLength] = useState<'Short' | 'Medium' | 'Detailed'>('Medium');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [artifact, setArtifact] = useState<SavedSummaryArtifact | null>(initialArtifact ?? null);
  const [draftMarkdown, setDraftMarkdown] = useState(initialArtifact?.fullMarkdown ?? '');
  const busyRef = useRef(false);
  const lastAutoSignalRef = useRef<number>(0);

  useEffect(() => {
    if (initialArtifact) {
      setArtifact(initialArtifact);
      setDraftMarkdown(initialArtifact.fullMarkdown);
      setLength(initialArtifact.length);
      setEditing(false);
    }
  }, [initialArtifact]);

  const generate = async () => {
    if (busyRef.current) return;
    const cleanTopic = topic.trim();
    if (!cleanTopic && !sourceText.trim()) {
      setError('Enter a topic or upload/paste study material first.');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setEditing(false);
    try {
      const data = await postAiJson<SummaryApiResponse>('/api/tools/summary', {
        topic: cleanTopic || sourceTitle || 'Study Material',
        subject: subject === 'auto' ? undefined : subject,
        length,
        sourceText: sourceText.trim() || undefined,
        sourceTitle: sourceTitle.trim() || undefined,
        language,
        profile: buildProfilePayload(profile),
      });

      const saved: SavedSummaryArtifact = {
        id: crypto.randomUUID(),
        kind: 'summary',
        title: data.title || cleanTopic || sourceTitle || 'Smart Summary',
        topic: cleanTopic || data.title || sourceTitle || 'Study Material',
        subject: data.detectedSubject || (subject === 'auto' ? 'General Studies' : subject),
        language,
        length,
        introduction: data.introduction || '',
        sections: data.sections ?? [],
        definitions: data.definitions ?? [],
        formulas: data.formulas ?? [],
        comparisons: data.comparisons ?? [],
        examples: data.examples ?? [],
        highlights: data.highlights ?? [],
        keyTakeaways: data.keyTakeaways ?? [],
        fullMarkdown: data.fullMarkdown || data.introduction || '',
        sourceName: sourceTitle || undefined,
        created_at: new Date().toISOString(),
      };

      setArtifact(saved);
      setDraftMarkdown(saved.fullMarkdown);
      await saveStudyArtifact(saved, { grade: profile?.grade, curriculum: profile?.curriculum });
      onSaved?.(saved);
      logActivity({ kind: 'lesson', title: `Smart summary: ${saved.title}`, subject: saved.subject });
      toast({ text: `Generated & saved summary for "${saved.title}"`, tone: 'success' });
    } catch (err) {
      const msg = formatAiErrorMessage(err, 'Could not generate Smart Summary.');
      setError(msg);
      toast({ text: msg, tone: 'error' });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  useEffect(() => {
    if (
      autoGenerateSignal &&
      autoGenerateSignal > 0 &&
      autoGenerateSignal !== lastAutoSignalRef.current &&
      (topic.trim() || sourceText.trim())
    ) {
      lastAutoSignalRef.current = autoGenerateSignal;
      generate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoGenerateSignal]);

  const handleSaveEdits = async () => {
    if (!artifact) return;
    setSaving(true);
    try {
      const updated: SavedSummaryArtifact = {
        ...artifact,
        fullMarkdown: draftMarkdown,
      };
      await saveStudyArtifact(updated, { grade: profile?.grade, curriculum: profile?.curriculum });
      setArtifact(updated);
      setEditing(false);
      onSaved?.(updated);
      toast({ text: 'Edited summary saved to your library', tone: 'success' });
    } catch {
      toast({ text: 'Could not save summary edits.', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = async () => {
    if (!artifact) return;
    setExporting(true);
    try {
      await exportSummaryAsPdf({
        title: artifact.title,
        subject: artifact.subject,
        markdown: editing ? draftMarkdown : artifact.fullMarkdown,
        rtl: isRtlLanguage(artifact.language),
      });
      toast({ text: 'Summary PDF exported', tone: 'success' });
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'PDF export failed.', tone: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const handleAddToRevision = async () => {
    if (!artifact) return;
    const current = await loadRevisionSchedule();
    const item = createInitialScheduleItem({
      topic: artifact.title,
      subject: artifact.subject,
      initialScore: 80,
      sourceKind: 'summary',
      sourceMaterialId: artifact.id,
    });
    await persistRevisionSchedule([item, ...current]);
    toast({ text: `Scheduled "${artifact.title}" for spaced revision on ${item.nextReviewAt}`, tone: 'success' });
  };

  const summarySourcePayload = artifact
    ? `${artifact.title}\n\n${artifact.introduction}\n\n${editing ? draftMarkdown : artifact.fullMarkdown}`
    : '';

  return (
    <div className="space-y-5">
      <div className="card p-5 md:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-lg font-extrabold flex items-center gap-2">
              <FileText size={19} className="text-primary-300" /> Smart Summary
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Structured sections, key definitions, formulas, comparisons, and takeaways from any topic or uploaded document.
            </p>
          </div>
          <div className="flex gap-1.5">
            {(['Short', 'Medium', 'Detailed'] as const).map(l => (
              <button
                key={l}
                type="button"
                onClick={() => setLength(l)}
                disabled={busy}
                className={`btn text-xs !px-3.5 !py-1.5 ${length === l ? 'bg-primary-500 text-white shadow-glow' : 'btn-ghost'}`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary flex-1 sm:flex-none px-6" onClick={generate} disabled={busy}>
            {busy ? <><Loader2 size={16} className="animate-spin" /> Analysing &amp; Summarising…</> : <><Sparkles size={16} /> Generate {length} Summary</>}
          </button>
          {artifact && (
            <button type="button" className="btn-ghost text-xs" onClick={generate} disabled={busy}>
              <RefreshCcw size={14} /> Regenerate
            </button>
          )}
        </div>

        {error && (
          <div className="mt-3 rounded-xl bg-error-500/10 border border-error-500/30 p-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-error-300 flex items-center gap-2"><AlertTriangle size={14} className="shrink-0" /> {error}</p>
            <button type="button" className="btn-secondary text-xs !py-1.5" onClick={generate} disabled={busy}>
              <RefreshCw size={12} /> Retry
            </button>
          </div>
        )}
      </div>

      {artifact && (
        <div className="space-y-4 animate-fadeUp" dir={isRtlLanguage(artifact.language) ? 'rtl' : 'ltr'}>
          {/* Header & Actions */}
          <div className="card p-5 md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b hairline">
              <div>
                <div className="flex flex-wrap gap-2 mb-2">
                  <span className="chip bg-primary-500/15 text-primary-300 border border-primary-300/30">{artifact.subject}</span>
                  <span className="chip bg-white/5 text-ink-muted border hairline">{artifact.length}</span>
                  {artifact.sourceName && (
                    <span className="chip bg-success-500/15 text-success-300 border border-success-500/30">
                      Source: {artifact.sourceName}
                    </span>
                  )}
                </div>
                <h3 className="text-xl md:text-2xl font-extrabold">{artifact.title}</h3>
                {artifact.introduction && <p className="mt-2 text-sm text-ink-body leading-relaxed">{artifact.introduction}</p>}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-ghost text-xs !px-3 !py-1.5"
                  onClick={() => setEditing(v => !v)}
                >
                  <Edit3 size={13} /> {editing ? 'Preview Structured' : 'Edit Notes'}
                </button>
                <button
                  type="button"
                  className="btn-secondary text-xs !px-3 !py-1.5"
                  onClick={handleExportPdf}
                  disabled={exporting}
                >
                  {exporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} Export PDF
                </button>
                <button
                  type="button"
                  className="btn-ghost text-xs !px-3 !py-1.5"
                  onClick={handleSaveEdits}
                  disabled={saving}
                >
                  {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save
                </button>
              </div>
            </div>

            {editing ? (
              <div className="mt-4 space-y-3">
                <textarea
                  className="input min-h-[300px] font-mono text-xs leading-relaxed"
                  value={draftMarkdown}
                  onChange={e => setDraftMarkdown(e.target.value)}
                />
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn-ghost text-xs" onClick={() => { setDraftMarkdown(artifact.fullMarkdown); setEditing(false); }}>
                    Cancel
                  </button>
                  <button type="button" className="btn-primary text-xs" onClick={handleSaveEdits} disabled={saving}>
                    <Check size={14} /> Save Changes
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-5 space-y-5">
                {/* Highlighted Key Info */}
                {artifact.highlights.length > 0 && (
                  <div className="rounded-xl border border-warning-400/35 bg-warning-500/10 p-4">
                    <p className="text-xs font-extrabold uppercase tracking-wide text-warning-300 flex items-center gap-1.5 mb-2">
                      <Lightbulb size={14} /> Highlighted Essentials
                    </p>
                    <ul className="space-y-1.5 text-sm">
                      {artifact.highlights.map((h, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-warning-300 font-bold">•</span>
                          <span className="text-ink-body">{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Structured Sections */}
                <div className="space-y-4">
                  {artifact.sections.map((sec, idx) => (
                    <div key={idx} className="surface-sub p-4 md:p-5 space-y-2.5">
                      <div>
                        <h4 className="text-base font-bold text-primary-300">{sec.heading}</h4>
                        {sec.subheading && <p className="text-xs text-ink-muted font-medium">{sec.subheading}</p>}
                      </div>
                      <div className="text-sm leading-relaxed">
                        <TutorMarkdown content={sec.bodyMarkdown} />
                      </div>
                      {sec.keyPoints.length > 0 && (
                        <ul className="pt-2 border-t hairline space-y-1">
                          {sec.keyPoints.map((kp, ki) => (
                            <li key={ki} className="text-xs text-ink-body flex items-start gap-2">
                              <span className="text-primary-300 font-bold">→</span>
                              <span><TutorMarkdown content={kp} /></span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>

                {/* Definitions + Formulas */}
                {(artifact.definitions.length > 0 || artifact.formulas.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {artifact.definitions.length > 0 && (
                      <div className="surface-sub p-4 space-y-2.5">
                        <p className="text-xs font-extrabold uppercase tracking-wide text-primary-300 flex items-center gap-1.5">
                          <BookMarked size={14} /> Definitions &amp; Terminology
                        </p>
                        <div className="space-y-2">
                          {artifact.definitions.map((d, i) => (
                            <div key={i} className="text-xs leading-relaxed">
                              <span className="font-bold text-ink-text">{d.term}: </span>
                              <span className="text-ink-body">{d.definition}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {artifact.formulas.length > 0 && (
                      <div className="surface-sub p-4 space-y-2.5">
                        <p className="text-xs font-extrabold uppercase tracking-wide text-success-300">
                          Formulas &amp; Rules
                        </p>
                        <div className="space-y-2.5">
                          {artifact.formulas.map((f, i) => (
                            <div key={i} className="rounded-lg bg-primary-500/10 border border-primary-300/25 p-2.5">
                              <p className="text-xs font-bold text-primary-300">{f.label}</p>
                              <p className="mt-0.5 font-mono text-sm font-bold text-ink-text">{f.expression}</p>
                              {f.note && <p className="mt-0.5 text-[11px] text-ink-muted">{f.note}</p>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Comparisons */}
                {artifact.comparisons.length > 0 && (
                  <div className="surface-sub p-4 space-y-2.5">
                    <p className="text-xs font-extrabold uppercase tracking-wide text-primary-300">Key Comparisons</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {artifact.comparisons.map((c, i) => (
                        <div key={i} className="rounded-xl border hairline p-3 text-xs space-y-1">
                          <p className="font-bold text-ink-text">{c.itemA} <span className="text-primary-300">vs</span> {c.itemB}</p>
                          <p className="text-ink-body">{c.difference}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Examples & Takeaways */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {artifact.examples.length > 0 && (
                    <div className="surface-sub p-4 space-y-2">
                      <p className="text-xs font-extrabold uppercase tracking-wide text-primary-300">Worked Examples</p>
                      <ul className="space-y-1.5 text-xs text-ink-body">
                        {artifact.examples.map((ex, i) => (
                          <li key={i} className="leading-relaxed">• {ex}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {artifact.keyTakeaways.length > 0 && (
                    <div className="rounded-xl border border-success-500/30 bg-success-500/10 p-4 space-y-2">
                      <p className="text-xs font-extrabold uppercase tracking-wide text-success-300">Key Takeaways</p>
                      <ul className="space-y-1.5 text-xs text-ink-body">
                        {artifact.keyTakeaways.map((kt, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <Check size={13} className="text-success-400 shrink-0 mt-0.5" />
                            <span>{kt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Cross-Tool Workflow Bar */}
            <div className="mt-6 pt-4 border-t hairline flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-primary text-xs !px-3.5 !py-2"
                onClick={() => openPracticeFromMaterial({
                  topic: artifact.topic,
                  subject: artifact.subject,
                  sourceText: summarySourcePayload,
                  language: artifact.language,
                })}
              >
                <ClipboardList size={14} /> Generate Quiz from Summary
              </button>
              <button
                type="button"
                className="btn-secondary text-xs !px-3.5 !py-2"
                onClick={() => openTool({
                  targetTab: 'Flashcards',
                  topic: artifact.topic,
                  subject: artifact.subject,
                  sourceText: summarySourcePayload,
                  sourceTitle: artifact.title,
                  language: artifact.language,
                  autoGenerate: true,
                })}
              >
                <Layers size={14} /> Flashcards from Summary
              </button>
              <button
                type="button"
                className="btn-secondary text-xs !px-3.5 !py-2"
                onClick={() => openTool({
                  targetTab: 'Infographics',
                  topic: artifact.topic,
                  subject: artifact.subject,
                  sourceText: summarySourcePayload,
                  sourceTitle: artifact.title,
                  language: artifact.language,
                  autoGenerate: true,
                })}
              >
                <Images size={14} /> Infographic from Summary
              </button>
              <button
                type="button"
                className="btn-ghost text-xs !px-3.5 !py-2"
                onClick={() => openTool({
                  targetTab: 'Teach-Back',
                  topic: artifact.topic,
                  subject: artifact.subject,
                  sourceText: summarySourcePayload,
                  sourceTitle: artifact.title,
                  language: artifact.language,
                })}
              >
                <Mic size={14} /> Test with Teach-Back
              </button>
              <button
                type="button"
                className="btn-ghost text-xs !px-3.5 !py-2"
                onClick={handleAddToRevision}
              >
                <CalendarClock size={14} /> Schedule Revision
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
