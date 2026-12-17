import Image from "next/image";
import Link from "next/link";
import { Big } from "@/components/Big";
import { Footer } from "@/components/Footer";
import { Icon, type IconName } from "@/components/Icon";
import { PhonePreview } from "@/components/PhonePreview";
import { SITE_LINKS } from "@/components/site-links";
import { accountOf, dashboardFor } from "@kobabot/core";
import { getSession } from "@/lib/session";

const POINTS = ["Many shops and many currencies", "Casino games, all virtual currency", "Run it all from Discord or your phone"];

const FEATURES: { t: string; d: string; icon: IconName }[] = [
  { t: "Many shops", d: "A Main Shop, VIP Shop, Event Shop. Each with its own items, roles, stock and channel.", icon: "shops" },
  { t: "Many currencies", d: "Coins, Scrap, Halloween Tokens. Price any item in one or more of them.", icon: "money" },
  { t: "No shortnames", d: "Pick console items by name and picture. KOBAbot writes the commands.", icon: "search" },
  { t: "Buttons, not commands", d: "Players use panels with buttons and dropdowns. Only they see their menus.", icon: "stack" },
  { t: "Games", d: "Coin flip, slots, blackjack, roulette and more, with your own art and limits.", icon: "games" },
  { t: "Safe money", d: "No double spending, no overselling, a full log and refunds.", icon: "safe" },
];

/** koba.games landing, laid out like the KOBA Rivals page: big words left, the app in a phone, points right. */
export default async function Home() {
  const session = await getSession();
  // Signed in: straight to their own dashboard (Player or Business).
  const go = session ? dashboardFor((await accountOf(session.userId).catch(() => null))?.accountType ?? null) : "/login";
  const goLabel = session ? "Open dashboard" : "Sign in";
  return (
    <main className="flex min-h-dvh flex-col overflow-x-hidden">
      <header className="mx-auto flex w-[min(100%-44px,1280px)] items-center justify-between py-4 lg:py-6">
        <Link href="/" aria-label="KOBAbot home">
          <Image src="/brand/koba-wordmark.png" alt="KOBA" width={140} height={45} priority className="h-10 w-auto lg:h-12" />
        </Link>
        <nav aria-label="KOBA" className="flex items-center gap-1">
          {SITE_LINKS.map((n) => (
            <Link key={n.href} href={n.href} className="hidden min-h-10 items-center gap-1.5 px-2.5 font-display text-[15px] font-bold text-koba-gold hover:text-white md:flex">
              <Icon name={n.icon} size={20} className="text-white" />
              {n.label}
            </Link>
          ))}
          <Link href={go} className="flex min-h-10 items-center px-2.5 font-display text-[15px] font-bold text-white hover:text-koba-gold">
            {session ? "Dashboard" : "Log in"}
          </Link>
        </nav>
      </header>
      {/* On phones the sections sit in a scrolling row under the logo. */}
      <nav aria-label="KOBA sections" className="mx-auto -mt-2 flex w-[min(100%-44px,1280px)] gap-1 overflow-x-auto pb-2 md:hidden">
        {SITE_LINKS.map((n) => (
          <Link key={n.href} href={n.href} className="flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-line px-3 font-display text-sm font-bold text-koba-gold">
            <Icon name={n.icon} size={18} className="text-white" />
            {n.label}
          </Link>
        ))}
      </nav>

      <section className="mx-auto grid w-[min(100%-44px,1280px)] flex-1 items-center gap-10 pb-8 lg:min-h-[calc(100vh-96px)] lg:grid-cols-[1fr_auto_1fr] lg:gap-14">
        <div>
          <h1 className="kb-tilt grid justify-items-start gap-0.5 text-[clamp(48px,17vw,110px)] leading-none lg:text-[clamp(60px,6.6vw,110px)]" aria-label="Shop. Play. Run it.">
            <Big tone="white">SHOP.</Big>
            <Big tone="white">PLAY.</Big>
            <Big>RUN IT.</Big>
          </h1>
          <p className="mt-6 max-w-[34ch] text-[16.5px] leading-relaxed text-soft">
            The Rust Console Edition bot for shops, currencies and games. Set it up from your phone. Let&apos;s Run It!
          </p>
          <ul className="mt-5 grid gap-2.5 lg:hidden">
            {POINTS.map((p) => (
              <li key={p} className="flex items-start gap-2.5 text-[15px] text-[#d4d4d8]">
                <Icon name="check" size={16} className="mt-1 shrink-0 text-koba-gold" />
                {p}
              </li>
            ))}
          </ul>
          <div className="mt-7 grid max-w-[440px] gap-3">
            <p className="stat-label text-koba-gold lg:text-left">Add KOBAbot to your server</p>
            <Link href={go} className="btn-primary min-h-[52px] text-[16.5px]">
              {goLabel}
            </Link>
            <a href="#features" className="justify-self-start font-display text-[15px] font-bold text-white underline underline-offset-4 hover:text-koba-gold">
              See what it does
            </a>
          </div>
        </div>

        {/* The dashboard in a phone, like the Rivals page shows its app. */}
        <div className="hidden lg:block">
          <div role="img" aria-label="The KOBAbot dashboard on a phone" className="relative h-[760px] w-[360px] rounded-[48px] border-[6px] border-[#1a2552] bg-koba-black p-3 shadow-[0_30px_80px_rgb(0_0_0/0.6),inset_0_0_0_2px_rgb(120_150_255/0.18)]">
            <PhonePreview />
          </div>
        </div>

        <div className="hidden lg:block">
          <h2 className="grid justify-items-start gap-0.5 text-[clamp(32px,3.1vw,48px)] leading-[1.05]" aria-label="Everything your server needs">
            <Big tone="white">EVERYTHING YOUR</Big>
            <Big>SERVER NEEDS</Big>
          </h2>
          <ul className="mt-6 grid gap-2.5">
            {POINTS.map((p) => (
              <li key={p} className="flex items-start gap-2.5 text-[15px] text-[#d4d4d8]">
                <Icon name="check" size={16} className="mt-1 shrink-0 text-koba-gold" />
                {p}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="features" className="mx-auto w-[min(100%-44px,1180px)] scroll-mt-6 py-10 text-center">
        <h2 className="text-[clamp(36px,4vw,60px)] leading-tight" aria-label="How it works">
          <Big tone="white">HOW IT</Big>{" "}
          <Big>WORKS</Big>
        </h2>
        <div className="mt-8 grid gap-3 text-left sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.t} className="card">
              <span className="mb-3 grid size-11 place-items-center text-white">
                <Icon name={f.icon} size={30} />
              </span>
              <h3 className="font-display text-[19px] font-bold title-shadow">{f.t}</h3>
              <p className="mt-1 text-[15px] leading-relaxed text-soft">{f.d}</p>
            </div>
          ))}
        </div>
      </section>
      <div className="mx-auto mt-auto w-[min(100%-44px,1180px)]">
        <Footer />
      </div>
    </main>
  );
}
