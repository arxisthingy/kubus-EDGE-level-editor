/**
 * Purpose: call the desktop app's own functions, written in Rust in desktop/src.
 * State: none.
 * Public API: call, sendBytes.
 */
type Invoke = <Answer>(command: string, values?: Record<string, unknown> | Uint8Array, options?: { headers: Record<string, string> }) => Promise<Answer>;

declare global {
  interface Window {
    __TAURI__: { core: { invoke: Invoke } };
  }
}

const { invoke } = window.__TAURI__.core;

/** Failures arrive as plain objects, with the same codes as in Node. */
function fail(cause: unknown): never {
  const { code, message } = cause as { code?: string; message?: string };
  throw Object.assign(new Error(message ?? String(cause), { cause }), { code });
}

export async function call<Answer>(command: string, values?: Record<string, unknown>): Promise<Answer> {
  return invoke<Answer>(command, values).catch(fail);
}

/** Headers only allow plain letters, so the values are encoded. */
export async function sendBytes<Answer>(command: string, bytes: Uint8Array, values: Record<string, string> = {}): Promise<Answer> {
  const headers = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, encodeURIComponent(value)]));
  return invoke<Answer>(command, bytes, { headers }).catch(fail);
}
