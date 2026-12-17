import Image from "next/image";
import Link from "next/link";
import { BackButton } from "@/components/BackButton";
import { Icon } from "@/components/Icon";
import { TopTitle } from "@/components/TopTitle";
import { requireSession } from "@/lib/session";

/** The koba.games app bar: back and logo left, page name in the middle, account right. No bar or line behind it. */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 grid h-[calc(54px+env(safe-area-inset-top))] grid-cols-[96px_1fr_96px] items-center bg-koba-black/70 px-2.5 pt-[env(safe-area-inset-top)] backdrop-blur-md md:grid-cols-[224px_1fr_224px]">
        <div className="flex items-center gap-0.5">
          <BackButton />
          <Link href="/" className="flex items-center gap-2 px-1" aria-label="KOBA home">
            <Image src="/brand/k-icon.png" alt="" width={34} height={34} />
            <span className="hidden font-display text-lg font-bold tracking-wide md:inline">KOBAbot</span>
          </Link>
        </div>
        <TopTitle />
        <div className="flex items-center justify-end gap-1">
          <Link href="/me/coins" className="grid size-10 place-items-center text-koba-gold hover:text-white" aria-label="KOBA coins" title="KOBA coins">
            <Icon name="coin" size={22} />
          </Link>
          {session.avatar ? <Image src={session.avatar} alt="" width={28} height={28} className="hidden rounded-full sm:block" /> : null}
          <span className="hidden text-sm lg:inline">{session.username}</span>
          <form action="/api/auth/logout" method="post">
            <button className="grid size-10 place-items-center text-white hover:text-soft" aria-label="Log out">
              <Icon name="logout" size={22} />
            </button>
          </form>
        </div>
      </header>
      {children}
    </div>
  );
}
