import Image from "next/image";
import { BRAND_ICON } from "./brand";
import { Icon } from "./Icon";
import { TabIcon, type TabIconName } from "./TabIcon";

const STEPS = [
  { label: "Connect your game server", done: false },
  { label: "Create a currency", done: true },
  { label: "Create a shop", done: false },
  { label: "Add items to your shop", done: false },
];
const TABS: { label: string; icon: TabIconName }[] = [
  { label: "Home", icon: "home" },
  { label: "Shops", icon: "shops" },
  { label: "Money", icon: "money" },
  { label: "Sales", icon: "sales" },
  { label: "More", icon: "more" },
];

/**
 * The dashboard Overview, drawn live for the landing page phone. It is built from the same logo, steps and commands as
 * the real dashboard (app/dashboard/[guildId]/page.tsx), so it never goes stale like a screenshot. Change both together.
 */
export function PhonePreview() {
  return (
    <div aria-hidden className="pointer-events-none flex h-full flex-col overflow-hidden rounded-[36px] bg-[#071033] text-left select-none">
      <div className="grid h-[54px] shrink-0 grid-cols-[48px_1fr_48px] items-center px-3">
        <Image src={BRAND_ICON} alt="" width={30} height={30} />
        <p className="text-center font-display text-[17px] font-bold text-white title-shadow">Overview</p>
        <Icon name="logout" size={20} className="justify-self-end text-white" />
      </div>
      <div className="flex-1 space-y-3 px-3 pt-1">
        <section className="card p-0 md:p-0">
          <div className="grid grid-cols-[1fr_1px_1fr] items-center px-3 pt-4 pb-3">
            <div className="text-center">
              <p className="stat-label text-[10px]">Sales today</p>
              <p className="stat-value mt-0.5 text-koba-gold">0</p>
            </div>
            <span className="my-1.5 self-stretch bg-white/18" />
            <div className="text-center">
              <p className="stat-label text-[10px]">Linked players</p>
              <p className="stat-value mt-0.5">0</p>
            </div>
          </div>
          <dl className="mx-3 mb-3 grid grid-cols-3 rounded-2xl bg-[#0d1433]/70 py-2.5 text-center">
            {[
              ["Shops", 0],
              ["Currencies", 2],
              ["Items", 0],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-[11px] text-muted">{k}</dt>
                <dd className="text-base font-bold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="card p-3 md:p-3">
          <p className="font-display text-base font-bold title-shadow">Setup</p>
          <ol className="mt-1 divide-y divide-line text-[13px]">
            {STEPS.map((s, i) => (
              <li key={s.label} className="flex min-h-11 items-center gap-2.5">
                {s.done ? (
                  <span className="grid size-6 shrink-0 place-items-center text-koba-green">
                    <Icon name="check" size={18} />
                  </span>
                ) : (
                  <Coin n={i + 1} />
                )}
                <span className={`flex-1 ${s.done ? "text-muted line-through" : ""}`}>{s.label}</span>
                <Icon name="next" size={14} className="text-muted" />
              </li>
            ))}
            <li className="flex min-h-11 items-center gap-2.5 py-2 text-[12.5px]">
              <Coin n={5} />
              <span>
                In Discord, run <code className="font-bold text-koba-gold">/server post</code> (Player panel, then Shop) in the channels you want.
              </span>
            </li>
          </ol>
        </section>
      </div>
      <div className="mt-3 grid shrink-0 grid-cols-5 border-t border-line bg-tabbar px-1 pt-1 pb-3">
        {TABS.map((t, i) => (
          <span key={t.label} className={`flex flex-col items-center font-display text-[10.5px] font-bold ${i === 0 ? "text-koba-red" : "text-koba-gold"}`}>
            <span className="-mt-[22px] grid size-11 place-items-center">
              <TabIcon name={t.icon} active={i === 0} size={40} edge={i === 0 ? 18 : 15} />
            </span>
            {t.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function Coin({ n }: { n: number }) {
  return (
    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-linear-to-b from-[#ffe17a] to-[#f0a10f] font-big text-[13px] text-[#3b1d00] shadow-[0_2px_0_#9a6200]">
      {n}
    </span>
  );
}
