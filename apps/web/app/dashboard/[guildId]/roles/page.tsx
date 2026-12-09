import { prisma } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { getGuildRoles, getTextChannels, type DiscordChannel, type DiscordRole } from "@/lib/discord";
import { Field, PageHeader } from "@/components/Form";
import { Select } from "@/components/Select";
import { Notice } from "../staff/ui";
import { deleteRoleMenuAction, saveRoleMenuAction } from "../community-actions";

export const metadata = { title: "Self-assign roles" };

type Menu = { id: string; name: string; description: string; roleIds: string[]; maxPick: number; channelId: string | null };

function MenuForm({ guildId, menu, roles, channels }: { guildId: string; menu: Menu | null; roles: DiscordRole[]; channels: DiscordChannel[] }) {
  return (
    <form action={saveRoleMenuAction.bind(null, guildId, menu?.id ?? null)} className="card space-y-3">
      <h2 className="font-display text-lg font-bold title-shadow">{menu ? menu.name : "New role menu"}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" hint="Shown as the menu title, like Pings or Platform.">
          <input name="name" required maxLength={60} defaultValue={menu?.name ?? ""} className="field" />
        </Field>
        <Field label="Most roles at once" hint="0 = no limit. 1 = pick one, like a platform.">
          <input name="maxPick" type="number" min={0} max={20} defaultValue={menu?.maxPick ?? 0} className="field w-40" />
        </Field>
      </div>
      <Field label="Text (optional)">
        <textarea name="description" rows={2} maxLength={300} defaultValue={menu?.description ?? ""} className="field" />
      </Field>
      <p className="text-sm font-bold">Roles players can pick (up to 20)</p>
      <div className="flex flex-wrap gap-2">
        {roles.map((r) => (
          <label key={r.id} className="cursor-pointer">
            <input type="checkbox" name="roleIds" value={r.id} defaultChecked={menu?.roleIds.includes(r.id)} className="peer sr-only" />
            <span className="inline-flex min-h-10 items-center rounded-full border border-line px-3 text-sm peer-checked:border-white peer-checked:font-bold peer-checked:text-white peer-checked:ring-1 peer-checked:ring-white peer-focus-visible:ring-2 peer-focus-visible:ring-koba-red">
              {r.name}
            </span>
          </label>
        ))}
      </div>
      <Field label="Post in channel" hint="KOBAbot posts the menu with a button per role. Changes update the posted menu. Players can also use /roles.">
        <Select name="channelId" defaultValue={menu?.channelId ?? ""} className="field">
          <option value="">Don't post (only /roles)</option>
          {channels.map((c) => (
            <option key={c.id} value={c.id}>
              #{c.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary">{menu ? "Save" : "Create menu"}</button>
        {menu ? (
          <button formAction={deleteRoleMenuAction.bind(null, guildId, menu.id)} formNoValidate className="btn-ghost">
            Delete
          </button>
        ) : null}
      </div>
    </form>
  );
}

export default async function Roles({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { guildId } = await params;
  const q = await searchParams;
  await requireGuild(guildId);
  const [menus, roles, channels] = await Promise.all([prisma.roleMenu.findMany({ where: { guildId }, orderBy: { name: "asc" } }), getGuildRoles(guildId), getTextChannels(guildId)]);
  return (
    <>
      <PageHeader title="Self-assign roles" subtitle="Menus of roles players give themselves with a button: pings, platform, region. KOBAbot's role must be above these roles." />
      <Notice saved={q.saved} error={q.error} map={{ "1": "Saved. KOBAbot updates Discord within 15 seconds." }} />
      <div className="space-y-4">
        {menus.map((m) => (
          <MenuForm key={m.id} guildId={guildId} menu={m} roles={roles} channels={channels} />
        ))}
        <MenuForm guildId={guildId} menu={null} roles={roles} channels={channels} />
      </div>
    </>
  );
}
