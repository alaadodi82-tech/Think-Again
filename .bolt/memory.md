# Project memory

## Product intent & audience

- Product: **ThinkAgain** — AI-powered learning platform for students (Vite + React + Tailwind + lucide-react).
- Features: AI Tutor, Learning Map, Practice, Smart Summary, textbook upload/library, **Virtual Laboratory** (interactive topic-based learning games), onboarding questionnaire (grade, curriculum, age, preferred language), email/password auth (primary), Google sign-in (optional alternative).
- Audience: students who upload PDF textbooks and study from them; difficulty adapts to registered grade/curriculum.

## Brand personality & voice

- Honesty is a core expectation: never fake success states, progress, mastery, or verification status; report implemented vs. unimplemented features explicitly; surface real database/console errors instead of generic text.
- Error/challenge feedback explains real causes and misconceptions; no silent blocking.

## Visual design & UX direction

- Premium **dark-purple** aesthetic across features.
- Virtual Lab: draggable 2D interactive canvas scenes (circuits, forces, cells, molecules, geometry, markets, sorting) with live visual effects tied to real variables, sounds with mute, XP + progress chips, floating challenge cards with hints/retry.
- Upload flow: file picker (PDF-only) + drag-and-drop, two-step confirm; explicit statuses ("Indexing…", "Ready", "Processing failed").
- Library cards: name, subject, size, upload/processing status, chapters, Open, Remove.
- Auth UX: "Enter ThinkAgain" button with subtle hover + pressed state, busy state ("Preparing your dashboard…"), password show/hide toggle, forgot-password email flow, friendly errors. "Continue with Google" button with official logo colors under an "or" divider. Separate Login and Sign Up screens.
- Post-Google-login routing: existing profile → Dashboard; new profile → profile-setup page (grade, curriculum, age, preferred language).
- Email-confirmation state (if enabled in Supabase): explicit "We sent a confirmation link" screen, note that the account exists and nothing is lost, **Resend confirmation email** button, and a sign-in shortcut after confirming.

## Decisions, constraints & rationale

- Backend: **Supabase** — private `textbooks` bucket + records table; verify upload via backend list, then save DB record; delete file if record fails (no orphans/fake successes).
- PDF extraction client-side (~first 120 pages): chapter headings with page-count fallback; text + chapters persisted.
- **Auth:** real Supabase email/password, primary path. Any email provider/domain accepted; client-side email-format validation; duplicate-email server error mapped to "This email already has an account — sign in instead". Login and Sign Up separate; server auth errors translated to plain language. Signed-in users skip login; incomplete-onboarding users resume questionnaire; sign-out actually signs out.
- **Email confirmation:** handled explicitly per Supabase project setting; unverified accounts never treated as verified. Turned-on setting lives in Supabase dashboard (Authentication → Providers → Email).
- **Google sign-in:** optional, independent of email/password. OAuth config done (Supabase Google provider + Google Cloud OAuth client, callback `https://jigozgprqlcfvebbkadk.supabase.co/auth/v1/callback`).
- **"Couldn't create your profile" root cause fixed:** the `profiles` table's ID column was an integer with a fixed default of 1 (no auto-increment) — every new profile tried to take ID 1 and collided with the original row, failing the insert after successful Google auth. Fixed by migrating the ID column to a proper auto-counter sequenced past the highest existing ID, plus a uniqueness rule locking each account to exactly one profile. Existing profile/data untouched; verified directly against the DB.
- **Profile creation hardening:** app saves profiles via upsert keyed to the signed-in account's user ID (no hardcoded IDs); repeated logins, refresh mid-setup, or interrupted first logins reuse the profile instead of duplicating. Missing optional Google profile fields (name, avatar) fall back to defaults instead of failing. Unverified identities never used to create profiles; RLS kept intact (never disabled to bypass errors).
- New users → welcome questionnaire; returning users → existing dashboard; same verified email must not create duplicates; accounts isolated per user.
- Virtual Lab engine is **rule-based** (no live AI service): topic-to-scene matching, user wording kept, clarifying question for vague input, disclosed "model note". Evaluation uses real formulas (W = F·d, I = V/R, P = V²/R); wrong answers name likely misconceptions.
- Lab sessions log score to activity history; struggled labs under "recommended revision"; completion never auto-marks mastery.
- Old fake "My Textbooks" page and lab simulation code were deleted and replaced.

## Open questions & assumptions

- **Google login end-to-end flow still needs a live manual test** after the profiles-ID fix: first-time Google login → questionnaire; existing-user login → dashboard; repeated/refresh logins; profile data intact. Cannot be clicked through from this environment.
- AI Tutor, Smart Summary, Learning Map, and Practice do not yet consume stored textbook content (storage/records ready).
- Per-student data separation unverified in practice (esp. Google-auth users sharing profile data model).
- Browser doesn't expose byte-level upload progress; progress reflects pipeline stages only.
- Lab scene-matching coverage untested; unusual topics fall back to closest scene type.
- Remaining planned work: per-section PDF upload in Tutor, Practice, Detective, Laboratory; document-based question generation.