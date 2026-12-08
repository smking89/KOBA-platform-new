import Link from "next/link";
import { KIT_SLOT_COUNT, MAX_HASHTAGS, decodeKit, getItem, prisma, stripeConfigured } from "@kobabot/core";
import { requireSession } from "@/lib/session";
import { Icon } from "@/components/Icon";
import { price } from "@/components/ListingCard";
import { PublicShell } from "@/components/PublicShell";
import { TagPicker } from "@/components/TagPicker";
import { KitCover } from "@/components/KitCover";
import { claimAction, connectStripeAction, coverAction, listAction, verifyAction } from "./actions";

export const metadata = { title: "Sell kits · KOBA marketplace" };

export default async function Sell({ searchParams }: { searchParams: Promise<{ kit?: string; error?: string; saved?: string; claim?: string }> }) {
  const q = await searchParams;
  const session = await requireSession(`/market/sell${q.kit ? `?kit=${q.kit}` : ""}`);
  const [seller, claims, listings] = await Promise.all([
    prisma.marketSeller.findUnique({ where: { id: session.userId } }),
    prisma.serverClaim.findMany({ where: { ownerId: session.userId }, orderBy: { createdAt: "desc" } }),
    prisma.marketListing.findMany({ where: { sellerId: session.userId }, omit: { cover: true, autoImage: true }, orderBy: { createdAt: "desc" } }),
  ]);
  const kit = q.kit ? decodeKit(q.kit) : null;
  const verified = claims.filter((c) => c.verifiedAt);
  const pending = claims.find((c) => !c.verifiedAt && c.id === q.claim) ?? claims.find((c) => !c.verifiedAt);
  const step = (n: number, done: boolean, title: string) => (
    <h2 className="flex items-center gap-2 font-display text-lg font-bold title-shadow">
      <span className={`grid size-7 place-items-center rounded-full border text-sm ${done ? "border-koba-green text-koba-green" : "border-line"}`}>{done ? <Icon name="check" size={16} /> : n}</span>
      {title}
    </h2>
  );

  return (
    <PublicShell active="/market">
      <h1 className="font-display text-2xl font-bold title-shadow">Sell your kits</h1>
      <p className="mb-4 text-sm text-soft">Kits sell for real money. Buyers pay by card, the kit is given to them on your server, and you are paid through Stripe.</p>
      {q.error ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="warning" size={18} className="text-koba-gold" /> {q.error}
        </p>
      ) : null}
      {q.saved ? (
        <p className="card mb-3 flex items-center gap-2 text-sm">
          <Icon name="check" size={18} className="text-koba-green" /> {q.saved === "code" ? "Code sent. Look in your server's game chat." : "Saved."}
        </p>
      ) : null}

      <div className="space-y-4">
        <section className="card space-y-3">
          {step(1, !!seller?.payoutsEnabled, "Get paid")}
          {seller?.payoutsEnabled ? (
            <p className="text-sm text-soft">Payouts are on for @{seller.handle}.</p>
          ) : !stripeConfigured() ? (
            <p className="text-sm text-muted">Payments are not set up on KOBA yet. You can still claim servers and prepare listings.</p>
          ) : (
            <form action={connectStripeAction} className="space-y-3">
              <p className="text-sm text-soft">Stripe pays your share straight to your bank. KOBA keeps a small fee per sale.</p>
              <label className="block text-sm font-semibold">
                Email for Stripe
                <input name="email" type="email" required className="field mt-1.5" />
              </label>
              <button className="btn-primary">{seller?.stripeAccountId ? "Finish Stripe setup" : "Connect Stripe"}</button>
            </form>
          )}
        </section>

        <section className="card space-y-3">
          {step(2, verified.length > 0, "Claim your server")}
          <p className="text-sm text-soft">Prove it&apos;s your server: KOBA connects with your RCON details and shows a code in game chat. Type it here. Your RCON details are stored encrypted and used only to deliver kits you sell.</p>
          {verified.length ? (
            <ul className="space-y-1 text-sm">
              {verified.map((c) => (
                <li key={c.id} className="flex items-center gap-2">
                  <Icon name="verified" size={16} className="text-koba-green" /> {c.hostname || c.host} ({c.host}:{c.rconPort})
                </li>
              ))}
            </ul>
          ) : null}
          {pending ? (
            <form action={verifyAction.bind(null, pending.id)} className="flex flex-wrap items-end gap-2">
              <label className="block text-sm font-semibold">
                Code from game chat for {pending.hostname || pending.host}
                <input name="code" required maxLength={6} autoComplete="one-time-code" className="field mt-1.5 w-40 uppercase tracking-widest" />
              </label>
              <button className="btn-primary">Confirm</button>
            </form>
          ) : null}
          <details>
            <summary className="cursor-pointer text-sm font-semibold">{verified.length ? "Claim another server" : "Enter RCON details"}</summary>
            <form action={claimAction} className="mt-3 space-y-2">
              <div className="grid gap-2 sm:grid-cols-[1fr_120px]">
                <input name="host" required placeholder="Server IP or host name" aria-label="Server IP or host name" className="field" />
                <input name="port" required inputMode="numeric" placeholder="RCON port" aria-label="WebRCON port" className="field" />
              </div>
              <input name="password" type="password" required placeholder="RCON password" aria-label="WebRCON password" className="field" autoComplete="off" />
              <button className="btn-primary">Send code to game chat</button>
            </form>
          </details>
        </section>

        <section className="card space-y-3">
          {step(3, listings.length > 0, "List a kit")}
          {!kit ? (
            <p className="text-sm text-soft">
              Build or load the kit in the{" "}
              <Link href="/kits" className="font-semibold text-koba-red underline">
                kit builder
              </Link>
              , then tap &quot;Sell on the marketplace&quot;.
            </p>
          ) : !verified.length ? (
            <p className="text-sm text-muted">Claim a server first.</p>
          ) : (
            <form action={listAction.bind(null, q.kit!)} className="space-y-3">
              <p className="text-sm">
                Kit <b>{kit.name}</b>: {kit.items.length} of {KIT_SLOT_COUNT} slots ({kit.items.slice(0, 4).map((i) => getItem(i.shortname)?.name ?? i.shortname).join(", ")}
                {kit.items.length > 4 ? "…" : ""})
              </p>
              <p className="text-xs text-muted">The kit must exist on the server with this exact name. Send it from the kit builder first.</p>
              <label className="block text-sm font-semibold">
                Server
                <select name="claimId" className="field mt-1.5">
                  {verified.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.hostname || c.host}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-semibold">
                Title
                <input name="title" required minLength={3} maxLength={80} defaultValue={`${kit.name} kit`} className="field mt-1.5" />
              </label>
              <label className="block text-sm font-semibold">
                Description
                <textarea name="description" rows={3} maxLength={2000} className="field mt-1.5" />
              </label>
              <label className="block text-sm font-semibold">
                Price (USD)
                <input name="price" required inputMode="decimal" placeholder="4.99" className="field mt-1.5 w-32" />
              </label>
              <TagPicker maxHashtags={MAX_HASHTAGS} />
              <button className="btn-primary">Publish listing</button>
            </form>
          )}
          {listings.length ? (
            <ul className="space-y-2 border-t border-line pt-3">
              {listings.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="w-24 shrink-0">
                    <KitCover id={l.id} coverSha={l.coverSha} items={(Array.isArray(l.items) ? l.items : []) as { shortname: string }[]} title={l.title} />
                  </span>
                  <span className="flex-1">
                    <Link href={`/market/${l.id}`} className="font-semibold">
                      {l.title}
                    </Link>
                    <span className="block text-xs text-muted">
                      {price(l.priceCents, l.currency)} · {l.sales} sold · {l.status === "live" ? "Live" : "Hidden until payouts are on"}
                    </span>
                  </span>
                  <form action={coverAction.bind(null, l.id)} className="flex w-full items-center gap-2">
                    <input name="cover" type="file" accept="image/png,image/jpeg,image/webp" required aria-label={`Cover picture for ${l.title}`} className="field text-xs file:mr-2 file:rounded-md file:border-0 file:bg-white/10 file:px-2 file:py-1 file:text-white" />
                    <button className="btn-ghost shrink-0 inline-flex items-center gap-1.5">
                      <Icon name="upload" size={16} /> Cover
                    </button>
                  </form>
                  <p className="w-full text-xs text-muted">Tall pictures fit best (3 wide by 4 high), like the in-game inventory.</p>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      </div>
    </PublicShell>
  );
}
