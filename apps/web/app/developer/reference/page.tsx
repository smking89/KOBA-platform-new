import { API_ENDPOINTS, API_SCOPES } from "@kobabot/core/developer-catalog";
import { Code, DevShell, Pill } from "@/components/dev/DevShell";
import { TryIt } from "@/components/dev/TryIt";
import { apiBase } from "@/lib/dev-url";

export const metadata = { title: "API reference" };

const GROUPS = ["Maps", "Catalog", "Rankings", "Marketplace", "Servers", "Account", "Identity", "Messages", "Astro"] as const;

export default function Reference() {
  const base = apiBase();
  return (
    <DevShell active="/reference" title="API reference" intro={<>Base URL <code className="text-white">{base}</code>. Send <code className="text-white">Authorization: Bearer &lt;key&gt;</code> with every call.</>}>
      <nav aria-label="Endpoints" className="card mb-4 flex flex-wrap gap-2 text-sm">
        {GROUPS.map((g) => (
          <a key={g} href={`#${g.toLowerCase()}`} className="inline-flex min-h-9 items-center rounded-full border border-line px-3 font-semibold text-soft hover:border-white hover:text-white">
            {g}
          </a>
        ))}
      </nav>
      <div className="space-y-6">
        {GROUPS.map((g) => (
          <section key={g} id={g.toLowerCase()} className="scroll-mt-20 space-y-3">
            <h2 className="font-display text-xl font-bold">{g}</h2>
            {API_ENDPOINTS.filter((e) => e.group === g).map((e) => (
              <article key={e.id} id={`ep-${e.id}`} className="card grid scroll-mt-20 grid-cols-[minmax(0,1fr)] gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-2 text-sm text-soft">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold ${e.method === "GET" ? "bg-[#16a85b] text-white" : "bg-koba-red text-white"}`}>{e.method}</span>
                    <code className="break-all font-bold text-white">{e.path}</code>
                  </p>
                  <p>{e.summary}</p>
                  <div className="flex flex-wrap gap-1.5">
                    <Pill tone="gold">{e.scope === "oauth" ? "Login with KOBA token" : e.scope}</Pill>
                    {API_SCOPES.find((s) => s.id === e.scope)?.needsOwner ? <Pill>owner approval</Pill> : null}
                    {e.returns === "png" ? <Pill>image/png</Pill> : <Pill>JSON</Pill>}
                  </div>
                  {e.params.length ? (
                    <table className="w-full text-left text-xs">
                      <thead className="text-muted">
                        <tr>
                          <th className="py-1 pr-2 font-semibold">Name</th>
                          <th className="py-1 pr-2 font-semibold">In</th>
                          <th className="py-1 font-semibold">About</th>
                        </tr>
                      </thead>
                      <tbody>
                        {e.params.map((p) => (
                          <tr key={p.name} className="border-t border-line align-top">
                            <td className="py-1.5 pr-2 font-mono text-white">
                              {p.name}
                              {p.required ? <span className="text-koba-red">*</span> : null}
                            </td>
                            <td className="py-1.5 pr-2">{p.in}</td>
                            <td className="py-1.5">{p.hint}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : null}
                  <Code>{`curl ${e.method === "POST" ? "-X POST " : ""}"${base}${e.path}"${e.method === "POST" ? ` \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(Object.fromEntries(e.params.filter((p) => p.in === "body").map((p) => [p.name, p.type === "number" ? Number(p.example) : p.example])))}'` : ""} \\\n  -H "Authorization: Bearer $KOBA_KEY"`}</Code>
                </div>
                <TryIt endpoint={e} base={base} />
              </article>
            ))}
          </section>
        ))}
      </div>
    </DevShell>
  );
}
