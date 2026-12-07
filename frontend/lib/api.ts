export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5200';
export const SESSION_KEY = 'gk.session';

export class ApiError extends Error {
  constructor(message: string, public status = 0) {
    super(message);
  }
}

export function readToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null')?.token ?? null;
  } catch {
    return null;
  }
}

/**
 * Calls the API. Returns the parsed JSON body.
 * - 401 (session ended)  -> clears the session and sends the user to the sign-in page.
 * - 403 (not allowed)    -> ApiError with a plain message.
 * - Network failure      -> ApiError telling the user the server cannot be reached.
 */
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: opts.method ?? 'GET',
      headers: { 'Content-Type': 'application/json', ...(readToken() ? { Authorization: `Bearer ${readToken()}` } : {}) },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check your network connection and try again.');
  }
  if (res.status === 401 && !path.includes('dashboard-login')) {
    sessionStorage.removeItem(SESSION_KEY);
    if (typeof window !== 'undefined') window.location.assign('/login?expired=1');
    throw new ApiError('Your session has ended. Please sign in again.', 401);
  }
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    /* empty body */
  }
  if (res.status === 403) throw new ApiError(json?.message ?? 'You do not have permission to do this.', 403);
  if (!res.ok) throw new ApiError(json?.message ?? `The server answered with an error (${res.status}).`, res.status);
  return json as T;
}

/** Old-style endpoints answer { isSuccess, message }; throws on isSuccess=false so screens only handle one path. */
export async function call<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const j: any = await api(path, opts);
  if (j && j.isSuccess === false) throw new ApiError(j.message ?? 'The action could not be completed.');
  if (j && typeof j.responseCode === 'number' && j.responseCode >= 400) throw new ApiError(j.responseMessage ?? 'The action could not be completed.');
  return j as T;
}
