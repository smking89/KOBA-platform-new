import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RIVALS_ICON, RIVALS_WORDMARK } from "@/components/brand";
import { Icon } from "@/components/Icon";
import { MapsGuide } from "@/components/wiki/MapsGuide";
import { WikiBody } from "@/components/wiki/WikiBody";
import { WikiShell } from "@/components/wiki/WikiShell";
import { allArticles, findArticle } from "@/lib/wiki";

export function generateStaticParams() {
  return allArticles().map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const a = findArticle((await params).slug);
  return a ? { title: `${a.title} · KOBA wiki`, description: a.summary } : {};
}

export default async function WikiArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const a = findArticle((await params).slug);
  if (!a) notFound();
  const siblings = a.section.articles;
  const i = siblings.findIndex((x) => x.slug === a.slug);
  const next = siblings[i + 1];
  return (
    <WikiShell section={a.section.id}>
      <nav aria-label="Breadcrumb" className="mb-2 flex items-center gap-1 text-sm text-soft">
        <Link href="/wiki" className="underline">Wiki</Link>
        <Icon name="next" size={14} className="text-white" />
        <Link href={`/wiki#${a.section.id}`} className="underline">{a.section.title}</Link>
      </nav>
      {a.section.id === "rivals" ? (
        <h1 className="flex items-center gap-3">
          <Image src={RIVALS_ICON} alt="" width={44} height={44} />
          <Image src={RIVALS_WORDMARK} alt={a.title} width={204} height={45} className="h-10 w-auto" />
        </h1>
      ) : (
        <h1 className="font-display text-3xl font-bold uppercase">{a.title}</h1>
      )}
      <p className="mb-4 mt-1 text-soft">{a.summary}</p>
      {a.soon && <p className="card mb-4 text-sm text-white">This feature is coming soon. This page will fill in when it ships.</p>}
      {a.slug === "maps" ? (
        <MapsGuide />
      ) : (
        <article className="card">
          <WikiBody body={a.body} />
        </article>
      )}
      {next && (
        <Link href={`/wiki/${next.slug}`} className="card mt-4 flex items-center justify-between gap-2 hover:border-white/30">
          <span>
            <span className="block text-xs font-bold uppercase tracking-wide text-koba-gold">Next</span>
            <span className="font-semibold text-white">{next.title}</span>
          </span>
          <Icon name="next" size={20} className="text-white" />
        </Link>
      )}
    </WikiShell>
  );
}
