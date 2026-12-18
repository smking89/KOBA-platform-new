// The player's card with their Astro looks on: frame, background, card effect, avatar ring, avatar decoration,
// name style and the Astro badge.
import { Decoration, Effect, FxBackground, NameText, frameStyle } from "./AstroFx";
import { AstroBadge, StreakFlame } from "./icons";
import { type CardLook, Ring } from "./Looks";

export function PlayerCard({ name, avatar, look, streak }: { name: string; avatar: string | null; look: CardLook; streak?: number }) {
  const l = look ?? undefined;
  const fx = l?.fx ?? {};
  const inner = (
    <div className="relative overflow-hidden rounded-[20px] border border-white/10 bg-gradient-to-b from-[#16285f] to-[#0a1230] px-4 py-6 text-center">
      {l?.backgroundImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={l.backgroundImage} alt="" aria-hidden className="pointer-events-none absolute inset-0 size-full object-cover" />
      ) : (
        <FxBackground colors={l?.background} fx={fx.background} />
      )}
      <Effect fx={l?.effect ? fx.effect : undefined} />
      <div className="relative z-[3] flex flex-col items-center gap-2">
        <span className="relative my-5 inline-grid place-items-center">
          <Ring colors={l?.ring} fx={fx.ring} size={88}>
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatar} alt="" width={88} height={88} className="size-[88px] rounded-full bg-[#0b1638] object-cover" />
            ) : (
              <span className="grid size-[88px] place-items-center rounded-full bg-[#0b1638] font-big text-4xl text-white uppercase">{name.slice(0, 1)}</span>
            )}
          </Ring>
          {l?.decorationImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={l.decorationImage} alt="" aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 z-[2] size-[132px] max-w-none -translate-x-1/2 -translate-y-1/2" />
          ) : (
            <Decoration fx={l?.decoration ? fx.decoration : undefined} size={88} />
          )}
        </span>
        <div className="flex max-w-full items-center gap-2">
          <NameText className="truncate font-big text-3xl uppercase" color={l?.name ?? "#fff"} colors={l?.nameColors} fx={fx.name} style={{ textShadow: "0 2px 2px rgba(10,16,60,0.9)" }}>
            {name}
          </NameText>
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
  if (!l?.frame) return inner;
  const f = frameStyle(l.frame, fx.frame);
  return (
    <div className={`rounded-[23px] p-[3px] ${f.className}`} style={f.style}>
      {inner}
    </div>
  );
}
