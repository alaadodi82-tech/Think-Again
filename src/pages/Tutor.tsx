import { useEffect, useRef, useState } from 'react';
import {
  Bot, Send, Paperclip, Lightbulb, Home, Image as ImageIcon, Footprints,
  SlidersHorizontal, Stethoscope, CheckCircle2, AlertTriangle, XCircle, HelpCircle,
  ArrowRight, Sparkles, Globe, ExternalLink, BookOpen, X, Loader2, RefreshCw,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { PageHeader, Tabs } from '@/components/ui';
import TutorMarkdown from '@/components/TutorMarkdown';
import { aiDiagnosis, explanationStyles, subjectOptions } from '@/lib/content';
import { extractTopic, type AiTurn } from '@/lib/intent';
import { loadTextbooks, retrieveChunks, type TextbookRecord } from '@/lib/textbooks';
import { buildAvailableSubjects, languageOptions } from '@/lib/i18n';
import { formatAiErrorMessage, postAiJson } from '@/lib/ai-client';

interface GroundedSource {
  title: string;
  url: string;
}

interface Msg {
  id?: string;
  from: 'ai' | 'me';
  text: string;
  style?: string;
  action?: AiTurn['action'];
  sources?: GroundedSource[];
  researched?: boolean;
  error?: boolean;
  welcome?: boolean;
  retryPayload?: {
    prompt: string;
    style?: string;
    fromInteractive?: boolean;
  };
}

const iconFor: Record<string, typeof Lightbulb> = {
  'Simple Explanation': Lightbulb,
  'Real-Life Example': Home,
  'Visual Explanation': ImageIcon,
  'Step-by-Step': Footprints,
  'Interactive Explanation': SlidersHorizontal,
};

const diagIcon = { strong: CheckCircle2, partial: AlertTriangle, missing: XCircle, misconception: HelpCircle };
const diagColor = { strong: 'text-success-400', partial: 'text-warning-400', missing: 'text-error-400', misconception: 'text-error-400' };

function safeUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export default function Tutor() {
  const { profile, go, logActivity, toast, tr } = useApp();
  const [tab, setTab] = useState('Chat');
  const [subject, setSubject] = useState('auto');
  const [customSubject, setCustomSubject] = useState('');
  const [responseLang, setResponseLang] = useState<string>('default');
  const [topic, setTopic] = useState('');
  const [mode, setMode] = useState<'Curriculum Mode' | 'Explore Mode'>('Curriculum Mode');
  const [input, setInput] = useState('');
  const [interactiveReply, setInteractiveReply] = useState('');
  const [messages, setMessages] = useState<Msg[]>([
    {
      from: 'ai',
      welcome: true,
      text: `Hi ${profile?.nickname ?? 'there'}! I am your ThinkAgain AI Tutor.\n\nAsk me about any concept across Mathematics, Languages, History, Geography, Sciences, Economics, Computing, or any subject you study — in your preferred language or ask for another language anytime.`,
    },
  ]);
  const [thinking, setThinking] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const [books, setBooks] = useState<TextbookRecord[]>([]);
  const [attachedBook, setAttachedBook] = useState<TextbookRecord | null>(null);
  const [bookPickerOpen, setBookPickerOpen] = useState(false);
  const chatEnd = useRef<HTMLDivElement>(null);

  useEffect(() => { chatEnd.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, thinking]);
  useEffect(() => {
    loadTextbooks()
      .then(list => setBooks(list.filter(b => b.process_status === 'ready')))
      .catch(() => undefined);
  }, []);

  const requestTutorReply = async (
    userMessage: string,
    historySnapshot: Msg[],
    style?: string,
  ) => {
    let textbookPayload: { title: string; chunks: { chapter: string | null; page_start: number; page_end: number; content: string }[] } | null = null;
    if (attachedBook) {
      try {
        const chunks = await retrieveChunks(attachedBook.id, userMessage, { limit: 4 });
        if (chunks.length > 0) {
          textbookPayload = {
            title: attachedBook.title,
            chunks: chunks.map(c => ({
              chapter: c.chapter,
              page_start: c.page_start,
              page_end: c.page_end,
              content: c.content,
            })),
          };
        }
      } catch {
        /* continue without textbook chunks if retrieval fails */
      }
    }

    const resolvedSubject = subject === 'custom' ? (customSubject.trim() || 'auto') : subject;
    const historyTurns = historySnapshot
      .filter(m => !m.error && !m.welcome && typeof m.text === 'string' && m.text.trim().length > 0)
      .map(m => ({ from: m.from, text: m.text }));

    const data = await postAiJson<{
      text?: string;
      error?: string;
      topic?: string | null;
      sources?: GroundedSource[];
      researched?: boolean;
      action?: AiTurn['action'];
    }>('/api/tutor/chat', {
      message: userMessage,
      history: historyTurns,
      subject: resolvedSubject,
      topic: topic.trim() || undefined,
      mode,
      style,
      responseLanguage: responseLang === 'default' ? undefined : responseLang,
      profile: profile
        ? {
            nickname: profile.nickname,
            age: profile.age,
            grade: profile.grade,
            country: profile.country,
            curriculum: profile.curriculum,
            subjects: profile.subjects,
            language: profile.language,
            focus_mode: profile.focus_mode,
          }
        : null,
      textbook: textbookPayload,
    });

    if (typeof data.text !== 'string' || !data.text.trim()) {
      const fallbackMsg = typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : 'The AI Tutor returned a response without explanation text. Please try again.';
      throw new Error(fallbackMsg);
    }

    return data as {
      text: string;
      topic?: string | null;
      sources?: GroundedSource[];
      researched?: boolean;
      action?: AiTurn['action'];
    };
  };

  const send = async (text: string, opts?: { fromInteractive?: boolean }) => {
    const trimmed = text.trim();
    if (!trimmed || busyRef.current) return;
    busyRef.current = true;
    const historyBefore = messages;
    const userMsgId = crypto.randomUUID();
    setMessages(m => [...m, { id: userMsgId, from: 'me', text: trimmed }]);
    setChatError(null);
    setThinking(true);

    try {
      const data = await requestTutorReply(trimmed, historyBefore);
      if (data.topic) setTopic(data.topic);
      if (opts?.fromInteractive) {
        setInteractiveReply(curr => (curr.trim() === trimmed ? '' : curr));
      } else {
        setInput(curr => (curr.trim() === trimmed ? '' : curr));
      }
      setMessages(prev => [
        ...prev,
        {
          id: crypto.randomUUID(),
          from: 'ai',
          text: data.text,
          action: data.action,
          sources: data.sources ?? [],
          researched: Boolean(data.researched),
        },
      ]);
      const activeSubject = subject === 'custom'
        ? (customSubject.trim() || undefined)
        : subject === 'auto'
          ? undefined
          : subject;
      logActivity({
        kind: 'lesson',
        title: `AI Tutor: ${data.topic || trimmed.slice(0, 48)}`,
        subject: activeSubject,
      });
    } catch (err) {
      const message = formatAiErrorMessage(err, 'Could not reach the AI Tutor. Your message has been kept — please try again.');
      setChatError(message);
      toast({ text: message, tone: 'error' });
      setMessages(prev => [
        ...prev,
        {
          id: crypto.randomUUID(),
          from: 'ai',
          text: message,
          error: true,
          retryPayload: { prompt: trimmed, fromInteractive: opts?.fromInteractive },
        },
      ]);
    } finally {
      busyRef.current = false;
      setThinking(false);
    }
  };

  const explain = async (style: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    const topicToUse = topic.trim() || extractTopic(messages.map(m => m.text).join(' ')) || (subject !== 'auto' && subject !== 'custom' ? subject : '') || 'this topic';
    if (!topic.trim()) setTopic(topicToUse);
    const prompt = `Explain "${topicToUse}" — ${style}`;
    const historyBefore = messages;
    setChatError(null);
    setThinking(true);
    setMessages(m => [...m, { id: crypto.randomUUID(), from: 'me', text: prompt }]);

    try {
      const data = await requestTutorReply(prompt, historyBefore, style);
      if (data.topic) setTopic(data.topic);
      setMessages(prev => [
        ...prev,
        {
          id: crypto.randomUUID(),
          from: 'ai',
          text: data.text,
          style,
          action: data.action,
          sources: data.sources ?? [],
          researched: Boolean(data.researched),
        },
      ]);
      const activeSubject = subject === 'custom'
        ? (customSubject.trim() || undefined)
        : subject === 'auto'
          ? undefined
          : subject;
      logActivity({
        kind: 'lesson',
        title: `AI Tutor (${style}): ${topicToUse}`,
        subject: activeSubject,
      });
    } catch (err) {
      const message = formatAiErrorMessage(err, 'Could not generate explanation. Please try again.');
      setChatError(message);
      toast({ text: message, tone: 'error' });
      setMessages(prev => [
        ...prev,
        {
          id: crypto.randomUUID(),
          from: 'ai',
          text: message,
          error: true,
          retryPayload: { prompt, style },
        },
      ]);
    } finally {
      busyRef.current = false;
      setThinking(false);
    }
  };

  const retryFailedTurn = async (errorMsgIndex: number, retryPayload: NonNullable<Msg['retryPayload']>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    const historyBefore = messages.slice(0, errorMsgIndex).filter(m => !m.error);
    setMessages(prev => prev.filter((_, idx) => idx !== errorMsgIndex));
    setChatError(null);
    setThinking(true);

    try {
      const data = await requestTutorReply(retryPayload.prompt, historyBefore, retryPayload.style);
      if (data.topic) setTopic(data.topic);
      if (retryPayload.fromInteractive) {
        setInteractiveReply(curr => (curr.trim() === retryPayload.prompt ? '' : curr));
      } else if (!retryPayload.style) {
        setInput(curr => (curr.trim() === retryPayload.prompt ? '' : curr));
      }
      setMessages(prev => [
        ...prev,
        {
          id: crypto.randomUUID(),
          from: 'ai',
          text: data.text,
          style: retryPayload.style,
          action: data.action,
          sources: data.sources ?? [],
          researched: Boolean(data.researched),
        },
      ]);
    } catch (err) {
      const message = formatAiErrorMessage(err, 'Could not reach the AI Tutor. Please try again.');
      setChatError(message);
      toast({ text: message, tone: 'error' });
      setMessages(prev => [
        ...prev,
        {
          id: crypto.randomUUID(),
          from: 'ai',
          text: message,
          error: true,
          retryPayload,
        },
      ]);
    } finally {
      busyRef.current = false;
      setThinking(false);
    }
  };

  const submitInteractiveAnswer = () => {
    const reply = interactiveReply.trim();
    if (!reply || busyRef.current) return;
    send(reply, { fromInteractive: true });
  };

  const allSubjects = buildAvailableSubjects(profile?.subjects, subjectOptions);

  return (
    <div className="space-y-6">
      <PageHeader title={tr('nav.tutor', 'AI Tutor')} subtitle={tr('tutor.subtitle')} icon={<Bot size={22} />} />

      <div className="flex flex-col lg:flex-row lg:items-center gap-4 justify-between">
        <Tabs tabs={['Chat', 'Learning Diagnosis']} active={tab} onChange={setTab} />
        <div className="flex flex-wrap items-center gap-2.5">
          <select className="select !w-auto !py-2 text-xs" value={subject} onChange={e => setSubject(e.target.value)} aria-label="Subject">
            <option value="auto">{tr('common.autoDetect', 'Auto-detect subject')}</option>
            {allSubjects.map(s => <option key={s} value={s}>{s}</option>)}
            <option value="custom">Custom subject…</option>
          </select>
          {subject === 'custom' && (
            <input
              className="input !w-36 !py-2 text-xs"
              placeholder="Subject name…"
              value={customSubject}
              onChange={e => setCustomSubject(e.target.value)}
            />
          )}
          <select
            className="select !w-auto !py-2 text-xs"
            value={responseLang}
            onChange={e => setResponseLang(e.target.value)}
            title="Explain in another language without changing account settings"
            aria-label="Response language"
          >
            <option value="default">Account language</option>
            {languageOptions.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
          <input
            className="input !w-auto !py-2 text-xs"
            value={topic}
            onChange={e => setTopic(e.target.value)}
            placeholder="Current topic (auto-detected)"
            aria-label="Current topic"
          />
          <button
            onClick={() => setMode(m => (m === 'Curriculum Mode' ? 'Explore Mode' : 'Curriculum Mode'))}
            className={`chip border transition-colors ${mode === 'Curriculum Mode' ? 'bg-primary-500/20 text-primary-300 border-primary-300/40' : 'bg-success-500/15 text-success-300 border-success-500/40'}`}
          >
            {mode}
          </button>
        </div>
      </div>

      {tab === 'Chat' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 card flex flex-col h-[560px]">
            <div className="flex-1 overflow-y-auto scrollbar-thin p-5 space-y-4">
              {messages.map((m, i) => (
                <div key={i} className={`flex ${m.from === 'me' ? 'justify-end' : 'justify-start'} animate-fadeUp`}>
                  <div
                    dir="auto"
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                      m.from === 'me'
                        ? 'bg-primary-500 text-white rounded-br-sm whitespace-pre-line'
                        : m.error
                          ? 'bg-error-500/10 border border-error-500/30 text-error-300 rounded-bl-sm'
                          : 'bg-ink-card2 border border-white/10 rounded-bl-sm'
                    }`}
                  >
                    {m.from === 'ai' && (m.style || m.researched) && (
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {m.style && <span className="chip bg-primary-500/20 text-primary-300 border border-primary-300/30">{m.style}</span>}
                        {m.researched && (
                          <span className="chip bg-success-500/15 text-success-300 border border-success-500/30">
                            <Globe size={11} /> Web-researched
                          </span>
                        )}
                      </div>
                    )}
                    {m.from === 'ai' ? <TutorMarkdown content={m.text} /> : m.text}
                    {m.error && m.retryPayload && (
                      <div className="mt-2.5">
                        <button
                          type="button"
                          disabled={thinking}
                          onClick={() => retryFailedTurn(i, m.retryPayload!)}
                          className="btn-secondary text-xs !py-1.5 !px-3"
                        >
                          <RefreshCw size={12} /> Retry
                        </button>
                      </div>
                    )}
                    {m.from === 'ai' && m.sources && m.sources.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-white/10 space-y-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted flex items-center gap-1.5">
                          <Globe size={12} className="text-primary-300" /> Verified Research Sources
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {m.sources.map((src, si) => {
                            const href = safeUrl(src.url);
                            if (!href) return null;
                            return (
                              <a
                                key={`${href}-${si}`}
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg bg-ink-bg2 border border-white/10 px-2.5 py-1 text-[11px] text-primary-300 hover:border-primary-300/50 hover:text-primary-200 transition-colors max-w-full"
                              >
                                <span className="truncate max-w-[210px]">{src.title}</span>
                                <ExternalLink size={10} className="shrink-0" />
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {m.action && (
                      <button
                        className="btn-primary mt-3 text-xs"
                        onClick={() => { go(m.action!.page); }}
                      >
                        Open {m.action.label} <ArrowRight size={14} />
                      </button>
                    )}
                    {m.from === 'ai' && m.style === 'Interactive Explanation' && (
                      <div className="mt-3 flex flex-col gap-2">
                        <input
                          className="input !py-2 text-xs"
                          placeholder="Type your answer to the questions above…"
                          value={interactiveReply}
                          onChange={e => setInteractiveReply(e.target.value)}
                          onKeyDown={e => e.key === 'Enter' && submitInteractiveAnswer()}
                        />
                        <button
                          className="btn-secondary text-xs self-start"
                          disabled={!interactiveReply.trim() || thinking}
                          onClick={submitInteractiveAnswer}
                        >
                          Check my understanding
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {thinking && (
                <div className="flex justify-start animate-fadeUp" role="status" aria-live="polite">
                  <div className="bg-ink-card2 border border-primary-300/25 rounded-2xl rounded-bl-sm px-4 py-3 flex items-center gap-3">
                    <Loader2 size={16} className="animate-spin text-primary-300 shrink-0" />
                    <div className="flex flex-col">
                      <span className="text-xs font-medium text-ink-body">Generating your explanation…</span>
                      <span className="text-[11px] text-ink-muted">Researching &amp; structuring concepts</span>
                    </div>
                  </div>
                </div>
              )}
              <div ref={chatEnd} />
            </div>

            <div className="p-4 border-t border-white/10 space-y-2">
              {chatError && (
                <div className="rounded-xl bg-error-500/10 border border-error-500/30 px-3 py-2 flex items-center justify-between gap-2 text-xs text-error-300">
                  <span className="flex items-center gap-2 min-w-0">
                    <AlertTriangle size={14} className="shrink-0" />
                    <span className="truncate">{chatError}</span>
                  </span>
                  <button type="button" onClick={() => setChatError(null)} aria-label="Dismiss error" className="shrink-0 hover:opacity-80">
                    <X size={13} />
                  </button>
                </div>
              )}
              {bookPickerOpen && (
                <div className="rounded-xl bg-ink-bg2 border border-white/10 p-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-ink-muted flex items-center gap-1.5"><BookOpen size={13} className="text-primary-300" /> Ground answers in textbook:</span>
                  {books.length === 0 ? (
                    <button className="text-primary-300 hover:underline" onClick={() => go('textbooks')}>
                      No indexed textbooks yet — upload one in My Textbooks
                    </button>
                  ) : (
                    books.map(b => (
                      <button
                        key={b.id}
                        onClick={() => { setAttachedBook(b); setBookPickerOpen(false); }}
                        className={`chip border ${attachedBook?.id === b.id ? 'bg-primary-500 text-white border-primary-300' : 'bg-white/5 text-ink-body border-white/10 hover:border-primary-300/40'}`}
                      >
                        {b.title}
                      </button>
                    ))
                  )}
                </div>
              )}
              {attachedBook && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="chip bg-primary-500/15 text-primary-300 border border-primary-300/30">
                    <BookOpen size={12} /> Using textbook: {attachedBook.title}
                    <button onClick={() => setAttachedBook(null)} aria-label="Detach textbook" className="ml-1 hover:text-ink-text"><X size={12} /></button>
                  </span>
                </div>
              )}
              <div className="flex gap-2">
                <input
                  className="input flex-1"
                  placeholder="Ask any question, request research, or follow up…"
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && send(input)}
                />
                <button
                  className={`btn-ghost px-3 ${bookPickerOpen || attachedBook ? 'border-primary-300/50 text-primary-300' : ''}`}
                  title="Attach textbook from My Textbooks"
                  onClick={() => setBookPickerOpen(o => !o)}
                >
                  <Paperclip size={18} />
                </button>
                <button className="btn-primary px-4" onClick={() => send(input)} disabled={!input.trim() || thinking} aria-label="Send message">
                  {thinking ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="card p-5">
              <h3 className="font-bold text-sm mb-3 flex items-center gap-2"><Sparkles size={15} className="text-primary-300" /> Try asking</h3>
              <div className="flex flex-col gap-2">
                {[
                  'How do you solve quadratic equations by completing the square?',
                  'Explain reported speech in English with examples',
                  'اشرح أنواع الخبر في الجملة الاسمية مع أمثلة',
                  'What were the main causes of World War I?',
                  'How do ionic and covalent bonds differ?',
                  'Research the causes of inflation in modern economics',
                ].map(s => (
                  <button
                    key={s}
                    disabled={thinking}
                    className="text-left text-sm rounded-xl bg-ink-bg2 border border-white/10 px-3.5 py-2.5 hover:border-primary-300/40 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    onClick={() => send(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="card p-5">
              <h3 className="font-bold text-sm mb-1">Explain It Your Way</h3>
              <p className="text-xs text-ink-muted mb-4">{topic.trim() ? `About "${topic}"` : 'About your latest topic'}</p>
              <div className="flex flex-col gap-2">
                {explanationStyles.map(es => {
                  const Icon = iconFor[es.title];
                  return (
                    <button
                      key={es.title}
                      disabled={thinking}
                      onClick={() => explain(es.title)}
                      className="flex items-center gap-3 rounded-xl bg-ink-bg2 border border-white/10 p-3 text-left hover:border-primary-300/40 transition-colors group disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <div className="w-9 h-9 grid place-items-center rounded-lg bg-primary-500/15 text-primary-300 shrink-0"><Icon size={17} /></div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold group-hover:text-primary-300 transition-colors">{es.title}</p>
                        <p className="text-xs text-ink-muted">{es.desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'Learning Diagnosis' && (
        <div className="space-y-6 animate-fadeUp">
          <div className="card p-6">
            <h3 className="font-bold flex items-center gap-2 mb-1"><Stethoscope size={18} className="text-primary-300" /> AI Learning Diagnosis — {subject}</h3>
            <p className="text-sm text-ink-muted">Based on your lessons, quizzes, Detective results and Teach-Back sessions.</p>
            <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
              {aiDiagnosis.map(d => {
                const Icon = diagIcon[d.state];
                return (
                  <div key={d.area} className="rounded-xl bg-ink-bg2 border border-white/10 p-4 flex gap-3">
                    <Icon size={20} className={`shrink-0 mt-0.5 ${diagColor[d.state]}`} />
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-sm">{d.area}</p>
                        <span className="chip bg-white/5 text-ink-muted border border-white/10 capitalize">{d.state}</span>
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">{d.detail}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="card p-6">
            <h3 className="font-bold mb-3">Recommended next steps</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { label: 'Continue the conversation', page: 'tutor' as const, cta: 'Back to Chat' },
                { label: 'Build a Learning Map for a topic', page: 'map' as const, cta: 'Open Learning Map' },
                { label: 'Run a generated experiment', page: 'lab' as const, cta: 'Open Virtual Lab' },
              ].map(r => (
                <button key={r.label} className="card card-hover p-4 text-left" onClick={() => go(r.page)}>
                  <p className="text-sm font-semibold">{r.label}</p>
                  <p className="mt-1 text-xs text-primary-300 font-semibold">{r.cta}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
