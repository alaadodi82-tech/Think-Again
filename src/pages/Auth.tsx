import { useEffect, useState } from 'react';
import {
  Brain, ArrowRight, ArrowLeft, Check, GraduationCap, Globe2, BookOpen, Languages,
  Sparkles, Eye, EyeOff, MailWarning,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { curriculumOptions, subjectOptions, gradeOptions, countryOptions } from '@/lib/content';
import { buildAvailableSubjects, languageOptions } from '@/lib/i18n';
import { signInEmail, signUpEmail, sendPasswordReset, signInWithGoogle, resendConfirmationEmail } from '@/lib/supabase';

const steps = ['About You', 'Studies', 'Learning Style'];

export function Onboarding({ onDone, busy }: { onDone: (data: OnboardingData) => void; busy?: boolean }) {
  const { toast } = useApp();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<OnboardingData>({
    nickname: '', age: 14, grade: 'Grade 9', country: 'Saudi Arabia',
    curriculum: 'British Curriculum / IGCSE', subjects: ['Physics', 'Biology'], language: 'en',
  });
  const [otherCurriculum, setOther] = useState(false);
  const [customSubject, setCustomSubject] = useState('');
  const [customLanguage, setCustomLanguage] = useState('');

  const set = <K extends keyof OnboardingData>(k: K, v: OnboardingData[K]) => setForm(f => ({ ...f, [k]: v }));

  const toggleSubject = (s: string) =>
    setForm(f => ({ ...f, subjects: f.subjects.includes(s) ? f.subjects.filter(x => x !== s) : [...f.subjects, s] }));

  const addCustomSubject = () => {
    const clean = customSubject.trim();
    if (!clean) return;
    setForm(f => ({
      ...f,
      subjects: f.subjects.some(x => x.toLowerCase() === clean.toLowerCase()) ? f.subjects : [...f.subjects, clean],
    }));
    setCustomSubject('');
  };

  const next = () => {
    if (step === 0 && form.nickname.trim().length < 2) {
      toast({ text: 'Please tell us your name to continue', tone: 'error' });
      return;
    }
    if (step === 1 && form.subjects.length === 0) {
      toast({ text: 'Pick at least one subject', tone: 'error' });
      return;
    }
    setStep(s => s + 1);
  };

  return (
    <div className="w-full max-w-xl animate-fadeUp">
      <div className="flex items-center justify-between mb-8">
        {steps.map((s, i) => (
          <div key={s} className="flex items-center gap-2 flex-1 last:flex-none">
            <div
              className={`w-9 h-9 rounded-full grid place-items-center text-sm font-bold shrink-0 transition-all ${
                i < step ? 'bg-success-500 text-white' : i === step ? 'bg-primary-500 text-white shadow-glow' : 'bg-white/10 text-ink-muted'
              }`}
            >
              {i < step ? <Check size={16} /> : i + 1}
            </div>
            <span className={`text-xs font-semibold hidden sm:block ${i === step ? 'text-white' : 'text-ink-muted'}`}>{s}</span>
            {i < steps.length - 1 && <div className={`h-0.5 flex-1 mx-2 rounded ${i < step ? 'bg-success-500' : 'bg-white/10'}`} />}
          </div>
        ))}
      </div>

      <div className="card p-6 md:p-8">
        {step === 0 && (
          <div className="space-y-5 animate-fadeUp">
            <div>
              <h2 className="text-xl font-bold flex items-center gap-2"><GraduationCap size={20} className="text-primary-300" /> Welcome to ThinkAgain</h2>
              <p className="mt-1 text-sm text-ink-muted">Lets personalise your learning journey.</p>
            </div>
            <div>
              <label className="label">Name or nickname</label>
              <input className="input" placeholder="e.g. Layla" value={form.nickname} onChange={e => set('nickname', e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Age</label>
                <input className="input" type="number" min={8} max={25} value={form.age} onChange={e => set('age', Number(e.target.value))} />
              </div>
              <div>
                <label className="label">Grade</label>
                <select className="select" value={form.grade} onChange={e => set('grade', e.target.value)}>
                  {gradeOptions.map(g => <option key={g}>{g}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="label">Country</label>
              <select className="select" value={form.country} onChange={e => set('country', e.target.value)}>
                {countryOptions.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5 animate-fadeUp">
            <div>
              <h2 className="text-xl font-bold flex items-center gap-2"><BookOpen size={20} className="text-primary-300" /> Your studies</h2>
              <p className="mt-1 text-sm text-ink-muted">This shapes your map, quizzes and experiments.</p>
            </div>
            <div>
              <label className="label">Curriculum</label>
              <select className="select" value={form.curriculum} onChange={e => { set('curriculum', e.target.value); setOther(e.target.value === 'Other'); }}>
                {curriculumOptions.map(c => <option key={c}>{c}</option>)}
              </select>
              {otherCurriculum && (
                <input className="input mt-2" placeholder="Tell us your educational system" value={form.customCurriculum ?? ''} onChange={e => setForm(f => ({ ...f, customCurriculum: e.target.value }))} />
              )}
            </div>
            <div>
              <label className="label">Subjects (choose any or add your own)</label>
              <div className="flex flex-wrap gap-2">
                {buildAvailableSubjects(form.subjects, subjectOptions).map(s => {
                  const on = form.subjects.includes(s);
                  return (
                    <button
                      key={s} type="button" onClick={() => toggleSubject(s)}
                      className={`chip transition-all ${on ? 'bg-primary-500 text-white shadow-glow' : 'bg-white/5 text-ink-muted border border-white/10 hover:border-primary-300/40'}`}
                    >
                      {on && <Check size={13} />} {s}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex gap-2">
                <input
                  className="input !py-2 text-xs flex-1"
                  placeholder="Add another subject (e.g. Psychology, Philosophy, Mandarin…)"
                  value={customSubject}
                  onChange={e => setCustomSubject(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomSubject(); } }}
                />
                <button type="button" className="btn-secondary text-xs shrink-0" onClick={addCustomSubject}>Add subject</button>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5 animate-fadeUp">
            <div>
              <h2 className="text-xl font-bold flex items-center gap-2"><Languages size={20} className="text-primary-300" /> Learning style</h2>
              <p className="mt-1 text-sm text-ink-muted">You can change all of this later in Settings.</p>
            </div>
            <div>
              <label className="label">Preferred language</label>
              <select
                className="select"
                value={languageOptions.some(l => l.code === form.language) ? form.language : 'other'}
                onChange={e => {
                  if (e.target.value === 'other') {
                    set('language', customLanguage.trim() || 'Other');
                  } else {
                    set('language', e.target.value);
                  }
                }}
              >
                {languageOptions.map(l => (
                  <option key={l.code} value={l.code}>{l.nativeLabel}</option>
                ))}
                <option value="other">Other language…</option>
              </select>
              {!languageOptions.some(l => l.code === form.language) && (
                <input
                  className="input mt-2"
                  placeholder="Enter your preferred language (e.g. Turkish, Urdu, Italian, Japanese)"
                  value={customLanguage}
                  onChange={e => {
                    setCustomLanguage(e.target.value);
                    if (e.target.value.trim()) set('language', e.target.value.trim());
                  }}
                />
              )}
            </div>
            <div className="rounded-xl border border-primary-300/25 bg-primary-500/10 p-4 flex gap-3">
              <Sparkles size={18} className="text-primary-300 shrink-0 mt-0.5" />
              <p className="text-sm text-ink-body">
                ThinkAgain will diagnose what you already understand, then build a personal Learning Map with your grade ({form.grade}) and {form.curriculum} content.
              </p>
            </div>
          </div>
        )}

        <div className="flex justify-between mt-8">
          <button className="btn-ghost" onClick={() => setStep(s => Math.max(0, s - 1))} disabled={step === 0}>
            <ArrowLeft size={16} /> Back
          </button>
          {step < 2 ? (
            <button className="btn-primary" onClick={next}>Continue <ArrowRight size={16} /></button>
          ) : (
            <button className="btn-primary" onClick={() => onDone(form)} disabled={busy}>
              {busy ? 'Saving…' : <>Save profile <ArrowRight size={16} /></>}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export interface OnboardingData {
  nickname: string;
  age: number;
  grade: string;
  country: string;
  curriculum: string;
  customCurriculum?: string;
  subjects: string[];
  language: string;
}

function PasswordInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        className="input pr-11" type={show ? 'text' : 'password'} placeholder={placeholder}
        value={value} onChange={e => onChange(e.target.value)}
      />
      <button
        type="button" aria-label={show ? 'Hide password' : 'Show password'}
        onClick={() => setShow(s => !s)}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-ink-muted hover:text-white transition-colors"
      >
        {show ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  );
}

export function AuthScreen() {
  const { sessionUser, saveOnboarding, toast, go } = useApp();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingData, setPendingData] = useState<OnboardingData | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [confirmPending, setConfirmPending] = useState(false);

  // Already signed in but the profile was never finished (closed during onboarding,
  // or a brand-new Google account): continue onboarding instead of asking them to log in again.
  const needsOnboarding = !!sessionUser;

  const switchMode = (m: 'login' | 'signup') => {
    setMode(m);
    setResetSent(false);
  };

  const doLogin = async () => {
    if (!email.trim() || !password) {
      toast({ text: 'Enter your email and password', tone: 'error' });
      return;
    }
    setBusy(true);
    try {
      await signInEmail(email.trim(), password);
      // AppContext reacts to the session and loads the profile -> dashboard renders.
      toast({ text: 'Welcome back! Loading your dashboard…', tone: 'success' });
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : 'Sign in failed', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const doSignUp = async () => {
    if (!fullName.trim() || !email.trim() || password.length < 6) {
      toast({ text: 'Enter your name, email, and a password of at least 6 characters', tone: 'error' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      toast({ text: 'That email address does not look valid — check it and try again', tone: 'error' });
      return;
    }
    setBusy(true);
    try {
      const { needsConfirmation } = await signUpEmail(email.trim(), password, fullName.trim());
      if (needsConfirmation) {
        setConfirmPending(true);
        return; // account exists; waiting for the user to click the email link
      }
      toast({ text: 'Account created. Now tell us about you.', tone: 'success' });
      setPendingData({
        nickname: fullName.trim(), age: 14, grade: 'Grade 9', country: 'Saudi Arabia',
        curriculum: 'British Curriculum / IGCSE', subjects: ['Physics', 'Biology'],
        language: 'en', customCurriculum: '',
      });
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : 'Sign up failed', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const doResend = async () => {
    setBusy(true);
    try {
      await resendConfirmationEmail(email.trim());
      toast({ text: 'Confirmation email sent again. Check your inbox.', tone: 'success' });
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : 'Could not resend', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  // Coming back from Google: an error fragment means the flow was cancelled or failed.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const err = params.get('error_description') ?? hash.get('error_description') ?? params.get('error') ?? hash.get('error');
    if (err) {
      const cancelled = /access_denied|cancelled|denied/i.test(err);
      toast({
        text: cancelled
          ? 'Google sign-in was cancelled. You can try again or use email and password.'
          : `Google sign-in failed: ${err}`,
        tone: 'error',
      });
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [toast]);

  const doGoogle = async () => {
    setBusy(true);
    try {
      await signInWithGoogle();
      // Browser navigates to Google; nothing further runs on success.
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : 'Google sign-in failed', tone: 'error' });
      setBusy(false);
    }
  };

  const doReset = async () => {
    if (!email.trim()) {
      toast({ text: 'Enter your email first, then tap the reset link', tone: 'error' });
      return;
    }
    setBusy(true);
    try {
      await sendPasswordReset(email.trim());
      setResetSent(true);
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : 'Could not send reset email', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const enterThinkAgain = async () => {
    if (!pendingData) return;
    setBusy(true);
    try {
      await saveOnboarding({ ...pendingData, curriculum: pendingData.customCurriculum?.trim() ? pendingData.customCurriculum : pendingData.curriculum });
      toast({ text: 'Profile saved. Welcome to ThinkAgain!', tone: 'success' });
      go('dashboard');
    } catch (e) {
      toast({ text: e instanceof Error ? e.message : 'Could not save your profile', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  // Waiting for the user to confirm their email (only when the project requires it).
  if (confirmPending && !sessionUser) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-gradient-to-b from-ink-bg to-ink-bg2">
        <div className="w-full max-w-md animate-fadeUp">
          <Logo />
          <div className="card p-8 mt-8 text-center">
            <MailWarning size={40} className="mx-auto text-primary-300" />
            <h1 className="mt-4 text-2xl font-extrabold">Confirm your email</h1>
            <p className="mt-2 text-sm text-ink-muted">
              We sent a confirmation link to <span className="font-semibold text-white">{email}</span>.
              Open it, then come back and sign in. Your account already exists — nothing is lost.
            </p>
            <div className="mt-6 space-y-3">
              <button className="btn-primary w-full py-3" onClick={doResend} disabled={busy}>
                {busy ? 'Sending…' : 'Resend confirmation email'}
              </button>
              <button className="btn-ghost w-full" onClick={() => switchMode('login')} disabled={busy}>
                I confirmed — take me to sign in
              </button>
            </div>
          </div>
          <p className="mt-6 text-center text-xs text-ink-muted">ThinkAgain — Learn step by step. Understand deeply. Progress at your own pace.</p>
        </div>
      </div>
    );
  }

  // Step 3 of sign-up: welcome screen with the working "Enter ThinkAgain" button.
  if (pendingData) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <div className="w-20 h-20 rounded-3xl bg-primary-500 grid place-items-center shadow-glow animate-float mb-6">
          <Brain size={40} className="text-white" />
        </div>
        <h1 className="text-3xl font-extrabold">Welcome, {pendingData.nickname}!</h1>
        <p className="mt-2 text-ink-muted max-w-md">Your account is ready and your answers are saved. Enter ThinkAgain to see your dashboard and Learning Map.</p>
        <button
          className="btn-primary mt-8 px-8 py-3 text-base transition-transform duration-150 hover:scale-[1.03] hover:shadow-glow active:scale-95 disabled:opacity-60"
          onClick={enterThinkAgain}
          disabled={busy}
        >
          {busy ? 'Preparing your dashboard…' : <>Enter ThinkAgain <ArrowRight size={18} /></>}
        </button>
      </div>
    );
  }

  // Onboarding (after sign-up, after Google, or a signed-in user who never finished it).
  if (pendingData || needsOnboarding) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-gradient-to-b from-ink-bg to-ink-bg2">
        <div className="w-full flex flex-col items-center">
          <Logo />
          <div className="mt-8 flex justify-center">
            <Onboarding
              busy={busy}
              onDone={d => setPendingData(d)}
            />
          </div>
        </div>
      </div>
    );
  }

  // Sign-up screen (email + password, or Google).
  if (mode === 'signup' && !sessionUser) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-gradient-to-b from-ink-bg to-ink-bg2">
        <div className="w-full max-w-md animate-fadeUp">
          <Logo />
          <div className="card p-8 mt-8">
            <h1 className="text-2xl font-extrabold">Create your account</h1>
            <p className="mt-1 text-sm text-ink-muted">Join ThinkAgain and learn step by step.</p>
            <div className="mt-6 space-y-4">
              <div>
                <label className="label">Name or nickname</label>
                <input className="input" type="text" placeholder="e.g. Layla" value={fullName} onChange={e => setFullName(e.target.value)} />
              </div>
              <div>
                <label className="label">Email</label>
                <input className="input" type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} />
              </div>
              <div>
                <label className="label">Password</label>
                <PasswordInput value={password} onChange={setPassword} placeholder="At least 6 characters" />
              </div>
              <button
                className="btn-primary w-full py-3 transition-transform duration-150 hover:scale-[1.01] active:scale-95"
                onClick={doSignUp} disabled={busy}
              >
                {busy ? 'Creating account…' : <>Create account <ArrowRight size={16} /></>}
              </button>
              <div className="flex items-center gap-3 py-1">
                <div className="h-px flex-1 bg-white/10" />
                <span className="text-[11px] font-semibold text-ink-muted">or</span>
                <div className="h-px flex-1 bg-white/10" />
              </div>
              <button
                className="w-full py-3 rounded-xl bg-white text-gray-800 font-semibold text-sm flex items-center justify-center gap-3 transition-all duration-150 hover:bg-gray-100 hover:scale-[1.01] active:scale-95 disabled:opacity-60"
                onClick={doGoogle} disabled={busy}
              >
                <GoogleIcon />
                Continue with Google
              </button>
              <button className="btn-ghost w-full" onClick={() => switchMode('login')} disabled={busy}>
                Already have an account? Sign in
              </button>
            </div>
          </div>
          <p className="mt-6 text-center text-xs text-ink-muted">ThinkAgain — Learn step by step. Understand deeply. Progress at your own pace.</p>
        </div>
      </div>
    );
  }

  // Login screen.
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-gradient-to-b from-ink-bg to-ink-bg2">
      <div className="w-full max-w-md animate-fadeUp">
        <Logo />
        <div className="card p-8 mt-8">
          {resetSent ? (
            <div className="space-y-4 text-center">
              <MailWarning size={36} className="mx-auto text-primary-300" />
              <h1 className="text-2xl font-extrabold">Check your email</h1>
              <p className="text-sm text-ink-muted">We sent a password reset link to {email}. Follow it to choose a new password, then sign in here.</p>
              <button className="btn-ghost w-full" onClick={() => setResetSent(false)}>Back to sign in</button>
            </div>
          ) : (
            <>
              <h1 className="text-2xl font-extrabold">Welcome back</h1>
              <p className="mt-1 text-sm text-ink-muted">Sign in to continue your learning journey.</p>
              <div className="mt-6 space-y-4">
                <div>
                  <label className="label">Email</label>
                  <input className="input" type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} />
                </div>
                <div>
                  <label className="label">Password</label>
                  <PasswordInput value={password} onChange={setPassword} placeholder="Your password" />
                </div>
                <button
                  className="text-xs font-semibold text-primary-300 hover:text-primary-200 transition-colors"
                  onClick={doReset} disabled={busy}
                >
                  Forgot your password?
                </button>
                <button className="btn-primary w-full py-3 transition-transform duration-150 hover:scale-[1.01] active:scale-95" onClick={doLogin} disabled={busy}>
                  {busy ? 'Signing in…' : <>Sign In <ArrowRight size={16} /></>}
                </button>
                <div className="flex items-center gap-3 py-1">
                  <div className="h-px flex-1 bg-white/10" />
                  <span className="text-[11px] font-semibold text-ink-muted">or</span>
                  <div className="h-px flex-1 bg-white/10" />
                </div>
                <button
                  className="w-full py-3 rounded-xl bg-white text-gray-800 font-semibold text-sm flex items-center justify-center gap-3 transition-all duration-150 hover:bg-gray-100 hover:scale-[1.01] active:scale-95 disabled:opacity-60"
                  onClick={doGoogle} disabled={busy}
                >
                  <GoogleIcon />
                  Continue with Google
                </button>
                <button className="btn-ghost w-full" onClick={() => switchMode('signup')} disabled={busy}>
                  New here? Create your account <Globe2 size={16} />
                </button>
              </div>
            </>
          )}
        </div>
        <p className="mt-6 text-center text-xs text-ink-muted">ThinkAgain — Learn step by step. Understand deeply. Progress at your own pace.</p>
      </div>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.71H.96v2.34A9 9 0 0 0 9 18Z" />
      <path fill="#FBBC05" d="M3.97 10.71a5.41 5.41 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.09l3.01-2.34Z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.9 11.42 0 9 0A9 9 0 0 0 .96 4.96l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z" />
    </svg>
  );
}

function Logo() {
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="w-16 h-16 rounded-2xl bg-primary-500 grid place-items-center shadow-glow animate-float">
        <Brain size={32} className="text-white" />
      </div>
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Think<span className="text-gradient">Again</span></h1>
        <p className="text-xs text-ink-muted">Learn step by step. Understand deeply.</p>
      </div>
    </div>
  );
}
