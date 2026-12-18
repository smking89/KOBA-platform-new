"use client";
// KOBA Astro on the site: the card with your looks, the daily check-in, the wheel and the looks to wear.
// Every button calls the same central store as the KOBA app and Rivals, so all three stay in step.
import { useEffect, useRef, useState, useTransition } from "react";
import { LookSwatch, type CardLook, type Look, type LookKind, type LookSet } from "@/components/astro/Looks";
import { PlayerCard } from "@/components/astro/PlayerCard";
import { PrizeIcon, StreakFlame, type PrizeIconName } from "@/components/astro/icons";
import { Wheel, landingTurn } from "@/components/astro/Wheel";
import { type AstroResult, type AstroView, boostAction, checkInAction, equipAction, equipCreatorAction, spinAction } from "./actions";

const SPIN_MS = 4200;
const KINDS: { kind: LookKind; label: string }[] = [
  { kind: "decoration", label: "Avatar decorations" },
  { kind: "effect", label: "Card effects" },
  { kind: "frame", label: "Card frames" },
  { kind: "ring", label: "Avatar rings" },
  { kind: "name", label: "Name colours" },
  { kind: "background", label: "Card backgrounds" },
];
const n = (v: number) => v.toLocaleString("en-US");
/** Why a look isn't yours yet. */
const lockedNote = (l: Look) => (l.pass ? "Astro pass" : l.streak ? `${l.streak}-day streak` : l.jackpot ? "Jackpot" : "Locked");
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";

type Won = NonNullable<Extract<AstroResult, { ok: true }>["spin"]>["won"];

export function AstroBoard({ initial, name, avatar, creatorLooks = [] }: { initial: AstroView; name: string; avatar: string | null; creatorLooks?: { id: string; kind: string; name: string }[] }) {
  const [astro, setAstro] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [won, setWon] = useState<Won | null>(null);
  const [turn, setTurn] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  async function run(key: string, go: () => Promise<AstroResult>, after?: (r: Extract<AstroResult, { ok: true }>) => void) {
    setBusy(key);
    setErr(null);
    try {
      const r = await go();
      if (!r.ok) return setErr(r.error);
      startTransition(() => setAstro(r.astro));
      after?.(r);
    } catch {
      setErr("Something went wrong. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const doCheckIn = () =>
    run("checkin", () => checkInAction(tz()), (r) => {
      const c = r.checkin;
      if (!c?.counted || !c.reward) return setToast("Already checked in today. Come back tomorrow.");
      const spins = Number(c.reward.spin) + Number(c.reward.passSpin);
      setToast(`Day ${r.astro.streak.current}: +${n(c.reward.points + c.reward.bonus)} points${c.reward.doubled ? " (Astro pass x2)" : ""}${spins ? ` and ${spins === 1 ? "a free spin" : `${spins} free spins`}!` : ""}`);
    });

  async function doSpin() {
    if (spinning) return;
    setSpinning(true);
    setErr(null);
    try {
      const r = await spinAction(tz());
      if (!r.ok || !r.spin) {
        setSpinning(false);
        return setErr(r.ok ? "Something went wrong." : r.error);
      }
      const spin = r.spin;
      setTurn((t) => landingTurn(t, spin.index, r.astro.wheel.length));
      timer.current = setTimeout(() => {
        setAstro(r.astro);
        setSpinning(false);
        setWon(spin.won);
      }, SPIN_MS + 150);
    } catch {
      setSpinning(false);
      setErr("Something went wrong. Try again.");
    }
  }

  const streak = astro.streak;
  const boostLeft = astro.boostUntil ? Math.max(0, Math.ceil((astro.boostUntil - Date.now()) / 60_000)) : 0;
  const odds = astro.wheel.reduce<{ label: string; chance: number; icon: PrizeIconName }[]>((list, p) => {
    const same = list.find((x) => x.label === p.label);
    if (same) same.chance += p.chance;
    else list.push({ ...p, icon: p.icon as PrizeIconName });
    return list;
  }, []);
  const prizeArt: PrizeIconName = !won || won.type === "points" ? ((won?.amount ?? 0) >= 250 ? "gem" : (won?.amount ?? 0) >= 100 ? "star" : "coin") : (won.type as PrizeIconName);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-4">
          <PlayerCard name={name} avatar={avatar} look={astro.card} streak={streak.current} />

          <section className="card space-y-3">
            <div className="flex items-center gap-3">
              <StreakFlame size={34} />
              <div className="min-w-0 flex-1">
                <p className="font-big text-2xl uppercase">{streak.current ? `${streak.current}-day streak` : "Start a streak"}</p>
                <p className="text-sm text-muted">
                  {streak.nextMilestone ? `Next milestone: day ${streak.nextMilestone}` : `Longest: ${streak.longest} days`}
                  {streak.usingGraceToday ? " · your grace day covers yesterday" : ""}
                  {streak.shieldsNeededToday ? ` · uses ${streak.shieldsNeededToday} shield${streak.shieldsNeededToday === 1 ? "" : "s"}` : ""}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 font-display text-lg font-bold text-koba-gold" title="KOBA Points">
                <PrizeIcon name="coin" size={20} />
                {n(astro.points)}
              </span>
            </div>
            <button className="btn-go w-full" disabled={streak.checkedInToday || busy !== null} aria-busy={busy === "checkin"} onClick={doCheckIn}>
              {streak.checkedInToday ? "Checked in today" : busy === "checkin" ? "Checking in…" : "Check in"}
            </button>
            <p className="text-xs text-muted">
              Every 7th day in a row and day 30 give a free spin.
              {astro.pass.active ? (astro.pass.weeklySpinClaimed ? " Your Astro pass spin for this week is in." : " Astro pass: your first check-in this week adds an extra spin.") : ""}
            </p>
          </section>

          <section className="card">
            <div className="flex justify-between text-center">
              <Stock icon="boost" label="Boosts" value={astro.boosts} />
              <Stock icon="shield" label="Shields" value={astro.shields} />
              <Stock icon="look" label="Looks" value={astro.owned.length} />
            </div>
            {boostLeft ? <p className="mt-2 text-center text-sm text-muted">Boosted: your card shows first for {boostLeft} more min.</p> : null}
            {astro.boosts ? (
              <button className="btn-primary mt-3 w-full" disabled={busy !== null} onClick={() => run("boost", () => boostAction(tz()))}>
                {busy === "boost" ? "Boosting…" : "Use a boost (1 hour)"}
              </button>
            ) : null}
          </section>
        </div>

        <section className="card flex flex-col items-center gap-4 overflow-hidden py-6">
          <p className="font-big text-2xl uppercase">{astro.spins ? `${astro.spins} free spin${astro.spins === 1 ? "" : "s"}` : "No spins right now"}</p>
          <div className="w-full px-6 pt-3">
            <Wheel pockets={astro.wheel as { label: string; chance: number; icon: PrizeIconName }[]} turn={turn} spinMs={SPIN_MS} />
          </div>
          <button className="btn-gold w-full max-w-xs" disabled={!astro.spins || spinning} aria-busy={spinning} onClick={doSpin}>
            {spinning ? "Spinning…" : "Spin"}
          </button>
          <div className="w-full space-y-1.5 border-t border-white/10 pt-3">
            <p className="stat-label">What you can win</p>
            {odds.map((p) => (
              <p key={p.label} className="flex items-center gap-2.5">
                <PrizeIcon name={p.icon} size={22} />
                <span className="flex-1 font-display font-bold">{p.label}</span>
                <span className="font-display font-bold text-koba-gold">{p.chance}%</span>
              </p>
            ))}
            <p className="text-xs text-muted">Spins are free. They come from checking in, and you can&apos;t buy them.</p>
          </div>
        </section>
      </div>

      {err ? (
        <p role="alert" className="card text-sm font-bold text-koba-gold">
          {err}
        </p>
      ) : null}

      {(() => {
        const looks = astro.looks as Look[];
        const sets = ((astro as { sets?: LookSet[] }).sets ?? []).filter((set) => looks.some((l) => l.set === set.id));
        const wear = (l: Look) => {
          const on = astro.equipped[l.kind] === l.id;
          return run(`eq-${l.id}`, () => equipAction(l.kind, on ? null : l.id, tz()));
        };
        const button = (l: Look) => {
          const owned = astro.owned.includes(l.id);
          const on = astro.equipped[l.kind] === l.id;
          return (
            <button
              key={l.id}
              disabled={!owned || busy !== null}
              onClick={() => wear(l)}
              aria-pressed={on}
              aria-label={owned ? `${on ? "Take off" : "Wear"} ${l.name}` : `${l.name}, ${lockedNote(l)}`}
              className={`flex w-[78px] flex-col items-center gap-1 text-center ${owned ? "" : "opacity-45"}`}
            >
              <span className={`rounded-[18px] border-2 p-0.5 ${on ? "border-white" : "border-transparent"}`}>
                <LookSwatch look={l} size={60} />
              </span>
              <span className={`text-[11.5px] leading-tight ${on ? "font-display font-bold text-white" : "text-muted"}`}>{owned ? l.name : lockedNote(l)}</span>
            </button>
          );
        };
        return (
          <>
            {creatorLooks.length ? (
              <section className="card space-y-3">
                <h2 className="stat-label">Creator looks</h2>
                <div className="flex flex-wrap gap-3">
                  {creatorLooks.map((c) => {
                    const on = (astro.creator?.worn as Record<string, string | undefined> | undefined)?.[c.kind] === c.id;
                    return (
                      <button
                        key={c.id}
                        disabled={busy !== null}
                        onClick={() => run(`ec-${c.id}`, () => equipCreatorAction(c.kind, on ? null : c.id, tz()))}
                        aria-pressed={on}
                        aria-label={`${on ? "Take off" : "Wear"} ${c.name}`}
                        className="flex w-[78px] flex-col items-center gap-1 text-center"
                      >
                        <span className={`grid size-[64px] place-items-center overflow-hidden rounded-[18px] border-2 bg-[#0b1638] ${on ? "border-white" : "border-transparent"}`}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/api/cosmetics/${c.id}/image`} alt="" className={c.kind === "decoration" ? "size-[56px] object-contain" : "size-full object-cover"} />
                        </span>
                        <span className={`text-[11.5px] leading-tight ${on ? "font-display font-bold text-white" : "text-muted"}`}>{c.name}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}
            {sets.length ? (
              <section className="card space-y-4">
                <div>
                  <h2 className="stat-label">Bundles</h2>
                  <p className="text-xs text-muted">Animated sets: an avatar decoration, a card effect and a card background that go together. Win the pieces on the wheel.</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {sets.map((set) => {
                    const pieces = looks.filter((l) => l.set === set.id);
                    const by = (k: LookKind) => pieces.find((l) => l.kind === k);
                    const preview: CardLook = {
                      decoration: by("decoration")?.colors,
                      effect: by("effect")?.colors,
                      background: by("background")?.colors,
                      fx: { decoration: by("decoration")?.fx, effect: by("effect")?.fx, background: by("background")?.fx },
                    };
                    return (
                      <div key={set.id} className="space-y-2 rounded-[18px] border border-white/10 bg-[#0b1638]/60 p-3">
                        <PlayerCard name={name} avatar={avatar} look={preview} />
                        <p className="font-display font-bold text-white">{set.name}</p>
                        <p className="text-xs text-muted">{set.blurb}</p>
                        <div className="flex flex-wrap gap-2">{pieces.map(button)}</div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}
            {KINDS.map(({ kind, label }) => {
              const list = looks.filter((l) => l.kind === kind && !l.set);
              if (!list.length) return null;
              return (
                <section key={kind} className="card space-y-3">
                  <h2 className="stat-label">{label}</h2>
                  <div className="flex flex-wrap gap-3">{list.map(button)}</div>
                </section>
              );
            })}
          </>
        );
      })()}

      {astro.history.length ? (
        <section className="card space-y-1">
          <h2 className="stat-label">Recent</h2>
          {astro.history.slice(0, 6).map((h) => (
            <p key={`${h.at}-${h.label}`} className="text-sm text-soft">
              {h.label}
            </p>
          ))}
        </section>
      ) : null}
      <p className="text-center text-xs text-muted">KOBA Astro is on your KOBA account: the same streak, spins and looks in the KOBA app and in Rivals.</p>

      {toast ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-[#050d22]/70 p-6" onClick={() => setToast(null)}>
          <div className="card flex w-full max-w-sm flex-col items-center gap-3 text-center" onClick={(e) => e.stopPropagation()}>
            <StreakFlame size={56} />
            <p className="font-big text-2xl uppercase">{toast}</p>
            <button className="btn-gold w-full" onClick={() => setToast(null)} autoFocus>
              Nice
            </button>
          </div>
        </div>
      ) : null}

      {won ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-[#050d22]/92 p-6">
          <div className="flex w-full max-w-sm flex-col items-center gap-3 text-center">
            {won.look ? <LookSwatch look={won.look} size={140} /> : <PrizeIcon name={prizeArt} size={150} />}
            <p className="font-big text-5xl text-koba-gold uppercase">You won!</p>
            <p className="font-display text-2xl font-bold">{won.label}</p>
            <p className="text-soft">
              {won.type === "boost"
                ? "Use it here: your card shows first to other players for an hour."
                : won.type === "shield"
                  ? "It saves your streak if you miss a day (after your grace day)."
                  : won.type === "look"
                    ? "Wear it now. Everyone sees it on your card, in every KOBA app."
                    : "Points add up as you check in."}
            </p>
            {won.look ? (
              <button
                className="btn-gold mt-2 w-full"
                autoFocus
                onClick={() => {
                  const l = won.look!;
                  setWon(null);
                  void run(`eq-${l.id}`, () => equipAction(l.kind, l.id, tz()));
                }}
              >
                Wear it
              </button>
            ) : null}
            <button className={won.look ? "btn-ghost w-full" : "btn-gold mt-2 w-full"} autoFocus={!won.look} onClick={() => setWon(null)}>
              {won.look ? "Later" : "Nice"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Stock({ icon, label, value }: { icon: PrizeIconName; label: string; value: number }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-0.5">
      <PrizeIcon name={icon} size={28} />
      <span className="font-display text-lg font-bold">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}
