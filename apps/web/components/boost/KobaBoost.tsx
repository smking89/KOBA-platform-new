"use client";

/**
 * KOBA Boost — Give it a lift. One shared rocket button for every boostable card (servers, kits, clans, creators).
 *
 * 1. The rocket opens a confirmation sheet: what is boosted, your coins, +% exposure, 10 minutes, the price, your stack.
 * 2. The server checks everything (sign-in, coins, eligibility, stack limit). Nothing here is trusted.
 * 3. Only after the server confirms: the rocket launches, loops around and past the card with a trail, and bursts.
 *    Reduced motion gets a short glow instead.
 * 4. The card then shows BOOSTED, the total exposure, your stack and a countdown.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/Icon";
import { FlyingRocket, RocketIcon } from "./RocketIcon";

export interface BoostStatus {
  key: string;
  percent: number;
  endsAt: number | null;
  mine: number;
  maxStack: number;
  perBoost: number;
  cost: number;
  minutes: number;
  balance: number | null;
  verified: boolean;
  canBoost: boolean;
}

const KIND_WORD: Record<string, string> = { server: "server", listing: "kit", clan: "clan", player: "page", creator: "creator", stream: "stream" };
const n = (v: number) => v.toLocaleString("en-US");
const pct = (v: number) => `+${Math.round(v * 10) / 10}%`;

function mmss(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** The rocket button plus the active indicator. Put it inside a card; it marks the closest card as boosted. */
export function KobaBoost({ boostKey, title, initial, className = "" }: { boostKey: string; title: string; initial?: BoostStatus; className?: string }) {
  const [status, setStatus] = useState<BoostStatus | null>(initial ?? null);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const button = useRef<HTMLButtonElement>(null);
  const [launch, setLaunch] = useState<DOMRect | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/boost?key=${encodeURIComponent(boostKey)}`, { cache: "no-store" }).catch(() => null);
    if (r?.ok) setStatus((await r.json()) as BoostStatus);
  }, [boostKey]);
  useEffect(() => {
    if (!initial) void load();
  }, [initial, load]);

  const active = !!status?.endsAt && status.endsAt > now;
  // Countdown, and a refresh when the last boost runs out.
  useEffect(() => {
    if (!status?.endsAt) return;
    const t = setInterval(() => {
      const t2 = Date.now();
      setNow(t2);
      if (status.endsAt && t2 >= status.endsAt) void load();
    }, 1000);
    return () => clearInterval(t);
  }, [status?.endsAt, load]);

  // The card shows its boosted state (a glow ring, styled in globals.css).
  useEffect(() => {
    const card = button.current?.closest<HTMLElement>("[data-boost-card]");
    if (card) card.dataset.boosted = active && !launch ? "true" : "false";
  }, [active, launch]);

  const word = KIND_WORD[boostKey.split(":")[0] ?? ""] ?? "this";

  return (
    <>
      <div className={`flex flex-col items-end gap-1.5 ${className}`}>
        <button
          ref={button}
          type="button"
          className="kb-boost-btn"
          aria-label={active ? `Boost this ${word} again` : `Boost this ${word}`}
          aria-pressed={active}
          aria-haspopup="dialog"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setOpen(true);
            void load();
          }}
        >
          <RocketIcon size={22} active={active} />
          {status && status.mine > 0 ? <span className="kb-boost-count">{status.mine}</span> : null}
        </button>
        {active && !launch ? (
          <span className="kb-boost-chip" role="status" aria-label={`Boosted, ${pct(status!.percent)} exposure, ${mmss(status!.endsAt! - now)} left`}>
            <span className="font-display font-bold tracking-[0.08em]">BOOSTED {pct(status!.percent)}</span>
            <span className="tabular-nums text-soft">{mmss(status!.endsAt! - now)}</span>
          </span>
        ) : null}
      </div>
      {open ? (
        <BoostSheet
          title={title}
          word={word}
          boostKey={boostKey}
          status={status}
          onClose={() => setOpen(false)}
          onBoosted={(s) => {
            setStatus(s);
            setOpen(false);
            setNow(Date.now());
            const card = button.current?.closest<HTMLElement>("[data-boost-card]") ?? button.current?.parentElement;
            const from = button.current?.getBoundingClientRect();
            if (card && from) {
              setLaunch(from);
              runLaunch(from, card.getBoundingClientRect(), () => setLaunch(null));
            }
          }}
        />
      ) : null}
    </>
  );
}

function BoostSheet({ title, word, boostKey, status, onClose, onBoosted }: { title: string; word: string; boostKey: string; status: BoostStatus | null; onClose: () => void; onBoosted: (s: BoostStatus) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    confirm.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const signedIn = status?.balance !== null && status?.balance !== undefined;
  const short = signedIn && status!.balance! < status!.cost;
  const full = !!status && status.mine >= status.maxStack;

  async function boost() {
    setBusy(true);
    setError(null);
    const r = await fetch("/api/boost", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: boostKey }) }).catch(() => null);
    const body = (await r?.json().catch(() => null)) as { status?: BoostStatus; message?: string; error?: string } | null;
    setBusy(false);
    // The launch only plays once the server has taken the coins and started the boost.
    if (r?.ok && body?.status) return onBoosted(body.status);
    setError(body?.message ?? (r?.status === 401 ? "Sign in to boost." : r?.status === 429 ? "Slow down a moment and try again." : "That didn't work. Try again."));
  }

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 md:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="kb-boost-title"
        className="w-full max-w-md rounded-t-[24px] border border-[rgb(120_150_255/0.22)] bg-linear-to-b from-[#1d3a9e] to-[#0f1b4d] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgb(0_0_0/0.5)] md:rounded-[24px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <RocketIcon size={30} active />
          <div className="min-w-0 flex-1">
            <p className="font-display text-xs font-bold tracking-[0.14em] text-koba-gold uppercase">KOBA Boost · Give it a lift</p>
            <h2 id="kb-boost-title" className="truncate font-display text-lg font-bold">
              Boost this {word}
            </h2>
            <p className="truncate text-sm text-muted">{title}</p>
          </div>
          <button type="button" className="-m-2 p-2 text-muted hover:text-white" aria-label="Close" onClick={onClose}>
            <Icon name="close" size={22} />
          </button>
        </div>

        {status ? (
          <>
            <p className="kb-big kb-big--red mt-4 text-4xl" data-text={`${pct(status.perBoost)} EXPOSURE`}>
              {pct(status.perBoost)} EXPOSURE
            </p>
            <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
              <Row label="Lasts" value={`${status.minutes} minutes`} />
              <Row label="Costs" value={`${n(status.cost)} KOBA coins`} />
              <Row label="Your coins" value={signedIn ? n(status.balance!) : "Sign in"} />
              <Row label="Your boosts on this" value={`${status.mine} of ${status.maxStack}`} />
            </dl>
            <p className="mt-3 text-xs text-muted">
              Boosts stack, each on its own 10-minute timer. More exposure means more chances to be shown; it never moves the {word} up a list, and it is always labelled Boosted.
              {status.verified ? "" : " Verified accounts get +5% per boost and can stack 10."}
            </p>
          </>
        ) : (
          <p className="mt-4 text-sm text-muted">Loading…</p>
        )}

        {error ? (
          <p className="mt-3 text-sm font-bold text-koba-gold" role="alert">
            {error}
          </p>
        ) : null}
        {short ? (
          <p className="mt-3 text-sm font-bold text-koba-gold" role="status">
            You need {n(status!.cost)} KOBA coins for a boost.{" "}
            <a href="/me/coins" className="text-white underline">
              Get coins
            </a>
          </p>
        ) : null}

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          {signedIn || !status ? (
            <button ref={confirm} type="button" className="btn-go" disabled={busy || !status || short || full || !status.canBoost} onClick={() => void boost()}>
              <RocketIcon size={18} /> {busy ? "Boosting…" : full ? "Stack full" : status && !status.canBoost ? "Can't boost" : `Boost for ${n(status?.cost ?? 0)}`}
            </button>
          ) : (
            <a ref={confirm as never} href={`/api/auth/login?next=${encodeURIComponent(location.pathname)}`} className="btn-go">
              Sign in to boost
            </a>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-[#0d1433]/70 px-3 py-2">
      <dt className="text-[11px] tracking-[0.08em] text-muted uppercase">{label}</dt>
      <dd className="font-display font-bold">{value}</dd>
    </div>
  );
}

// ---------------------------------------------------------------- the launch

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
}

const TRAIL = ["#ffffff", "#fff3a6", "#ffc531", "#ff8a00", "#f80801"];
const BURST = ["#ffffff", "#ffc531", "#f80801", "#ff8a00", "#7fa8ff"];

/**
 * Flies the rocket from the button, around and past the card, up, and into a burst. Drawn on one overlay above the
 * page (so the card can't clip it), pointer-events off, removed when done.
 */
function runLaunch(from: DOMRect, card: DOMRect, done: () => void) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const host = document.createElement("div");
  host.className = "kb-launch";
  host.setAttribute("aria-hidden", "true");
  document.body.appendChild(host);
  const finish = () => {
    host.remove();
    done();
  };

  if (reduced) {
    const glow = document.createElement("div");
    glow.className = "kb-launch-glow";
    Object.assign(glow.style, { left: `${card.left}px`, top: `${card.top}px`, width: `${card.width}px`, height: `${card.height}px` });
    host.appendChild(glow);
    setTimeout(finish, 700);
    return;
  }

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const canvas = document.createElement("canvas");
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  host.appendChild(canvas);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(dpr, dpr);

  const rocket = document.createElement("div");
  rocket.className = "kb-launch-rocket";
  host.appendChild(rocket);
  // Render the same SVG the React component draws.
  rocket.innerHTML = ROCKET_SVG;

  // Loop around the part of the card on screen, a little past its edges but never off the screen.
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const vis = { left: Math.max(card.left, 0), top: Math.max(card.top, 0), right: Math.min(card.right, vw), bottom: Math.min(card.bottom, vh) };
  const cx = (vis.left + vis.right) / 2;
  const cy = (vis.top + vis.bottom) / 2;
  const sx = from.left + from.width / 2;
  const sy = from.top + from.height / 2;
  const rx = Math.min((vis.right - vis.left) / 2 + 28, vw / 2 - 20);
  const ry = Math.min((vis.bottom - vis.top) / 2 + 28, vh / 2 - 30);
  const a0 = Math.atan2((sy - cy) / ry, (sx - cx) / rx);
  const top = { x: cx, y: Math.max(40, card.top - 90) };

  const FLY = 2400;
  const path: { x: number; y: number }[] = [];
  const particles: Particle[] = [];
  let last = { x: sx, y: sy };
  let start = 0;
  let burstAt = 0;

  const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
  const at = (t: number) => {
    if (t < 0.12) {
      // Lift off the button.
      const k = ease(t / 0.12);
      return { x: sx + (cx + rx * Math.cos(a0) - sx) * k, y: sy + (cy + ry * Math.sin(a0) - sy) * k - 30 * Math.sin(k * Math.PI) };
    }
    if (t < 0.78) {
      // One and a bit loops around the card, slightly breathing in and out.
      const k = (t - 0.12) / 0.66;
      const a = a0 - ease(k) * Math.PI * 2.25;
      const swell = 1 + 0.08 * Math.sin(k * Math.PI * 3);
      return { x: cx + rx * swell * Math.cos(a), y: cy + ry * swell * Math.sin(a) };
    }
    // Final climb above the card.
    const a1 = a0 - Math.PI * 2.25;
    const p0 = { x: cx + rx * Math.cos(a1), y: cy + ry * Math.sin(a1) };
    const k = ease((t - 0.78) / 0.22);
    return { x: p0.x + (top.x - p0.x) * k, y: p0.y + (top.y - p0.y) * k };
  };

  const burst = (x: number, y: number) => {
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 2 + Math.random() * 6.5;
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.2, life: 0, max: 50 + Math.random() * 40, size: 1.5 + Math.random() * 3, color: BURST[i % BURST.length]! });
    }
  };

  const frame = (ts: number) => {
    if (!start) start = ts;
    const t = Math.min(1, (ts - start) / FLY);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    if (!burstAt) {
      const p = at(t);
      const ang = Math.atan2(p.y - last.y, p.x - last.x);
      rocket.style.transform = `translate(${p.x - 17}px, ${p.y - 17}px) rotate(${ang + Math.PI / 2}rad)`;
      // Exhaust from the tail: a glowing streak plus sparks.
      const tx = p.x - Math.cos(ang) * 14;
      const ty = p.y - Math.sin(ang) * 14;
      path.push({ x: tx, y: ty });
      if (path.length > 22) path.shift();
      for (let i = 1; i < path.length; i++) {
        const k = i / path.length;
        ctx.beginPath();
        ctx.moveTo(path[i - 1]!.x, path[i - 1]!.y);
        ctx.lineTo(path[i]!.x, path[i]!.y);
        ctx.strokeStyle = `rgba(${255}, ${Math.round(80 + 140 * k)}, ${Math.round(30 * k)}, ${k * 0.85})`;
        ctx.lineWidth = 1 + k * 7;
        ctx.lineCap = "round";
        ctx.stroke();
      }
      for (let i = 0; i < 2; i++)
        particles.push({ x: tx, y: ty, vx: -Math.cos(ang) * (1 + Math.random()) + (Math.random() - 0.5), vy: -Math.sin(ang) * (1 + Math.random()) + (Math.random() - 0.5), life: 0, max: 18 + Math.random() * 12, size: 1.5 + Math.random() * 2, color: TRAIL[Math.floor(Math.random() * TRAIL.length)]! });
      last = p;
      if (t >= 1) {
        burstAt = ts;
        rocket.remove();
        burst(p.x, p.y);
      }
    }

    // Shockwave ring after the burst.
    if (burstAt) {
      const k = Math.min(1, (ts - burstAt) / 600);
      ctx.beginPath();
      ctx.arc(last.x, last.y, 12 + k * 90, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 197, 49, ${0.8 * (1 - k)})`;
      ctx.lineWidth = 3 * (1 - k) + 0.5;
      ctx.stroke();
    }

    ctx.globalCompositeOperation = "lighter";
    for (let i = particles.length - 1; i >= 0; i--) {
      const q = particles[i]!;
      q.life++;
      q.x += q.vx;
      q.y += q.vy;
      q.vx *= 0.96;
      q.vy = q.vy * 0.96 + (burstAt ? 0.06 : 0);
      const fade = 1 - q.life / q.max;
      if (fade <= 0) {
        particles.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = fade;
      ctx.fillStyle = q.color;
      ctx.beginPath();
      ctx.arc(q.x, q.y, q.size * (0.4 + fade * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    if (burstAt && particles.length === 0) return finish();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

const ROCKET_SVG = `<svg width="34" height="34" viewBox="0 0 24 24"><defs><linearGradient id="kb-rb" x1="0" x2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#d7dbe6"/></linearGradient></defs><path d="M7.4 11.8 4.3 15v3.1l3.1-1.7M16.6 11.8l3.1 3.2v3.1l-3.1-1.7Z" fill="#f80801"/><path d="M12 2.2c3.1 2.2 4.6 5.6 4.6 9.3v4.1H7.4v-4.1c0-3.7 1.5-7.1 4.6-9.3Z" fill="url(#kb-rb)" stroke="#050d22" stroke-width=".8"/><path d="M12 2.2c1.5 1.1 2.6 2.4 3.4 3.9H8.6c.8-1.5 1.9-2.8 3.4-3.9Z" fill="#f80801"/><circle cx="12" cy="9.6" r="1.8" fill="#13235f" stroke="#050d22" stroke-width=".7"/><circle cx="11.4" cy="9" r=".5" fill="#7fa8ff"/><rect x="9.6" y="15.6" width="4.8" height="1.4" rx=".5" fill="#25336b"/></svg>`;

/** Kept for places that want the flying rocket as a React element (same art as ROCKET_SVG). */
export { FlyingRocket };
