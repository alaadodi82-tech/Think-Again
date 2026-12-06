import type { StudentProfile } from '@/lib/supabase';

export function buildProfilePayload(profile: StudentProfile | null) {
  if (!profile) return null;
  return {
    nickname: profile.nickname,
    age: profile.age,
    grade: profile.grade,
    country: profile.country,
    curriculum: profile.curriculum,
    subjects: profile.subjects,
    language: profile.language,
    focus_mode: profile.focus_mode,
  };
}

export async function postAiJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90000);
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('The AI service timed out before finishing. Please try again.');
    }
    throw new Error('Could not connect to the AI server. Please check your connection and try again.');
  } finally {
    clearTimeout(timeout);
  }

  const rawBody = await res.text();
  let data: Record<string, unknown> | null = null;
  if (rawBody.trim()) {
    try {
      const parsed = JSON.parse(rawBody);
      if (parsed && typeof parsed === 'object') {
        data = parsed as Record<string, unknown>;
      }
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const errMsg = data && typeof data.error === 'string' && data.error.trim()
      ? data.error.trim()
      : res.status === 504 || res.status === 408
        ? 'The AI service took too long to respond. Please try again.'
        : `AI request failed (HTTP ${res.status}).`;
    throw new Error(errMsg);
  }

  if (!data) {
    if (rawBody.trim().startsWith('<')) {
      throw new Error('The AI API endpoint returned HTML instead of JSON. Please verify the backend server is running.');
    }
    throw new Error('The AI service returned an invalid response format.');
  }

  return data as T;
}
