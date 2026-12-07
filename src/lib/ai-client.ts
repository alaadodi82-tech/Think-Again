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

export class AiRequestError extends Error {
  status?: number;
  code?: string;
  retryAfterSeconds?: number;
  isQuotaError: boolean;

  constructor(
    message: string,
    opts?: { status?: number; code?: string; retryAfterSeconds?: number; isQuotaError?: boolean },
  ) {
    super(message);
    this.name = 'AiRequestError';
    this.status = opts?.status;
    this.code = opts?.code;
    this.retryAfterSeconds = opts?.retryAfterSeconds;
    this.isQuotaError = Boolean(opts?.isQuotaError);
  }
}

export function isQuotaUnavailableError(err: unknown): boolean {
  if (err instanceof AiRequestError) return err.isQuotaError;
  if (err instanceof Error) {
    return /quota|resource_exhausted|429/i.test(err.message);
  }
  return false;
}

export function formatAiErrorMessage(err: unknown, fallback = 'The AI request failed. Please try again.'): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message.trim();
  }
  return fallback;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

const inFlightRequests = new Map<string, Promise<unknown>>();

export async function postAiJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const requestKey = `${url}::${stableStringify(body)}`;
  const existing = inFlightRequests.get(requestKey);
  if (existing) {
    return existing as Promise<T>;
  }

  const run = (async (): Promise<T> => {
    const maxAttempts = 2;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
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
        clearTimeout(timeout);
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw new AiRequestError('The AI service timed out before finishing. Your input has been kept — please try again.', {
            status: 504,
            code: 'UPSTREAM_TIMEOUT',
          });
        }
        if (attempt < maxAttempts - 1) {
          await new Promise(r => setTimeout(r, 1200));
          continue;
        }
        throw new AiRequestError('Could not connect to the AI server. Please check your connection and try again.', {
          code: 'NETWORK_ERROR',
        });
      }
      clearTimeout(timeout);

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
        const code = data && typeof data.code === 'string' ? data.code : undefined;
        const retryAfterHeader = res.headers.get('Retry-After');
        const parsedHeaderSeconds = retryAfterHeader && /^\d+$/.test(retryAfterHeader.trim())
          ? Number(retryAfterHeader.trim())
          : undefined;
        const retryAfterSeconds =
          data && typeof data.retryAfterSeconds === 'number' && Number.isFinite(data.retryAfterSeconds)
            ? data.retryAfterSeconds
            : parsedHeaderSeconds;

        const isQuota = res.status === 429 || code === 'RESOURCE_EXHAUSTED';
        const fallbackWait = !retryAfterSeconds
          ? 'Please wait a moment and try again.'
          : retryAfterSeconds <= 90
            ? `Please wait about ${retryAfterSeconds} seconds and try again.`
            : retryAfterSeconds <= 3600
              ? `Please wait about ${Math.ceil(retryAfterSeconds / 60)} minutes and try again.`
              : 'Free-tier daily quota reached — please wait a little while before trying again.';
        const errMsg = data && typeof data.error === 'string' && data.error.trim()
          ? data.error.trim()
          : isQuota
            ? `The Gemini AI free-tier quota is temporarily unavailable. ${fallbackWait}`
            : res.status === 504 || res.status === 408
              ? 'The AI service took too long to respond. Please try again.'
              : `AI request failed (HTTP ${res.status}).`;

        const canAutoRetry =
          attempt < maxAttempts - 1 &&
          (code === 'SERVICE_BUSY' ||
            code === 'UPSTREAM_TIMEOUT' ||
            res.status === 408 ||
            res.status === 502 ||
            res.status === 503 ||
            (isQuota && typeof retryAfterSeconds === 'number' && retryAfterSeconds > 0 && retryAfterSeconds <= 3));

        if (canAutoRetry) {
          const delayMs = isQuota && retryAfterSeconds ? Math.min(3200, retryAfterSeconds * 1000) : 1400;
          await new Promise(r => setTimeout(r, delayMs));
          continue;
        }

        throw new AiRequestError(errMsg, {
          status: res.status,
          code,
          retryAfterSeconds,
          isQuotaError: isQuota,
        });
      }

      if (!data) {
        if (rawBody.trim().startsWith('<')) {
          throw new AiRequestError('The AI API endpoint returned HTML instead of JSON. Please verify the backend server is running.');
        }
        throw new AiRequestError('The AI service returned an invalid response format.');
      }

      return data as T;
    }

    throw new AiRequestError('The Gemini service is temporarily busy. Please try again in a moment.', {
      code: 'SERVICE_BUSY',
    });
  })();

  inFlightRequests.set(requestKey, run);
  try {
    return await run;
  } finally {
    inFlightRequests.delete(requestKey);
  }
}
