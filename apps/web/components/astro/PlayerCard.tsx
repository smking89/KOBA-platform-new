// The player's card with their Astro looks on: frame, background, avatar ring, name colour and the Astro badge.
import { AstroBadge, StreakFlame } from "./icons";
import { type CardLook, Ring, grad } from "./Looks";

export function PlayerCard({ name, avatar, look, streak }: { name: string; avatar: string | null; look: CardLook; streak?: number }) {
  const l = look ?? undefined;
  const inner = (
    <div className="relative overflow-hidden rounded-[20px] border border-white/10 bg-gradient-to-b from-[#16285f] to-[#0a1230] px-4 py-6 text-center">
      {l?.background ? <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: grad(l.background, "160deg") }} /> : null}
      <div className="relative flex flex-col items-center gap-2">
        <Ring colors={l?.ring} size={88}>
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatar} alt="" width={88} height={88} className="size-[88px] rounded-full bg-[#0b1638] object-cover" />
          ) : (
            <span className="grid size-[88px] place-items-center rounded-full bg-[#0b1638] font-big text-4xl text-white uppercase">{name.slice(0, 1)}</span>
          )}
        </Ring>
        <div className="flex max-w-full items-center gap-2">
          <span className="truncate font-big text-3xl uppercase" style={{ color: l?.name ?? "#fff", textShadow: "0 2px 2px rgba(10,16,60,0.9)" }}>
            {name}
          </span>
          {streak ? (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-[#050d22]/60 px-2 py-0.5 font-display font-bold text-koba-gold" aria-label={`${streak}-day streak`}>
              <StreakFlame size={16} />
              {streak}
            </span>
          ) : null}
        </div>
        {l?.astro ? <AstroBadge /> : null}
      </div>
    </div>
  );
  return l?.frame ? (
    <div className="rounded-[23px] p-[3px]" style={{ background: grad(l.frame) }}>
      {inner}
    </div>
  ) : (
    inner
  );
}
