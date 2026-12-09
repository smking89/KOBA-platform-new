import Link from "next/link";
import { CLAN_CAP, PERMS, PERM_LABEL, PROFILE_PATH, RANK_ICONS, REGIONS, REGION_LABEL, can, clanInvitesFor, clanOfPlayer, memberScores, prisma, rankBadge, type ClanState } from "@kobabot/core";
import { PublicShell } from "@/components/PublicShell";
import { Field } from "@/components/Form";
import { ConfirmButton } from "@/components/ConfirmButton";
import { requireSession } from "@/lib/session";
import {
  answerInviteAction, answerRequestAction, closeClanAction, createClanAction, inviteAction, joinWithCodeAction, leaveClanAction, manageMemberAction,
  newCodeAction, setRanksAction, transferLeaderAction, updateClanAction,
} from "@/lib/clan-actions";
import { Select } from "@/components/Select";

export const metadata = { title: "My clan" };

/** Names for Discord accounts: their public page name, else their gamertag. */
async function namesFor(ids: string[]) {
  const [pages, links] = ids.length
    ? await Promise.all([
        prisma.publicProfile.findMany({ where: { kind: "player", ownerKey: { in: ids } }, select: { ownerKey: true, name: true, slug: true, published: true } }),
        prisma.playerLink.findMany({ where: { discordId: { in: ids } }, select: { discordId: true, gamertag: true } }),
      ])
    : [[], []];
  return (id: string) => {
    const p = pages.find((x) => x.ownerKey === id);
    return { name: p?.name ?? links.find((l) => l.discordId === id)?.gamertag ?? "Player", href: p?.published ? `${PROFILE_PATH.player}${p.slug}` : undefined };
  };
}

const H = ({ children }: { children: React.ReactNode }) => <h2 className="font-display text-lg font-bold text-white">{children}</h2>;

/**
 * My clan, ported from the Rivals app: make a clan or join one (4-digit code, request, invite); members see the roster
 * with rank badges; ranks with the right permissions answer requests, invite, promote, remove, make a new code and edit
 * the clan and its public page; the leader edits ranks, passes leadership or closes the clan.
 */
export default async function MyClan({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const q = await searchParams;
  const s = await requireSession("/me/clan");
  const clan = await clanOfPlayer(s.userId);
  return (
    <PublicShell>
      <h1 className="mb-4 font-display text-2xl font-bold uppercase">My clan</h1>
      {q.error ? <p className="mb-4 rounded-2xl border border-koba-red bg-surface p-3 text-sm font-bold text-white">{q.error}</p> : null}
      {q.ok ? <p className="mb-4 rounded-2xl border border-koba-green bg-surface p-3 text-sm font-bold text-white">{q.ok}</p> : null}
      {clan ? <InClan c={clan} me={s.userId} /> : <NoClan me={s.userId} />}
    </PublicShell>
  );
}

async function NoClan({ me }: { me: string }) {
  const invites = await clanInvitesFor(me);
  return (
    <div className="mx-auto max-w-md space-y-4">
      {invites.length ? (
        <section className="card space-y-3">
          <H>Invites</H>
          {invites.map((c) => (
            <div key={c.id} className="flex items-center gap-3">
              <span className="min-w-0 flex-1 truncate font-bold">
                [{c.tag}] {c.name} <span className="font-normal text-muted">· {c.members.length}/{c.cap}</span>
              </span>
              <form action={answerInviteAction.bind(null, c.id, true)}>
                <button className="btn-go min-h-11 px-4">Join</button>
              </form>
              <form action={answerInviteAction.bind(null, c.id, false)}>
                <button className="btn-ghost min-h-11 px-4">No</button>
              </form>
            </div>
          ))}
        </section>
      ) : null}

      <section className="card space-y-3">
        <H>Join with a code</H>
        <p className="text-sm text-muted">Ask the clan for their 4-digit code.</p>
        <form action={joinWithCodeAction} className="flex gap-2">
          <input name="code" inputMode="numeric" pattern="\d{4}" maxLength={4} required placeholder="1234" aria-label="Clan code" className="field w-28 text-center font-mono tracking-[0.3em]" />
          <button className="btn-primary flex-1">Join clan</button>
        </form>
      </section>

      <section className="card space-y-3">
        <H>Make a clan</H>
        <form action={createClanAction} className="space-y-3">
          <Field label="Clan name" hint="3 to 24 characters.">
            <input name="name" required minLength={3} maxLength={24} className="field" />
          </Field>
          <Field label="Tag" hint="2 to 5 letters or numbers, shown as [TAG].">
            <input name="tag" required minLength={2} maxLength={5} className="field font-mono uppercase" />
          </Field>
          <Field label="About">
            <textarea name="about" maxLength={200} rows={2} className="field" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Region">
              <Select name="region" className="field">
                {REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {REGION_LABEL[r]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Size">
              <input name="cap" type="number" min={2} max={CLAN_CAP} defaultValue={CLAN_CAP} className="field" />
            </Field>
          </div>
          <button className="btn-primary w-full">Make clan</button>
        </form>
      </section>
      <p className="text-center text-sm text-muted">
        Or find a clan page and press <strong className="text-white">Ask to join</strong>.
      </p>
    </div>
  );
}

async function InClan({ c, me }: { c: ClanState; me: string }) {
  const leader = c.leaderId === me;
  const ids = [...new Set([...c.members.map((m) => m.accountId), ...c.requests.map((r) => r.accountId), ...c.invites.map((i) => i.accountId)])];
  const [name, scores, page] = await Promise.all([namesFor(ids), memberScores(c.members.map((m) => m.accountId)), prisma.publicProfile.findFirst({ where: { kind: "clan", ownerKey: c.id }, select: { slug: true, published: true } })]);
  const rank = (id: string) => c.ranks.find((r) => r.id === c.members.find((m) => m.accountId === id)?.rankId);
  const myLevel = leader ? Infinity : (rank(me)?.level ?? 0);
  const roster = [...c.members].sort((a, b) => (rank(b.accountId)?.level ?? 0) - (rank(a.accountId)?.level ?? 0) || a.joinedAt - b.joinedAt);
  const total = [...scores.values()].reduce((a, b) => a + b, 0);

  return (
    <div className="mx-auto max-w-md space-y-4">
      <section className="card">
        <p className="font-display text-sm font-bold tracking-[0.12em] text-muted uppercase">[{c.tag}]</p>
        <p className="font-display text-2xl font-bold text-white">{c.name}</p>
        <p className="mt-1 text-sm text-soft">
          {REGION_LABEL[c.region]} · {c.members.length}/{c.cap} members · {total.toLocaleString("en-US")} clan score
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {page?.published ? (
            <Link href={`${PROFILE_PATH.clan}${page.slug}`} className="btn-ghost min-h-11 px-4">
              View clan page
            </Link>
          ) : null}
          {can(c, me, "edit") ? (
            <Link href="/me/clan/page" className="btn-primary min-h-11 px-4">
              Edit clan page
            </Link>
          ) : null}
        </div>
      </section>

      {can(c, me, "code") || can(c, me, "invite") ? (
        <section className="card space-y-3">
          <H>Bring players in</H>
          {can(c, me, "code") ? (
            <div className="flex items-center gap-3">
              <span className="text-sm text-soft">Join code</span>
              <span className="font-mono text-2xl font-bold tracking-[0.3em] text-white">{c.code}</span>
              <form action={newCodeAction.bind(null, c.id)} className="ml-auto">
                <button className="btn-ghost min-h-11 px-3 text-sm">New code</button>
              </form>
            </div>
          ) : null}
          {can(c, me, "invite") ? (
            <form action={inviteAction.bind(null, c.id)} className="flex gap-2">
              <input name="who" required placeholder="Gamertag or page address" aria-label="Who to invite" className="field flex-1" />
              <button className="btn-primary px-4">Invite</button>
            </form>
          ) : null}
          {c.invites.length ? <p className="text-xs text-muted">Waiting: {c.invites.map((i) => name(i.accountId).name).join(", ")}</p> : null}
        </section>
      ) : null}

      {can(c, me, "requests") && c.requests.length ? (
        <section className="card space-y-3">
          <H>Join requests · {c.requests.length}</H>
          {c.requests.map((r) => (
            <div key={r.accountId} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-bold">{name(r.accountId).name}</span>
              <form action={answerRequestAction.bind(null, c.id, r.accountId, true)}>
                <button className="btn-go min-h-11 px-4">Accept</button>
              </form>
              <form action={answerRequestAction.bind(null, c.id, r.accountId, false)}>
                <button className="btn-ghost min-h-11 px-4">No</button>
              </form>
            </div>
          ))}
        </section>
      ) : null}

      <section className="card">
        <H>Members</H>
        <ul className="mt-2 divide-y divide-line">
          {roster.map((m) => {
            const r = rank(m.accountId);
            const who = name(m.accountId);
            const below = m.accountId !== me && m.accountId !== c.leaderId && (r?.level ?? 0) < myLevel;
            return (
              <li key={m.accountId} className="py-2.5">
                <div className="flex items-center gap-3">
                  {r ? <img src={rankBadge(r.icon)} alt="" width={36} height={36} className="size-9 shrink-0" /> : null}
                  <span className="min-w-0 flex-1">
                    {who.href ? (
                      <Link href={who.href} className="block truncate font-bold text-white underline-offset-2 hover:underline">
                        {who.name}
                      </Link>
                    ) : (
                      <span className="block truncate font-bold text-white">{who.name}</span>
                    )}
                    <span className="block text-xs text-muted">
                      {m.accountId === c.leaderId ? "Leader" : (r?.name ?? "Member")} · {(scores.get(m.accountId) ?? 0).toLocaleString("en-US")} score
                    </span>
                  </span>
                </div>
                {below && (can(c, me, "promote") || can(c, me, "remove")) ? (
                  <div className="mt-2 flex flex-wrap justify-end gap-2">
                    {can(c, me, "promote") ? (
                      <>
                        <form action={manageMemberAction.bind(null, c.id, m.accountId, "promote")}>
                          <button className="btn-ghost min-h-10 px-3 text-sm">Promote</button>
                        </form>
                        <form action={manageMemberAction.bind(null, c.id, m.accountId, "demote")}>
                          <button className="btn-ghost min-h-10 px-3 text-sm">Demote</button>
                        </form>
                      </>
                    ) : null}
                    {can(c, me, "remove") ? (
                      <form action={manageMemberAction.bind(null, c.id, m.accountId, "remove")}>
                        <ConfirmButton message={`Remove ${who.name} from the clan?`} className="btn-ghost min-h-10 px-3 text-sm">
                          Remove
                        </ConfirmButton>
                      </form>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      {can(c, me, "edit") ? (
        <section className="card space-y-3">
          <H>Clan details</H>
          <form action={updateClanAction.bind(null, c.id)} className="space-y-3">
            <div className="grid grid-cols-[1fr_6rem] gap-3">
              <Field label="Name">
                <input name="name" defaultValue={c.name} required minLength={3} maxLength={24} className="field" />
              </Field>
              <Field label="Tag">
                <input name="tag" defaultValue={c.tag} required minLength={2} maxLength={5} className="field font-mono uppercase" />
              </Field>
            </div>
            <Field label="Short line" hint="Shown in clan lists. The clan page has its own about text.">
              <textarea name="about" defaultValue={c.about} maxLength={200} rows={2} className="field" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Region">
                <Select name="region" defaultValue={c.region} className="field">
                  {REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {REGION_LABEL[r]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Size">
                <input name="cap" type="number" min={Math.max(2, c.members.length)} max={CLAN_CAP} defaultValue={c.cap} className="field" />
              </Field>
            </div>
            <button className="btn-primary w-full">Save</button>
          </form>
        </section>
      ) : null}

      {leader ? (
        <section className="card space-y-3">
          <H>Ranks</H>
          <p className="text-sm text-muted">Top rank first. The top rank is the leader's and has every permission. Pick a badge number from 1 to {RANK_ICONS}.</p>
          <form action={setRanksAction.bind(null, c.id)} className="space-y-3">
            <input type="hidden" name="rank_count" value={Math.min(10, c.ranks.length + 1)} />
            {[...c.ranks, ...(c.ranks.length < 10 ? [null] : [])].map((r, i) => (
              <fieldset key={r?.id ?? "new"} className="space-y-2 rounded-2xl border border-line p-3">
                <legend className="px-1 text-xs font-bold text-muted uppercase">{r ? `Rank ${i + 1}` : "Add a rank"}</legend>
                {r ? <input type="hidden" name={`rank_id_${i}`} value={r.id} /> : null}
                <div className="flex items-center gap-2">
                  {r ? <img src={rankBadge(r.icon)} alt="" width={36} height={36} className="size-9 shrink-0" /> : null}
                  <input name={`rank_name_${i}`} defaultValue={r?.name ?? ""} maxLength={20} placeholder="Rank name" aria-label="Rank name" className="field flex-1" />
                  <input name={`rank_icon_${i}`} type="number" min={1} max={RANK_ICONS} defaultValue={r?.icon ?? 5} aria-label="Badge number" className="field w-20" />
                </div>
                {i > 0 ? (
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {PERMS.map((p) => (
                      <label key={p} className="flex min-h-9 items-center gap-2 text-sm text-soft">
                        <input type="checkbox" name={`rank_perm_${i}_${p}`} defaultChecked={r?.perms.includes(p)} />
                        {PERM_LABEL[p]}
                      </label>
                    ))}
                    {r ? (
                      <label className="flex min-h-9 items-center gap-2 text-sm font-bold text-white">
                        <input type="checkbox" name={`rank_drop_${i}`} /> Delete this rank
                      </label>
                    ) : null}
                  </div>
                ) : null}
              </fieldset>
            ))}
            <button className="btn-primary w-full">Save ranks</button>
          </form>
        </section>
      ) : null}

      <section className="card space-y-3">
        <H>{leader ? "Leadership" : "Leave"}</H>
        {leader && c.members.length > 1 ? (
          <form action={transferLeaderAction.bind(null, c.id)} className="flex gap-2">
            <Select name="to" aria-label="New leader" className="field flex-1">
              {roster
                .filter((m) => m.accountId !== me)
                .map((m) => (
                  <option key={m.accountId} value={m.accountId}>
                    {name(m.accountId).name}
                  </option>
                ))}
            </Select>
            <ConfirmButton message="Pass leadership? You'll drop to the next rank." className="btn-ghost px-4">
              Make leader
            </ConfirmButton>
          </form>
        ) : null}
        {leader ? (
          <form action={closeClanAction.bind(null, c.id)} className="flex gap-2">
            <input name="confirm" placeholder="Type CLOSE" aria-label="Type CLOSE to close the clan" className="field flex-1" />
            <button className="btn-primary px-4">Close clan</button>
          </form>
        ) : (
          <form action={leaveClanAction.bind(null, c.id)}>
            <ConfirmButton message="Leave the clan?" className="btn-ghost w-full">
              Leave clan
            </ConfirmButton>
          </form>
        )}
      </section>
    </div>
  );
}
