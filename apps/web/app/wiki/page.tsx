import Image from "next/image";
import Link from "next/link";
import { RIVALS_ICON } from "@/components/brand";
import { Icon } from "@/components/Icon";
import { WikiSearch } from "@/components/wiki/WikiSearch";
import { WikiShell } from "@/components/wiki/WikiShell";
import { WIKI, searchIndex } from "@/lib/wiki";

export const metadata = { title: "Wiki · KOBA", description: "How every part of KOBA works: setup, shops, games, killfeed, marketplace, maps, Rivals and plans." };

export default function WikiHome() {
  return (
    <WikiShell>
      <h1 className="font-display text-3xl font-bold uppercase">KOBA wiki</h1>
      <p className="mb-4 mt-1 text-soft">How every part of KOBA works, in plain words.</p>
      <WikiSearch index={searchIndex()} />
      <div className="mt-6 space-y-6">
        {WIKI.map((s) => (
          <section key={s.id} id={s.id} className="scroll-mt-20">
            <h2 className="mb-2 flex items-center gap-2 font-display text-xl font-bold">
              {s.id === "rivals" ? <Image src={RIVALS_ICON} alt="" width={22} height={22} /> : <Icon name={s.icon} size={22} className="text-white" />} {s.title}
            </h2>
            <ul className="grid gap-2 sm:grid-cols-2">
              {s.articles.map((a) => (
                <li key={a.slug}>
                  <Link href={`/wiki/${a.slug}`} className="card flex h-full flex-col gap-1 hover:border-white/30">
                    <span className="flex items-center justify-between gap-2 font-semibold text-white">
                      {a.title}
                      {a.soon ? <span className="shrink-0 text-xs font-normal text-muted">Coming soon</span> : <Icon name="next" size={16} className="shrink-0 text-white" />}
                    </span>
                    <span className="text-sm text-soft">{a.summary}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </WikiShell>
  );
}
