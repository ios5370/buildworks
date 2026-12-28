export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {super(message);this.name='ApiError';}
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; raw?: boolean } = {}): Promise<T> {
  const res = await fetch(path, {
    method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
    headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      msg = data?.error || msg;
    } catch {
      try {
        msg = (await res.text()).slice(0, 300) || msg;
      } catch {
        /* ignore */
      }
    }
    throw new ApiError(msg,res.status);
  }
  if (opts.raw) return res as unknown as T;
  return (await res.json()) as T;
}
