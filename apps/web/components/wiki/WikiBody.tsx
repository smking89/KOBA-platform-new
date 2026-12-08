import Link from "next/link";
import type { ReactNode } from "react";
import { devUrl } from "@/lib/dev-url";

/** Inline: `code`, **bold** and [text](href). */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${key}-${i++}`;
    if (m[1] !== undefined) out.push(<code key={k} className="rounded bg-[#0d1433] px-1 text-koba-gold">{m[1]}</code>);
    else if (m[2] !== undefined) out.push(<strong key={k} className="text-white">{m[2]}</strong>);
    else {
      const raw = m[4]!;
      const href = raw.startsWith("{dev}") ? devUrl(raw.slice(5) || "/") : raw;
      out.push(
        href.startsWith("/") && !href.startsWith("/developer") ? (
          <Link key={k} href={href} className="underline">{m[3]}</Link>
        ) : (
          <a key={k} href={href} className="underline" {...(href.startsWith("http") ? { rel: "noopener", target: "_blank" } : {})}>{m[3]}</a>
        ),
      );
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** The wiki's small markdown: paragraphs, "## " headings and "- " lists. */
export function WikiBody({ body }: { body: string }) {
  const blocks = body.trim().split(/\n\s*\n/);
  return (
    <div className="space-y-3 text-sm leading-relaxed text-soft">
      {blocks.map((b, bi) => {
        const lines = b.split("\n");
        const nodes: ReactNode[] = [];
        let list: string[] = [];
        const flush = () => {
          if (list.length) {
            nodes.push(
              <ul key={`l${nodes.length}`} className="list-disc space-y-1 pl-5">
                {list.map((li, j) => <li key={j}>{inline(li, `${bi}-${nodes.length}-${j}`)}</li>)}
              </ul>,
            );
            list = [];
          }
        };
        let para: string[] = [];
        const flushPara = () => {
          if (para.length) {
            nodes.push(<p key={`p${nodes.length}`}>{inline(para.join(" "), `${bi}-p${nodes.length}`)}</p>);
            para = [];
          }
        };
        for (const line of lines) {
          if (line.startsWith("## ")) {
            flushPara(); flush();
            nodes.push(<h2 key={`h${nodes.length}`} className="pt-2 font-display text-lg font-bold text-white">{line.slice(3)}</h2>);
          } else if (line.startsWith("- ")) {
            flushPara();
            list.push(line.slice(2));
          } else {
            flush();
            para.push(line);
          }
        }
        flushPara(); flush();
        return <div key={bi} className="space-y-2">{nodes}</div>;
      })}
    </div>
  );
}
