"use client";
// One thing in the KOBA cosmetics shop, shown the way it looks when worn: a live, animated player card.
import { PlayerCard } from "@/components/astro/PlayerCard";
import { LookSwatch, type CardLook, type Look } from "@/components/astro/Looks";

/** A card wearing every piece of a bundle (or one look). */
export function ShopPreview({ looks, name, avatar }: { looks: Look[]; name: string; avatar: string | null }) {
  const by = (k: Look["kind"]) => looks.find((l) => l.kind === k);
  const nameLook = by("name");
  const look: CardLook = {
    frame: by("frame")?.colors,
    name: nameLook?.colors[0],
    nameColors: nameLook?.fx ? nameLook.colors : undefined,
    ring: by("ring")?.colors,
    background: by("background")?.colors,
    decoration: by("decoration")?.colors,
    effect: by("effect")?.colors,
    fx: Object.fromEntries(looks.filter((l) => l.fx).map((l) => [l.kind, l.fx])),
  };
  return <PlayerCard name={name} avatar={avatar} look={look} />;
}

export function ShopSwatch({ look }: { look: Look }) {
  return <LookSwatch look={look} size={76} />;
}

/** A creator cosmetic on a card: a decoration over the avatar or a background behind the card. */
export function CreatorPreview({ kind, image, name, avatar }: { kind: string; image: string; name: string; avatar: string | null }) {
  const look: CardLook = kind === "decoration" ? { decorationImage: image } : { backgroundImage: image };
  return <PlayerCard name={name} avatar={avatar} look={look} />;
}
