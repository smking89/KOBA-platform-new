import Link from "next/link";
import { AUTOMATION_PRESETS, EMOTES, STEP_KINDS, TRIGGERS, automationSteps, prisma, stepSummary, type AutomationStep } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Empty, Field, PageHeader, Toggle } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { Select } from "@/components/Select";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Notice } from "../staff/ui";
import { deleteAutomationAction, runAutomationAction, saveAutomationAction, saveSkipNightAction } from "../automations-actions";

export const metadata = { title: "Automation" };

const SAVED: Record<string, string> = { automation: "Automation saved.", deleted: "Deleted.", run: "It runs within 30 seconds.", skipnight: "Skip Night saved." };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const EMPTY_ROWS = 3;

type Search = { server?: string; edit?: string; preset?: string; trigger?: string; saved?: string; error?: string };
type Automation = Awaited<ReturnType<typeof prisma.automation.findMany>>[number];

export default async function Automations({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<Search> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const servers = await prisma.gameServer.findMany({ where: { guildId }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const header = <PageHeader title="Automation" subtitle="Wipe-day scripts, random drops, restart warnings and Skip Night: KOBA runs the steps for you." />;
  if (!servers.length) {
    return (
      <>
        {header}
        <Empty>Add a game server first, under Servers.</Empty>
      </>
    );
  }
  const s = servers.find((x) => x.id === q.server) ?? servers[0]!;
  const link = (p: Record<string, string>) => `?${new URLSearchParams({ server: s.id, ...p })}`;
  const [list, skip] = await Promise.all([prisma.automation.findMany({ where: { serverId: s.id }, orderBy: { name: "asc" } }), prisma.skipNight.findUnique({ where: { serverId: s.id } })]);
  const editing: Automation | "new" | null = q.edit === "new" ? "new" : (list.find((a) => a.id === q.edit) ?? null);

  return (
    <>
      {header}
      {servers.length > 1 ? (
        <nav className="mb-3 flex flex-wrap gap-2" aria-label="Server">
          {servers.map((x) => (
            <Link key={x.id} href={`?server=${x.id}`} aria-current={x.id === s.id ? "page" : undefined} className={chip(x.id === s.id)}>
              {x.name}
            </Link>
          ))}
        </nav>
      ) : null}
      <Notice saved={q.saved} error={q.error} map={SAVED} />
      {editing ? (
        <Editor guildId={guildId} serverId={s.id} a={editing === "new" ? null : editing} q={q} link={link} />
      ) : (
        <>
          <section className="card space-y-3">
            <div className="flex items-center gap-2">
              <h2 className="flex-1 font-display text-lg font-bold title-shadow">Automations · {list.length}</h2>
              <Link href={link({ edit: "new" })} className="btn-primary min-h-10">
                <Icon name="plus" size={18} /> Add
              </Link>
            </div>
            {list.length === 0 ? <p className="text-sm text-muted">Start from one of these, then change the steps to suit your server.</p> : null}
            <ul className="space-y-2">
              {list.map((a) => {
                const st = automationSteps(a.steps);
                return (
                  <li key={a.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3">
                    <Link href={link({ edit: a.id })} className="flex min-w-0 flex-1 items-center gap-3">
                      <Icon name="clock" size={22} active={a.enabled} />
                      <span className="min-w-0 text-sm">
                        <span className="block font-semibold">{a.name}</span>
                        <span className="block text-xs text-muted">
                          {when(a)} · {st.length} step{st.length === 1 ? "" : "s"}
                          {a.enabled ? "" : " · off"}
                        </span>
                      </span>
                    </Link>
                    <form action={runAutomationAction.bind(null, guildId, s.id, a.id)}>
                      <button className="btn-ghost min-h-10 text-sm" disabled={!!a.runningSince || a.runRequested}>
                        <Icon name="play" size={16} /> {a.runningSince ? "Running" : a.runRequested ? "Starting" : "Run now"}
                      </button>
                    </form>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap gap-2 pt-1">
              {AUTOMATION_PRESETS.map((p) => (
                <Link key={p.id} href={link({ edit: "new", preset: p.id })} className={chip(false)}>
                  <Icon name="plus" size={16} /> {p.label}
                </Link>
              ))}
            </div>
          </section>
          <SkipNightCard guildId={guildId} serverId={s.id} skip={skip} />
        </>
      )}
      <p className="mt-4 text-xs text-muted">
        Timed messages without steps are under{" "}
        <Link href={`/dashboard/${guildId}/broadcasts`} className="underline">
          Broadcasts
        </Link>
        , raid windows under{" "}
        <Link href={`/dashboard/${guildId}/zones`} className="underline">
          Zones
        </Link>
        . What players see for Skip Night and drops is under Messages &gt; Automation.
      </p>
    </>
  );
}

const chip = (on: boolean) => `inline-flex min-h-10 items-center gap-1 rounded-full border px-3 text-sm ${on ? "border-white font-bold text-white ring-1 ring-white" : "border-line"}`;

function when(a: Pick<Automation, "trigger" | "days" | "times" | "everyMinutes" | "wipeDelayMin" | "timeZone">) {
  if (a.trigger === "schedule") return `${a.days.length ? a.days.map((d) => DAYS[d]).join(" ") : "Daily"} ${a.times.join(", ")}${a.timeZone === "UTC" ? " UTC" : ""}`;
  if (a.trigger === "interval") return `Every ${a.everyMinutes} min`;
  if (a.trigger === "wipe") return `${a.wipeDelayMin} min after a wipe`;
  return "By hand";
}

function SkipNightCard({ guildId, serverId, skip }: { guildId: string; serverId: string; skip: Awaited<ReturnType<typeof prisma.skipNight.findUnique>> }) {
  return (
    <form action={saveSkipNightAction.bind(null, guildId, serverId)} className="card mt-4 space-y-4">
      <div className="flex items-center gap-2">
        <Icon name="eye" size={24} active={skip?.enabled} />
        <h2 className="flex-1 font-display text-lg font-bold title-shadow">Skip Night</h2>
      </div>
      <p className="text-sm text-soft">Players vote with an emote. When enough of the players online vote, KOBA makes it morning.</p>
      <Toggle name="enabled" label="Skip Night is on" defaultChecked={skip?.enabled ?? false} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Vote emote">
          <Select name="emote" defaultValue={skip?.emote ?? "d11_quick_chat_responses_slot_0"} className="field">
            {EMOTES.map((x) => (
              <option key={x.id} value={x.id}>
                {x.group} · {x.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Players who must vote (%)" hint="Of everyone online.">
          <input name="percent" type="number" inputMode="numeric" min={1} max={100} defaultValue={skip?.percent ?? 50} className="field" />
        </Field>
        <Field label="At least this many votes">
          <input name="minVotes" type="number" inputMode="numeric" min={1} max={100} defaultValue={skip?.minVotes ?? 2} className="field" />
        </Field>
        <Field label="Vote stays open (seconds)">
          <input name="windowSec" type="number" inputMode="numeric" min={15} max={600} defaultValue={skip?.windowSec ?? 60} className="field" />
        </Field>
        <Field label="Cooldown after a skip (minutes)">
          <input name="cooldownMin" type="number" inputMode="numeric" min={0} max={1440} defaultValue={skip?.cooldownMin ?? 20} className="field" />
        </Field>
        <Field label="Command when it passes" hint="Sets the time of day. Checked on the beta server.">
          <input name="command" maxLength={200} defaultValue={skip?.command ?? "env.time 8"} className="field font-mono text-sm" />
        </Field>
      </div>
      <button className="btn-primary w-full sm:w-auto">Save Skip Night</button>
    </form>
  );
}

function StepRow({ step }: { step?: AutomationStep }) {
  const text = step ? ("text" in step ? step.text : "kit" in step ? step.kit : "") : "";
  const num = step ? (step.kind === "wait" ? step.seconds : step.kind === "kitRandom" ? step.count : "") : "";
  return (
    <li className="grid gap-2 rounded-2xl border border-line p-3 sm:grid-cols-[12rem_1fr_7rem]">
      <Select name="stepKind" defaultValue={step?.kind ?? ""} className="field" aria-label="Step">
        <option value="">(empty)</option>
        {STEP_KINDS.map((k) => (
          <option key={k.id} value={k.id}>
            {k.label}
          </option>
        ))}
      </Select>
      <input name="stepText" defaultValue={text} placeholder="Message, command or kit name" className="field" aria-label="Message, command or kit" />
      <input name="stepNum" type="number" inputMode="numeric" min={0} defaultValue={num} placeholder="Secs / count" className="field" aria-label="Seconds to wait, or how many players" />
    </li>
  );
}

function Editor({ guildId, serverId, a, q, link }: { guildId: string; serverId: string; a: Automation | null; q: Search; link: (p: Record<string, string>) => string }) {
  const preset = AUTOMATION_PRESETS.find((p) => p.id === q.preset)?.input;
  const base = (a ?? preset ?? {}) as Partial<Automation>;
  const steps = automationSteps(base.steps);
  const trigger = TRIGGERS.find((t) => t.id === (q.trigger ?? base.trigger))?.id ?? "manual";
  const keep = { edit: a?.id ?? "new", ...(q.preset ? { preset: q.preset } : {}) };
  return (
    <section className="card space-y-4">
      <div className="flex items-center gap-2">
        <Link href={link({})} className="btn-ghost min-h-10" aria-label="Back">
          <Icon name="back" size={20} />
        </Link>
        <h2 className="flex-1 font-display text-lg font-bold title-shadow">{a ? a.name : "New automation"}</h2>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label="When it runs">
        {TRIGGERS.map((t) => (
          <Link key={t.id} href={link({ ...keep, trigger: t.id })} aria-current={t.id === trigger ? "page" : undefined} className={chip(t.id === trigger)}>
            {t.label}
          </Link>
        ))}
      </nav>
      <form action={saveAutomationAction.bind(null, guildId, serverId, a?.id ?? null)} className="space-y-4">
        <input type="hidden" name="trigger" value={trigger} />
        <Toggle name="enabled" label="On" defaultChecked={a?.enabled ?? true} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name">
            <input name="name" required maxLength={40} defaultValue={base.name ?? ""} className="field" />
          </Field>
          <Field label="Skip it when fewer players are online" hint="0 = always run. Run now ignores this.">
            <input name="minPlayers" type="number" inputMode="numeric" min={0} max={200} defaultValue={base.minPlayers ?? 0} className="field" />
          </Field>
          {trigger === "interval" ? (
            <Field label="Every (minutes)">
              <input name="everyMinutes" type="number" inputMode="numeric" min={5} max={10080} defaultValue={base.everyMinutes ?? 60} className="field" />
            </Field>
          ) : null}
          {trigger === "wipe" ? (
            <Field label="Minutes after the wipe" hint="KOBA sees a wipe within a few minutes of it.">
              <input name="wipeDelayMin" type="number" inputMode="numeric" min={0} max={720} defaultValue={base.wipeDelayMin ?? 5} className="field" />
            </Field>
          ) : null}
        </div>
        {trigger === "schedule" ? (
          <fieldset className="space-y-3 rounded-2xl border border-line p-3">
            <legend className="px-1 text-sm font-semibold">When</legend>
            <div className="flex flex-wrap gap-2">
              {DAYS.map((d, i) => (
                <label key={d} className="flex min-h-10 items-center gap-2 rounded-full border border-line px-3 text-sm">
                  <input type="checkbox" name="days" value={i} defaultChecked={(base.days ?? []).includes(i)} className="size-5 accent-koba-red" />
                  {d}
                </label>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Times" hint="24-hour, e.g. 18:00, 21:30. No days ticked = every day.">
                <input name="times" defaultValue={(base.times ?? []).join(", ")} className="field" placeholder="18:00" />
              </Field>
              <Field label="Time zone" hint="e.g. America/New_York.">
                <input name="timeZone" defaultValue={base.timeZone ?? "UTC"} className="field" />
              </Field>
            </div>
          </fieldset>
        ) : null}
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-semibold">Steps, in order</legend>
          <ol className="space-y-2">
            {steps.map((st, i) => (
              <StepRow key={i} step={st} />
            ))}
            {[...Array(EMPTY_ROWS)].map((_, i) => (
              <StepRow key={`e${i}`} />
            ))}
          </ol>
          <p className="text-xs text-muted">Wait: seconds in the number box. Kit for random players: how many in the number box. Save to get more empty rows.</p>
        </fieldset>
        <button className="btn-primary w-full sm:w-auto">Save automation</button>
      </form>
      {a ? (
        <>
          <ul className="space-y-1 text-xs text-muted">
            {steps.map((st, i) => (
              <li key={i}>
                {i + 1}. {stepSummary(st)}
              </li>
            ))}
          </ul>
          <form action={deleteAutomationAction.bind(null, guildId, serverId, a.id)}>
            <ConfirmButton className="btn-ghost text-koba-red" message={`Delete ${a.name}?`}>
              Delete
            </ConfirmButton>
          </form>
        </>
      ) : null}
    </section>
  );
}
