import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE } from "./config";
import { useAuth } from "./auth";

export class ApiFail extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function call<T>(token: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${API_BASE}${path}`, {
      method: init.method ?? "GET",
      headers: { authorization: `Bearer ${token}`, ...(init.body ? { "content-type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiFail(0, "No connection to KOBA. Check your internet.");
  }
  const data = (await r.json().catch(() => ({}))) as { error?: { message?: string } } & T;
  if (!r.ok) throw new ApiFail(r.status, data.error?.message ?? "Something went wrong.");
  return data;
}

/** Fetches with the signed-in token. Signs out when the token has run out (tokens last one hour). */
export function useApi<T>(path: string | null, opts: { every?: number } = {}) {
  const { session, signOut } = useAuth();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const alive = useRef(true);
  const token = session?.token;

  const load = useCallback(async () => {
    if (!token || !path) return;
    setLoading(true);
    try {
      const d = await call<T>(token, path);
      if (alive.current) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (e instanceof ApiFail && e.status === 401) return void signOut();
      if (alive.current) setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [token, path, signOut]);

  useEffect(() => {
    alive.current = true;
    void load();
    if (!opts.every) return () => void (alive.current = false);
    const t = setInterval(() => void load(), opts.every);
    return () => {
      alive.current = false;
      clearInterval(t);
    };
  }, [load, opts.every]);

  return { data, error, loading, reload: load };
}
