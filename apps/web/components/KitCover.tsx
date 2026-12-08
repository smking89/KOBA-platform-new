import { kitImageSrc } from "@/lib/kit-image-src";

/** The kit picture: the owner's upload, or one KOBA makes from the kit's items. */
export function KitCover({ id, coverSha, items, title, className = "" }: { id: string; coverSha?: string | null; items: unknown; title: string; className?: string }) {
  return (
    <img
      src={kitImageSrc({ id, title, coverSha, items })}
      alt={`${title} kit`}
      width={1200}
      height={630}
      loading="lazy"
      decoding="async"
      className={`aspect-[1200/630] w-full rounded-xl bg-[#101a45] object-cover ${className}`}
    />
  );
}
