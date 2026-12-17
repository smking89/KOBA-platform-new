import { type IdentityView, xboxErrorText } from "@kobabot/core";
import { unlinkIdentityAction } from "@/lib/identity-actions";
import { Icon } from "../Icon";
import { IdentityVerifier, type ChallengeJson } from "./IdentityVerifier";

/**
 * "Linked accounts": the player's central KOBA gaming identity. One Xbox gamertag and one PlayStation name, proven once
 * (Microsoft sign-in, or KOBA's random in-game Quick Chat challenge) and recognised by the site, the KOBA app, Rivals,
 * every KOBA Discord server and the store.
 */
export function LinkedAccounts({
  identities,
  xboxSignIn,
  servers,
  challenge,
  history,
  xboxLinked,
  xboxError,
  removed,
}: {
  identities: IdentityView[];
  xboxSignIn: boolean;
  servers: { id: string; name: string; community: string }[];
  challenge: ChallengeJson | null;
  history: { platform: string; name: string; status: string; source: string; createdAt: Date }[];
  xboxLinked?: boolean;
  xboxError?: string;
  removed?: boolean;
}) {
  const message = xboxErrorText(xboxError);
  const xbox = identities.find((i) => i.platform === "xbox");
  const psn = identities.find((i) => i.platform === "psn");
  const rows = [
    { id: "xbox" as const, label: "Xbox", nameLabel: "Gamertag", row: xbox },
    { id: "psn" as const, label: "PlayStation", nameLabel: "PSN name", row: psn },
  ];
  return (
    <section id="linked-accounts" className="card mb-4 space-y-4">
      <div className="flex items-center gap-3">
        <Icon name="games" size={22} />
        <div className="min-w-0">
          <h2 className="font-display text-sm font-bold tracking-[0.08em] uppercase">Linked accounts</h2>
          <p className="text-sm text-muted">Prove your Xbox or PlayStation name once. The KOBA app, Rivals, every KOBA Discord server and the store then know it's you.</p>
        </div>
      </div>

      <ul className="space-y-2">
        {rows.map(({ id, label, nameLabel, row }) => (
          <li key={id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 p-3">
            <div className="min-w-0">
              <p className="text-xs font-bold tracking-[0.08em] text-muted uppercase">{label}</p>
              {row ? (
                <p className="truncate text-sm">
                  <span className="font-bold text-white">{row.name}</span>{" "}
                  <span className="text-muted">· verified {row.method === "microsoft" ? "with Microsoft sign-in" : "in game"}</span>
                </p>
              ) : (
                <p className="text-sm text-muted">{nameLabel} not linked</p>
              )}
            </div>
            {row ? (
              <form action={unlinkIdentityAction}>
                <input type="hidden" name="platform" value={id} />
                <button type="submit" className="btn-ghost min-h-11 px-4">
                  Unlink
                </button>
              </form>
            ) : id === "xbox" && xboxSignIn ? (
              <a href="/api/xbox/link" className="btn-primary min-h-11 px-4">
                Sign in with Xbox
              </a>
            ) : null}
          </li>
        ))}
      </ul>

      {xboxLinked && xbox ? (
        <p className="flex items-center gap-2 text-sm">
          <Icon name="check" size={18} /> Xbox linked as {xbox.name}.
        </p>
      ) : null}
      {removed ? (
        <p className="flex items-center gap-2 text-sm">
          <Icon name="check" size={18} /> Xbox unlinked.
        </p>
      ) : null}
      {message ? (
        <p className="flex items-center gap-2 text-sm" role="alert">
          <Icon name="warning" size={18} /> {message}
        </p>
      ) : null}

      <IdentityVerifier servers={servers} initial={challenge} canXbox={!xbox || xbox.method !== "microsoft"} />

      {history.length ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted">Verification history</summary>
          <ul className="mt-2 space-y-1">
            {history.map((h, n) => (
              <li key={n} className="flex justify-between gap-3">
                <span className="truncate">
                  {h.name} · {h.platform === "psn" ? "PlayStation" : "Xbox"} · from {h.source === "discord" ? "Discord" : h.source === "rivals" ? "Rivals" : h.source === "app" ? "KOBA app" : "the site"}
                </span>
                <span className="shrink-0 text-muted capitalize">
                  {h.status} · {h.createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
