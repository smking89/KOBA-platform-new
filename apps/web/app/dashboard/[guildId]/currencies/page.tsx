import { prisma, type Currency } from "@kobabot/core";
import { Icon } from "@/components/Icon";
import { Field, PageHeader, Toggle } from "@/components/Form";
import { archiveCurrency, saveCurrency } from "../actions";

export const metadata = { title: "Currencies" };

export default async function Currencies({
  params,
  searchParams,
}: {
  params: Promise<{ guildId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { guildId } = await params;
  const { error } = await searchParams;
  const [currencies, servers] = await Promise.all([
    prisma.currency.findMany({ where: { guildId, archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.gameServer.findMany({ where: { guildId }, orderBy: { name: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="Currencies" subtitle="Make as many as you like. Every shop item can be priced in any of them." />
      {error ? <p className="card mb-3 border-koba-red text-sm">{error}</p> : null}
      <div className="space-y-3">
        {currencies.map((c) => (
          <details key={c.id} className="card group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3">
              <span className="flex items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl" style={{ backgroundColor: `${c.color}26`, color: c.color }}>
                  <Icon name="money" active size={24} />
                </span>
                <span>
                  <span className="font-semibold">{c.name}</span>
                  <span className="block text-xs text-muted">
                    Start {c.startingBalance} · Daily {c.dailyMin}–{c.dailyMax}
                    {c.endsAt ? ` · ends ${c.endsAt.toLocaleDateString()}` : ""}
                  </span>
                </span>
              </span>
              <Icon name="expand" size={20} className="text-muted transition group-open:rotate-180" />
            </summary>
            <CurrencyForm guildId={guildId} currency={c} servers={servers} />
            <form action={archiveCurrency.bind(null, guildId, c.id)} className="mt-3">
              <button className="btn-ghost w-full text-sm">Archive {c.name}</button>
            </form>
          </details>
        ))}
        <details className="card" open={currencies.length === 0}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold text-koba-red">
            <Icon name="plus" size={20} /> New currency
          </summary>
          <CurrencyForm guildId={guildId} servers={servers} />
        </details>
      </div>
    </>
  );
}

function CurrencyForm({ guildId, currency, servers }: { guildId: string; currency?: Currency; servers: { id: string; name: string }[] }) {
  const c = currency;
  return (
    <form action={saveCurrency.bind(null, guildId, c?.id ?? null)} className="mt-4 grid gap-4 sm:grid-cols-2">
      <Field label="Name">
        <input name="name" required maxLength={40} defaultValue={c?.name} placeholder="Coins" className="field" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Discord emoji">
          <input name="emoji" maxLength={8} defaultValue={c?.emoji ?? "🪙"} className="field" />
        </Field>
        <Field label="Color">
          <input name="color" type="color" defaultValue={c?.color ?? "#E10600"} className="field h-11 p-1" />
        </Field>
      </div>
      <Field label="Starting balance" hint="Given the first time a player uses it.">
        <input name="startingBalance" type="number" min={0} inputMode="numeric" defaultValue={c?.startingBalance ?? 0} className="field" />
      </Field>
      <Field label="Max balance" hint="Leave empty for no limit.">
        <input name="maxBalance" type="number" min={1} inputMode="numeric" defaultValue={c?.maxBalance ?? ""} className="field" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Daily min">
          <input name="dailyMin" type="number" min={0} inputMode="numeric" defaultValue={c?.dailyMin ?? 0} className="field" />
        </Field>
        <Field label="Daily max">
          <input name="dailyMax" type="number" min={0} inputMode="numeric" defaultValue={c?.dailyMax ?? 0} className="field" />
        </Field>
      </div>
      <Field label="Daily cooldown (hours)">
        <input name="dailyCooldownHours" type="number" min={1} inputMode="numeric" defaultValue={c?.dailyCooldownHours ?? 24} className="field" />
      </Field>
      <Field label="Used on" hint="All servers, or only one.">
        <select name="serverId" defaultValue={c?.serverId ?? ""} className="field">
          <option value="">All servers</option>
          {servers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Event end date" hint="For event currencies like Halloween Tokens. Leave empty to never end.">
        <input name="endsAt" type="date" defaultValue={c?.endsAt?.toISOString().slice(0, 10) ?? ""} className="field" />
      </Field>
      <div className="sm:col-span-2">
        <Toggle name="transferable" label="Players can send it to each other" defaultChecked={c?.transferable ?? true} />
      </div>
      <button className="btn-primary sm:col-span-2">{c ? "Save" : "Create currency"}</button>
    </form>
  );
}
