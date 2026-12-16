import { CARD_PRESETS, getOnboarding, joinLeaveDays, parseTimeRoles } from "@kobabot/core";
import { requireGuild } from "@/lib/session";
import { getCategories, getGuildRoles, getTextChannels, getVoiceChannels } from "@/lib/discord";
import { Field, PageHeader, Toggle } from "@/components/Form";
import { Icon } from "@/components/Icon";
import { Select } from "@/components/Select";
import { saveOnboardingForm } from "../setup-actions";

export const metadata = { title: "Onboarding" };

const TOKENS = "{user} {username} {server} {memberCount} {inviter} {inviteCount}";

export default async function Onboarding({ params, searchParams }: { params: Promise<{ guildId: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { guildId } = await params;
  const { saved } = await searchParams;
  await requireGuild(guildId);
  const [s, roles, text, voice, cats, days] = await Promise.all([getOnboarding(guildId), getGuildRoles(guildId), getTextChannels(guildId), getVoiceChannels(guildId), getCategories(guildId), joinLeaveDays(guildId, 14)]);
  const timeRoles = parseTimeRoles(s.timeRoles);
  const max = Math.max(1, ...days.map((d) => Math.max(d.joins, d.leaves)));
  const channelSelect = (name: string, value: string | null, list: typeof text, none = "None", prefix = "#") => (
    <Select name={name} defaultValue={value ?? ""} className="field">
      <option value="">{none}</option>
      {list.map((c) => (
        <option key={c.id} value={c.id}>
          {prefix}
          {c.name}
        </option>
      ))}
    </Select>
  );
  const roleSelect = (name: string, value: string | null) => (
    <Select name={name} defaultValue={value ?? ""} className="field">
      <option value="">None</option>
      {roles.map((r) => (
        <option key={r.id} value={r.id}>
          @{r.name}
        </option>
      ))}
    </Select>
  );
  return (
    <>
      <PageHeader title="Onboarding" subtitle="What new members see and get. Welcome, leave, auto roles, captcha and time roles need the Server Members intent switched on for the bot in the Discord Developer Portal." />
      {saved ? (
        <p className="card mb-3 flex items-center gap-2 border-koba-red text-sm">
          <Icon name="check" size={18} className="text-white" /> Saved.
        </p>
      ) : null}

      <section className="card mb-4 space-y-2">
        <h2 className="font-bold">Joins and leaves, last 14 days</h2>
        <div className="flex h-24 items-end gap-1" role="img" aria-label={`Joins ${days.reduce((a, d) => a + d.joins, 0)}, leaves ${days.reduce((a, d) => a + d.leaves, 0)} in 14 days`}>
          {days.map((d) => (
            <div key={d.day} className="flex flex-1 items-end gap-0.5" title={`${d.day}: ${d.joins} joined, ${d.leaves} left`}>
              <span className="flex-1 rounded-t bg-koba-red" style={{ height: `${(d.joins / max) * 100}%` }} />
              <span className="flex-1 rounded-t bg-muted/60" style={{ height: `${(d.leaves / max) * 100}%` }} />
            </div>
          ))}
        </div>
        <p className="text-xs text-muted">Red: joined. Grey: left. Players see their invites in /menu → Invites.</p>
      </section>

      <form action={saveOnboardingForm.bind(null, guildId)} className="space-y-4">
        <section className="card space-y-3">
          <h2 className="font-bold">Welcome</h2>
          <Toggle name="welcomeOn" label="Post a welcome message" defaultChecked={s.welcomeOn} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Welcome channel">{channelSelect("welcomeChannelId", s.welcomeChannelId, text)}</Field>
            <Field label="Card style">
              <Select name="cardPreset" defaultValue={s.cardPreset} className="field">
                {Object.entries(CARD_PRESETS).map(([id, p]) => (
                  <option key={id} value={id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Message" hint={`Tokens: ${TOKENS}`}>
            <textarea name="welcomeMessage" defaultValue={s.welcomeMessage} maxLength={1500} rows={3} className="field" />
          </Field>
          <Toggle name="welcomeCard" label="Attach the welcome card picture" defaultChecked={s.welcomeCard} />
          <Field label="Card greeting" hint="The small line above the name. Tokens: {server} {memberCount}">
            <input name="cardGreeting" defaultValue={s.cardGreeting} maxLength={60} className="field" />
          </Field>
          <Toggle name="cardShowInviter" label="Show who invited them on the card" defaultChecked={s.cardShowInviter} />
          <Toggle name="welcomeDm" label="Also send a welcome DM" defaultChecked={s.welcomeDm} />
          <Field label="DM message" hint={`Tokens: ${TOKENS}`}>
            <textarea name="dmMessage" defaultValue={s.dmMessage} maxLength={1500} rows={2} className="field" />
          </Field>
        </section>

        <section className="card space-y-3">
          <h2 className="font-bold">Leave message</h2>
          <Toggle name="leaveOn" label="Post when someone leaves" defaultChecked={s.leaveOn} />
          <Field label="Leave channel">{channelSelect("leaveChannelId", s.leaveChannelId, text)}</Field>
          <Field label="Message" hint="Tokens: {username} {server} {memberCount}">
            <textarea name="leaveMessage" defaultValue={s.leaveMessage} maxLength={1500} rows={2} className="field" />
          </Field>
        </section>

        <section className="card space-y-3">
          <h2 className="font-bold">Auto roles</h2>
          <p className="text-sm text-muted">Given to every new member. KOBAbot&apos;s role must be above them.</p>
          <div className="flex flex-wrap gap-2">
            {roles.map((r) => (
              <label key={r.id} className="cursor-pointer">
                <input type="checkbox" name="autoRoleIds" value={r.id} defaultChecked={s.autoRoleIds.includes(r.id)} className="peer sr-only" />
                <span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line px-3 text-sm peer-checked:border-white peer-checked:ring-1 peer-checked:ring-white peer-checked:font-bold peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-koba-red">
                  <span className="size-2.5 rounded-full" style={{ backgroundColor: r.color ? `#${r.color.toString(16).padStart(6, "0")}` : "#99AAB5" }} aria-hidden />
                  {r.name}
                </span>
              </label>
            ))}
          </div>
          <Field label="Wait before giving them (seconds)">
            <input type="number" name="autoRoleDelaySec" defaultValue={s.autoRoleDelaySec} min={0} max={3600} className="field" />
          </Field>
        </section>

        <section className="card space-y-3">
          <h2 className="font-bold">Captcha verify</h2>
          <p className="text-sm text-muted">Post the Verify panel with /server post → Captcha verify. Members read a code from a picture and type it to get the verified role. Three tries.</p>
          <Toggle name="verifyOn" label="Verification on" defaultChecked={s.verifyOn} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Verified role">{roleSelect("verifiedRoleId", s.verifiedRoleId)}</Field>
            <Field label="Kick if not verified after (minutes)" hint="0 never kicks.">
              <input type="number" name="verifyTimeoutMin" defaultValue={s.verifyTimeoutMin} min={0} max={10080} className="field" />
            </Field>
          </div>
          <Toggle name="verifyKick" label="Kick after the time limit or three wrong codes" defaultChecked={s.verifyKick} />
        </section>

        <section className="card space-y-3">
          <h2 className="font-bold">Where do you play?</h2>
          <p className="text-sm text-muted">A multiple-choice question: members pick Xbox, PlayStation and/or Steam and get each one&apos;s role. It shows after captcha verify, and as its own panel with /server post → Where do you play?. Steam is only a role: linking a gamertag stays console only.</p>
          <Toggle name="platformOn" label="Ask where members play" defaultChecked={s.platformOn} />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Xbox role">{roleSelect("xboxRoleId", s.xboxRoleId)}</Field>
            <Field label="PlayStation role">{roleSelect("playstationRoleId", s.playstationRoleId)}</Field>
            <Field label="Steam role">{roleSelect("steamRoleId", s.steamRoleId)}</Field>
          </div>
        </section>

        <section className="card space-y-3">
          <h2 className="font-bold">Time roles</h2>
          <p className="text-sm text-muted">Give a role once a member has been here a number of days. Checked every 5 minutes.</p>
          {[0, 1, 2, 3, 4].map((n) => (
            <div key={n} className="grid grid-cols-[1fr_8rem] gap-3">
              {roleSelect(`tr_role_${n}`, timeRoles[n]?.roleId ?? null)}
              <input type="number" name={`tr_days_${n}`} defaultValue={timeRoles[n] ? +(timeRoles[n]!.minutes / 1440).toFixed(2) : ""} min={0} step="0.01" placeholder="Days" aria-label="Days" className="field" />
            </div>
          ))}
        </section>

        <section className="card space-y-3">
          <h2 className="font-bold">Temp voice channels</h2>
          <p className="text-sm text-muted">Joining the hub channel makes a voice channel for that member. It&apos;s deleted when it empties.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Join-to-create channel">{channelSelect("tempHubId", s.tempHubId, voice, "Off", "")}</Field>
            <Field label="Category for new channels">{channelSelect("tempCategoryId", s.tempCategoryId, cats, "Same as the hub", "")}</Field>
            <Field label="Channel name" hint="Token: {username}">
              <input name="tempName" defaultValue={s.tempName} maxLength={60} className="field" />
            </Field>
            <Field label="User limit" hint="0 is no limit.">
              <input type="number" name="tempLimit" defaultValue={s.tempLimit} min={0} max={99} className="field" />
            </Field>
          </div>
        </section>

        <button className="btn-primary w-full sm:w-auto">Save onboarding</button>
      </form>
    </>
  );
}
