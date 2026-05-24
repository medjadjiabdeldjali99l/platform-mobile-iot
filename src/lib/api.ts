import { getAccessToken } from './auth';
import { apiBaseUrl } from './supabase';

export class ApiError extends Error {
  status: number;
  body: string;

  constructor(status: number, body: string) {
    super(body || `HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }

  /** Return the FastAPI `{ detail }` field if the body is JSON, else the raw body. */
  detail(): string {
    try {
      const parsed = JSON.parse(this.body);
      if (parsed && typeof parsed.detail === 'string') return parsed.detail;
    } catch {
      // fall through
    }
    return this.body || this.message;
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  const headers = new Headers(init.headers as HeadersInit | undefined);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${apiBaseUrl}${path}`, { ...init, headers });
  if (!res.ok) {
    const body = await res.text();
    throw new ApiError(res.status, body);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export function formatApiError(e: unknown): string {
  if (e instanceof ApiError) return e.detail();
  if (e instanceof Error) return e.message;
  return String(e);
}
