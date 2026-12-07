import { useEffect, useRef, useState } from 'react';
import { Images, Sparkles, Loader2, Download, RefreshCcw, Save, AlertTriangle, RefreshCw } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { buildProfilePayload, formatAiErrorMessage, postAiJson } from '@/lib/ai-client';
import { exportSvgAsPdf, exportSvgAsPng } from '@/lib/export-utils';
import { isRtlLanguage } from '@/lib/i18n';
import {
  saveStudyArtifact,
  type InfographicLayout,
  type SavedInfographicArtifact,
} from '@/lib/study-store';
import { InfographicCanvas } from '@/components/tools/InfographicCanvas';

const LAYOUT_OPTIONS: { id: 'auto' | InfographicLayout; label: string }[] = [
  { id: 'auto', label: 'Auto Layout' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'cycle', label: 'Cycle' },
  { id: 'comparison', label: 'Comparison' },
  { id: 'classification', label: 'Classification' },
  { id: 'cause-effect', label: 'Cause & Effect' },
  { id: 'hierarchy', label: 'Hierarchy' },
];

interface InfographicsToolProps {
  topic: string;
  subject: string;
  language: string;
  sourceText: string;
  sourceTitle: string;
  initialArtifact?: SavedInfographicArtifact | null;
  autoGenerateSignal?: number;
  onSaved?: (artifact: SavedInfographicArtifact) => void;
}

export function InfographicsTool({
  topic,
  subject,
  language,
  sourceText,
  sourceTitle,
  initialArtifact,
  autoGenerateSignal,
  onSaved,
}: InfographicsToolProps) {
  const { profile, theme, toast, logActivity } = useApp();
  const svgRef = useRef<SVGSVGElement>(null);

  const [layoutChoice, setLayoutChoice] = useState<'auto' | InfographicLayout>('auto');
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState<'png' | 'pdf' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [artifact, setArtifact] = useState<SavedInfographicArtifact | null>(initialArtifact ?? null);
  const busyRef = useRef(false);
  const lastAutoSignalRef = useRef<number>(0);

  useEffect(() => {
    if (initialArtifact) {
      setArtifact(initialArtifact);
    }
  }, [initialArtifact]);

  const generate = async (overrideLayout?: 'auto' | InfographicLayout) => {
    if (busyRef.current) return;
    const cleanTopic = topic.trim();
    if (!cleanTopic && !sourceText.trim()) {
      setError('Enter a topic or upload/paste study material first.');
      return;
    }
    const chosenLayout = overrideLayout ?? layoutChoice;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const data = await postAiJson<{
        title: string;
        subtitle: string;
        detectedSubject: string;
        layout: InfographicLayout;
        centerLabel: string;
        nodes: SavedInfographicArtifact['nodes'];
        connections: SavedInfographicArtifact['connections'];
        formulasOrRules: string[];
        takeaway: string;
      }>('/api/tools/infographic', {
        topic: cleanTopic || sourceTitle || 'Study Material',
        subject: subject === 'auto' ? undefined : subject,
        layout: chosenLayout,
        sourceText: sourceText.trim() || undefined,
        sourceTitle: sourceTitle.trim() || undefined,
        language,
        profile: buildProfilePayload(profile),
      });

      const validLayouts: InfographicLayout[] = ['timeline', 'cycle', 'comparison', 'classification', 'cause-effect', 'hierarchy'];
      const resolvedLayout: InfographicLayout = validLayouts.includes(data.layout)
        ? data.layout
        : chosenLayout === 'auto'
          ? 'hierarchy'
          : chosenLayout;

      const saved: SavedInfographicArtifact = {
        id: crypto.randomUUID(),
        kind: 'infographic',
        title: data.title || cleanTopic || sourceTitle || 'Visual Infographic',
        subtitle: data.subtitle || '',
        topic: cleanTopic || data.title || sourceTitle || 'Study Material',
        subject: data.detectedSubject || (subject === 'auto' ? 'General Studies' : subject),
        language,
        layout: resolvedLayout,
        centerLabel: data.centerLabel || cleanTopic || data.title,
        nodes: data.nodes ?? [],
        connections: data.connections ?? [],
        formulasOrRules: data.formulasOrRules ?? [],
        takeaway: data.takeaway || '',
        created_at: new Date().toISOString(),
      };

      await saveStudyArtifact(saved, { grade: profile?.grade, curriculum: profile?.curriculum });
      setArtifact(saved);
      onSaved?.(saved);
      logActivity({ kind: 'lesson', title: `Infographic: ${saved.title}`, subject: saved.subject });
      toast({ text: `Created ${resolvedLayout} infographic for "${saved.title}"`, tone: 'success' });
    } catch (err) {
      const msg = formatAiErrorMessage(err, 'Could not generate visual infographic.');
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

  const handleDownloadPng = async () => {
    if (!svgRef.current || !artifact) return;
    setExporting('png');
    try {
      await exportSvgAsPng(svgRef.current, artifact.title);
      toast({ text: 'Infographic PNG downloaded', tone: 'success' });
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'PNG download failed.', tone: 'error' });
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (!svgRef.current || !artifact) return;
    setExporting('pdf');
    try {
      await exportSvgAsPdf(svgRef.current, artifact.title);
      toast({ text: 'Infographic PDF downloaded', tone: 'success' });
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'PDF download failed.', tone: 'error' });
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="card p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold flex items-center gap-2">
              <Images size={19} className="text-primary-300" /> Visual Infographic Generator
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Generates true vector visual diagrams (timelines, cycles, comparisons, hierarchies, cause &amp; effect) exportable as PNG or PDF.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {LAYOUT_OPTIONS.map(opt => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setLayoutChoice(opt.id)}
              disabled={busy}
              className={`chip transition-colors ${layoutChoice === opt.id ? 'bg-primary-500 text-white' : 'bg-white/5 text-ink-muted border hairline hover:border-primary-300/40'}`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={() => generate()} disabled={busy}>
            {busy ? <><Loader2 size={16} className="animate-spin" /> Designing Visual Diagram…</> : <><Sparkles size={16} /> Generate Infographic</>}
          </button>
          {artifact && (
            <button type="button" className="btn-ghost text-xs" onClick={() => generate()} disabled={busy}>
              <RefreshCcw size={14} /> Regenerate
            </button>
          )}
        </div>
        {error && (
          <div className="rounded-xl bg-error-500/10 border border-error-500/30 p-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-error-300 flex items-center gap-2"><AlertTriangle size={14} className="shrink-0" /> {error}</p>
            <button type="button" className="btn-secondary text-xs !py-1.5" onClick={() => generate()} disabled={busy}>
              <RefreshCw size={12} /> Retry
            </button>
          </div>
        )}
      </div>

      {artifact && (
        <div className="card p-4 md:p-6 space-y-4 animate-fadeUp">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip bg-primary-500/15 text-primary-300 border border-primary-300/30">{artifact.subject}</span>
              <span className="chip bg-white/5 text-ink-muted border hairline capitalize">{artifact.layout} layout</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-secondary text-xs !px-3 !py-1.5"
                onClick={handleDownloadPng}
                disabled={exporting !== null}
              >
                {exporting === 'png' ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} PNG
              </button>
              <button
                type="button"
                className="btn-secondary text-xs !px-3 !py-1.5"
                onClick={handleDownloadPdf}
                disabled={exporting !== null}
              >
                {exporting === 'pdf' ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} PDF
              </button>
              <button
                type="button"
                className="btn-ghost text-xs !px-3 !py-1.5"
                onClick={async () => {
                  await saveStudyArtifact(artifact, { grade: profile?.grade, curriculum: profile?.curriculum });
                  onSaved?.(artifact);
                  toast({ text: 'Infographic saved to library', tone: 'success' });
                }}
              >
                <Save size={13} /> Save
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <InfographicCanvas
              ref={svgRef}
              data={artifact}
              theme={theme}
              rtl={isRtlLanguage(artifact.language)}
            />
          </div>

          {/* Interactive layout switcher without leaving */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t hairline text-xs text-ink-muted">
            <span>Switch visual style:</span>
            <div className="flex flex-wrap gap-1.5">
              {LAYOUT_OPTIONS.filter(o => o.id !== 'auto').map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setArtifact(prev => (prev ? { ...prev, layout: opt.id as InfographicLayout } : prev))}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] transition-colors ${
                    artifact.layout === opt.id
                      ? 'bg-primary-500/20 border-primary-300/50 text-primary-300 font-semibold'
                      : 'hairline hover:border-primary-300/30'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
