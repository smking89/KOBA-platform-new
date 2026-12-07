import Image from "next/image";
import { Icon } from "@/components/Icon";
import Link from "next/link";
import { requireSession } from "@/lib/session";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-koba-black/95 px-4 backdrop-blur">
        <Link href="/dashboard" className="flex items-center gap-2">
          <Image src="/flame.png" alt="" width={28} height={28} />
          <span className="font-display uppercase">KOBAbot</span>
        </Link>
        <div className="flex items-center gap-3">
          {session.avatar ? (
            <Image src={session.avatar} alt="" width={28} height={28} className="rounded-full" />
          ) : null}
          <span className="hidden text-sm sm:inline">{session.username}</span>
          <form action="/api/auth/logout" method="post">
            <button className="flex min-h-11 items-center gap-1.5 text-sm text-muted hover:text-white">
              <Icon name="logout" size={20} />
              <span className="hidden sm:inline">Log out</span>
            </button>
          </form>
        </div>
      </header>
      {children}
    </div>
  );
}
