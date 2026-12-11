export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, public readonly body?: unknown) {
    super(`${status} ${code}`);
  }
}

export interface Api {
  get<T>(path: string, params?: Record<string, string | number | undefined>): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
}

/** Waits between retries of a read. The hosted database pauses when idle and takes up to ~25 s to wake; these add up to 33 s. */
export const READ_RETRY_DELAYS_MS: readonly number[] = [3000, 6000, 12000, 12000];
/** Server-side errors that are settled facts, not a waking backend: never retried. */
const SETTLED_CODES = new Set(["api_auth_not_configured", "database_not_configured"]);

/** A failed read is retried only when the backend may be waking up: no response, a 5xx, or a gateway timeout. */
export function isTransient(error: ApiError): boolean {
  if (SETTLED_CODES.has(error.code)) return false;
  return error.status === 0 || error.status >= 500;
}

export function createApi(options: {
  getToken: () => string | null;
  onUnauthorized: () => void;
  fetchImpl?: typeof fetch;
  /** Called before each retry of a read (attempt counts from 1) and with 0 once a read succeeds or gives up. */
  onRetry?: (attempt: number) => void;
  retryDelaysMs?: readonly number[];
  sleep?: (ms: number) => Promise<void>;
}): Api {
  const doFetch = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const delays = options.retryDelaysMs ?? READ_RETRY_DELAYS_MS;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  /** Reads are retried while the backend wakes; writes are never retried (a POST may have landed). */
  async function request<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    if (method !== "GET") return once<T>(method, path, body);
    let retried = false;
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await once<T>(method, path, body);
        if (retried) options.onRetry?.(0);
        return result;
      } catch (error) {
        if (!(error instanceof ApiError) || !isTransient(error) || attempt >= delays.length) {
          if (retried) options.onRetry?.(0);
          throw error;
        }
        retried = true;
        options.onRetry?.(attempt + 1);
        await sleep(delays[attempt] ?? 0);
      }
    }
  }
  async function once<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const token = options.getToken();
    const headers: Record<string, string> = { accept: "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    let response: Response;
    try {
      response = await doFetch(path, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), cache: "no-store" });
    } catch {
      throw new ApiError(0, "network_error");
    }
    let parsed: unknown = null;
    try { parsed = await response.json(); } catch { /* non-JSON body */ }
    if (!response.ok) {
      const code = parsed && typeof parsed === "object" && "error" in parsed ? String((parsed as { error: unknown }).error) : "http_error";
      if (response.status === 401) options.onUnauthorized();
      throw new ApiError(response.status, code, parsed);
    }
    return parsed as T;
  }
  return {
    get: (path, params) => {
      const query = new URLSearchParams();
      for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined && v !== "") query.set(k, String(v));
      const qs = query.toString();
      return request("GET", qs ? `${path}?${qs}` : path);
    },
    post: (path, body) => request("POST", path, body),
  };
}

export function describeError(error: unknown): { title: string; detail: string } {
  if (error instanceof ApiError) {
    if (error.status === 0) return { title: "Cannot reach the backend", detail: "The request did not complete. Check the connection and try again." };
    if (error.status === 401) return { title: "Locked", detail: "The access token was rejected." };
    if (error.code === "api_auth_not_configured") return { title: "Backend has no access token configured", detail: "The server refuses all API calls until API_BEARER_TOKEN is set." };
    if (error.code === "database_not_configured") return { title: "Backend has no database configured", detail: "The API is running without a database, so there are no records to show." };
    if (error.status === 404) return { title: "Not found", detail: "That record does not exist." };
    if (error.status >= 500) return { title: `Backend error (${error.status})`, detail: `The server answered ${error.status} after retrying for about 30 seconds. The database pauses when idle and may still be waking up: reload in a minute.` };
    return { title: `Backend error (${error.status})`, detail: error.code };
  }
  return { title: "Unexpected error", detail: error instanceof Error ? error.message : String(error) };
}
