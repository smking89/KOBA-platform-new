"use client";
import { useEffect, useState } from "react";
import { type ApiEndpoint, endpointPath } from "@kobabot/core/developer-catalog";

const KEY = "koba-dev-try-key";

/** Calls one endpoint from the browser with the developer's own key (kept in this tab only). */
export function TryIt({ endpoint, base }: { endpoint: ApiEndpoint; base: string }) {
  const [key, setKey] = useState("");
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(endpoint.params.map((p) => [p.name, p.example ?? ""])));
  const [out, setOut] = useState<{ status: number; ms: number; body?: string; img?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setKey(sessionStorage.getItem(KEY) ?? ""), []);

  async function send() {
    setBusy(true);
    sessionStorage.setItem(KEY, key);
    const query = new URLSearchParams();
    const body: Record<string, unknown> = {};
    for (const p of endpoint.params) {
      const v = values[p.name]?.trim();
      if (!v) continue;
      if (p.in === "query") query.set(p.name, v);
      if (p.in === "body") body[p.name] = p.type === "number" ? Number(v) : v;
    }
    const url = `${base}${endpointPath(endpoint, values)}${query.size ? `?${query}` : ""}`;
    const t = performance.now();
    try {
      const res = await fetch(url, {
        method: endpoint.method,
        headers: { authorization: `Bearer ${key}`, ...(endpoint.method === "POST" ? { "content-type": "application/json" } : {}) },
        body: endpoint.method === "POST" ? JSON.stringify(body) : undefined,
      });
      const ms = Math.round(performance.now() - t);
      if (res.headers.get("content-type")?.startsWith("image/")) setOut({ status: res.status, ms, img: URL.createObjectURL(await res.blob()) });
      else {
        const text = await res.text();
        let pretty = text;
        try {
          pretty = JSON.stringify(JSON.parse(text), null, 2);
        } catch {}
        setOut({ status: res.status, ms, body: pretty.slice(0, 20_000) });
      }
    } catch (e) {
      setOut({ status: 0, ms: 0, body: e instanceof Error ? e.message : "Request failed" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-line bg-[#0b1230] p-3">
      <p className="text-xs font-bold tracking-wide text-koba-gold uppercase">Try it</p>
      <label className="block text-xs">
        API key or access token
        <input value={key} onChange={(e) => setKey(e.target.value)} type="password" autoComplete="off" placeholder="kb_test_… or kb_live_…" className="field mt-1 font-mono text-xs" />
      </label>
      {endpoint.params.length ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {endpoint.params.map((p) => (
            <label key={p.name} className="block text-xs">
              <span className="font-mono text-white">{p.name}</span>
              {p.required ? <span className="text-koba-red"> *</span> : null} <span className="text-muted">{p.in}</span>
              <input value={values[p.name] ?? ""} onChange={(e) => setValues({ ...values, [p.name]: e.target.value })} placeholder={p.hint} className="field mt-1 text-xs" />
            </label>
          ))}
        </div>
      ) : null}
      <button type="button" onClick={send} disabled={busy || !key} className="btn-primary min-h-10 px-4 text-sm">
        {busy ? "Sending…" : `Send ${endpoint.method}`}
      </button>
      {!key ? <p className="text-xs text-muted">Paste a key to send. It stays in this browser tab only.</p> : null}
      {out ? (
        <div className="space-y-1">
          <p className={`text-xs font-bold ${out.status >= 200 && out.status < 300 ? "text-[#3ddc84]" : "text-koba-red"}`}>
            {out.status || "Network error"} · {out.ms} ms
          </p>
          {out.img ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={out.img} alt="API response" className="w-full max-w-sm rounded-lg" />
          ) : (
            <pre className="max-h-80 overflow-auto rounded-lg bg-black/30 p-2 text-[11px] leading-relaxed text-[#dfe6ff]">{out.body}</pre>
          )}
        </div>
      ) : null}
    </div>
  );
}
