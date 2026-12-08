import { prisma } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { Empty, Field, PageHeader, Toggle } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { GamePreview, StyledTextField, TextStyler } from "@/components/TextStyler";
import { addAnnouncement, deleteAnnouncement, saveInGame, sendBroadcast, toggleAnnouncement } from "../setup-actions";

export const metadata = { title: "In-game messages" };

export default async function InGame({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const [s, servers, announcements] = await Promise.all([
    prisma.inGameSetting.findUnique({ where: { guildId } }),
    prisma.gameServer.findMany({ where: { guildId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.announcement.findMany({ where: { guildId }, orderBy: { createdAt: "asc" } }),
  ]);
  const serverChips = (name: string, picked: string[] = []) => (
    <div className="flex flex-wrap gap-2">
      {servers.map((sv) => (
        <label key={sv.id} className="cursor-pointer">
          <input type="checkbox" name={name} value={sv.id} defaultChecked={picked.includes(sv.id)} className="peer sr-only" />
          <span className="inline-flex min-h-10 items-center rounded-full border border-line px-3 text-sm peer-checked:border-koba-red peer-checked:bg-koba-red/15">{sv.name}</span>
        </label>
      ))}
    </div>
  );

  return (
    <>
      <PageHeader title="In-game messages" subtitle="What KOBAbot says inside the game. Every message can use gradient colours: tap Style text." />
      {q.saved ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="check" size={18} className="text-koba-green" /> {q.saved === "sent" ? "Sent." : "Saved."}
        </p>
      ) : null}
      {q.error ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="warning" size={18} className="text-koba-gold" /> {q.error}
        </p>
      ) : null}
      {servers.length === 0 ? <Empty>Add a game server first, under Servers.</Empty> : null}

      <form action={sendBroadcast.bind(null, guildId)} className="card space-y-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
          <Icon name="broadcast" size={22} /> Send now
        </h2>
        <StyledTextField name="message" defaultValue="" placeholder="Server restart in 10 minutes" />
        <p className="text-sm font-semibold">Servers</p>
        {serverChips("serverIds")}
        <p className="text-xs text-muted">None picked = every server.</p>
        <button className="btn-primary w-full sm:w-auto">Send to players</button>
      </form>

      <form action={saveInGame.bind(null, guildId)} className="card mt-4 space-y-4">
        <h2 className="font-display text-lg font-bold title-shadow">Welcome message</h2>
        <Toggle name="welcomeEnabled" label="Welcome players when they join" defaultChecked={s?.welcomeEnabled ?? false} />
        <StyledTextField name="welcomeMessage" defaultValue={s?.welcomeMessage ?? "Welcome {PlayerName}!"} hint="{PlayerName} is the player who joined." />
        <h2 className="pt-2 font-display text-lg font-bold title-shadow">Killfeed in game</h2>
        <Toggle name="killfeedInGame" label="Show PvP kills in game chat" defaultChecked={s?.killfeedInGame ?? false} />
        <StyledTextField
          name="killfeedTemplate"
          defaultValue={s?.killfeedTemplate ?? "{KillerPlayerName} killed {VictimPlayerName}"}
          hint="Uses the same placeholders as the Discord killfeed, like {KillerKobaScore} or {Distance}."
        />
        <button className="btn-primary w-full sm:w-auto">Save</button>
      </form>

      <section className="card mt-4 space-y-3">
        <h2 className="font-display text-lg font-bold title-shadow">Timed announcements</h2>
        {announcements.length === 0 ? <p className="text-sm text-muted">None yet.</p> : null}
        <ul className="space-y-3">
          {announcements.map((a) => (
            <li key={a.id} className="space-y-2 rounded-2xl border border-line bg-[#0d1433] p-3">
              <GamePreview styled={a.message} />
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-soft">
                  Every {a.everyMinutes} min · {a.serverIds.length ? servers.filter((sv) => a.serverIds.includes(sv.id)).map((sv) => sv.name).join(", ") : "all servers"}
                  {a.enabled ? "" : " · paused"}
                </span>
                <span className="flex gap-2">
                  <form action={toggleAnnouncement.bind(null, guildId, a.id)}>
                    <button className="btn-ghost min-h-10 text-sm">{a.enabled ? "Pause" : "Resume"}</button>
                  </form>
                  <form action={deleteAnnouncement.bind(null, guildId, a.id)}>
                    <button className="btn-ghost min-h-10 text-sm text-koba-red">Delete</button>
                  </form>
                </span>
              </div>
            </li>
          ))}
        </ul>
        <form action={addAnnouncement.bind(null, guildId)} className="space-y-3 border-t border-line pt-3">
          <p className="flex items-center gap-2 font-semibold">
            <Icon name="plus" size={18} /> New announcement
          </p>
          <StyledTextField name="message" defaultValue="" placeholder="Join our Discord: discord.gg/koba" />
          <Field label="Every (minutes)">
            <input name="everyMinutes" type="number" inputMode="numeric" min={5} max={1440} defaultValue={30} className="field" />
          </Field>
          <p className="text-sm font-semibold">Servers</p>
          {serverChips("serverIds")}
          <p className="text-xs text-muted">None picked = every server.</p>
          <button className="btn-primary w-full sm:w-auto">Add announcement</button>
        </form>
      </section>

      <section className="card mt-4 space-y-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
          <Icon name="style" size={22} /> Text styler
        </h2>
        <p className="text-sm text-soft">Make gradient text for anything in game, then copy it.</p>
        <TextStyler />
      </section>
    </>
  );
}
