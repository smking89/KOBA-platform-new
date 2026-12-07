import Image from "next/image";
import Link from "next/link";
import { Footer } from "@/components/Footer";
import { Icon, type IconName } from "@/components/Icon";
import { getSession } from "@/lib/session";

const FEATURES: { t: string; d: string; icon: IconName }[] = [
  { t: "Many shops", d: "A Main Shop, VIP Shop, Event Shop. Each with its own items, roles, stock and channel.", icon: "shops" },
  { t: "Many currencies", d: "Coins, Scrap, Halloween Tokens. Price any item in one or more of them.", icon: "money" },
  { t: "No shortnames", d: "Pick console items by name and icon. KOBAbot writes the commands.", icon: "search" },
  { t: "Buttons, not commands", d: "Players use panels with buttons and dropdowns. Only they see their menus.", icon: "stack" },
  { t: "Built for your phone", d: "Run everything from your phone. Install it like an app.", icon: "mobile" },
  { t: "Safe money", d: "No double spending, no overselling, a full log and refunds.", icon: "safe" },
];

export default async function Home() {
  const session = await getSession();
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col px-4">
      <header className="flex items-center justify-between py-4">
        <div className="flex items-center gap-2">
          <Image src="/flame.png" alt="" width={36} height={36} />
          <span className="font-display text-lg uppercase">KOBAbot</span>
        </div>
        <Link href={session ? "/dashboard" : "/api/auth/login"} className="btn-primary">
          {session ? "Dashboard" : "Log in with Discord"}
        </Link>
      </header>

      <section className="flex flex-col items-center py-10 text-center md:py-16">
        <Image src="/wordmark.png" alt="KOBA Games" width={420} height={207} priority className="h-auto w-64 md:w-96" />
        <h1 className="mt-6 font-display text-3xl uppercase leading-tight md:text-5xl">
          The Rust Console bot <span className="text-koba-red">built for easy</span>
        </h1>
        <p className="mt-4 max-w-xl text-muted">
          Shops, currencies and server tools for Rust Console Edition, run from Discord and your phone.
        </p>
        <div className="mt-6 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <Link href={session ? "/dashboard" : "/api/auth/login"} className="btn-primary">
            Get started
          </Link>
        </div>
      </section>

      <section className="grid gap-3 pb-10 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f) => (
          <div key={f.t} className="card">
            <span className="mb-3 grid size-11 place-items-center rounded-xl bg-koba-red/15 text-koba-red">
              <Icon name={f.icon} active size={24} />
            </span>
            <h2 className="font-bold">{f.t}</h2>
            <p className="mt-1 text-sm text-muted">{f.d}</p>
          </div>
        ))}
      </section>
      <div className="mt-auto">
        <Footer />
      </div>
    </main>
  );
}
