import Link from "next/link";
import { blockedDmUsers, dmSettings } from "@kobabot/core";
import { PublicShell } from "@/components/PublicShell";
import { Icon } from "@/components/Icon";
import { PendingButton } from "@/components/PendingButton";
import { DmAvatar } from "@/components/dm/Avatar";
import { saveDmSettingsAction, unblockAction } from "@/lib/dm-actions";
import { requireSession } from "@/lib/session";

export const metadata = { title: "Message settings" };

/** Who can message you, and the players you blocked. Same settings in the KOBA and Rivals apps. */
export default async function DmSettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const q = await searchParams;
  const s = await requireSession("/me/messages/settings");
  const [settings, blocked] = await Promise.all([dmSettings(s.userId), blockedDmUsers(s.userId)]);
  return (
    <PublicShell active="/me/messages">
      <div className="mb-4 flex items-center gap-3">
        <Link href="/me/messages" className="btn-ghost min-h-11 px-3" aria-label="Back to messages">
          <Icon name="back" size={20} />
        </Link>
        <h1 className="font-display text-2xl font-bold uppercase">Message settings</h1>
      </div>
      {q.saved ? (
        <p role="status" className="card mb-3 text-sm">
          Saved.
        </p>
      ) : null}

      <form action={saveDmSettingsAction} className="card mb-4 flex flex-col gap-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-display font-bold">Who can start a chat with me</legend>
          <label className="flex min-h-11 items-center gap-2">
            <input type="radio" name="allow" value="everyone" defaultChecked={settings.allow === "everyone"} className="size-4 accent-koba-red" />
            Any KOBA player
          </label>
          <label className="flex min-h-11 items-center gap-2">
            <input type="radio" name="allow" value="nobody" defaultChecked={settings.allow === "nobody"} className="size-4 accent-koba-red" />
            Nobody new (chats I already have keep working)
          </label>
        </fieldset>
        <PendingButton className="btn-go min-h-11 self-start px-5" pending="Saving…">
          Save
        </PendingButton>
      </form>

      <h2 className="mb-2 font-display text-lg font-bold uppercase">Blocked players</h2>
      {blocked.length ? (
        <ul className="card divide-y divide-line p-0">
          {blocked.map((b) => (
            <li key={b.userId} className="flex items-center gap-3 px-4 py-3">
              <DmAvatar src={b.avatar} name={b.name} size={36} />
              <span className="min-w-0 flex-1 truncate">{b.name}</span>
              <form action={unblockAction.bind(null, b.userId)}>
                <button className="btn-ghost min-h-10 px-3 text-sm">Unblock</button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="card text-sm text-soft">You haven&apos;t blocked anyone.</p>
      )}
    </PublicShell>
  );
}
