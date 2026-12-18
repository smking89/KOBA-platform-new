/**
 * Bottom tab bar icons in the KOBA Rivals style: each icon is a solid, shiny shape (gold, or red for the open tab)
 * with a dark edge, a shine across the top and its details cut in. It sits lifted above the bar, and the bar's top
 * line rises to trace around it. KOBA's own shapes, drawn on a 24-unit grid.
 */

export type TabIconName = "home" | "shops" | "money" | "sales" | "more" | "market" | "kit" | "map" | "tools" | "wiki" | "dm";

const SHAPES: Record<TabIconName, { body: string; lines?: string; dots?: [number, number, number][] }> = {
  home: {
    body: "M12 2.4 22.2 10.5c.5.4.3 1.2-.4 1.2H20V21a1 1 0 0 1-1 1h-4.5v-6.2h-5V22H5a1 1 0 0 1-1-1v-9.3H2.2c-.7 0-.9-.8-.4-1.2Z",
  },
  shops: {
    body: "M4 2.5h16l2.4 5.8c.6 1.6-.5 3.3-2.3 3.4V21a1 1 0 0 1-1 1H4.9a1 1 0 0 1-1-1v-9.3c-1.8-.1-2.9-1.8-2.3-3.4Z",
    lines: "M2 8.6h20M8 8.6 9 2.8M16 8.6 15 2.8M10 22v-5.5h4V22",
  },
  money: {
    body: "M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19Z",
    lines: "M12 6.2a5.8 5.8 0 1 1 0 11.6 5.8 5.8 0 0 1 0-11.6ZM12 9v6",
  },
  sales: {
    body: "M5.2 2h13.6c.7 0 1.2.5 1.2 1.2V22l-2.7-1.8-2.6 1.8-2.7-1.8-2.7 1.8-2.6-1.8L4 22V3.2C4 2.5 4.5 2 5.2 2Z",
    lines: "M8 7.2h8M8 11h8M8 14.8h4.6",
  },
  more: {
    body: "M7 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm10 0a4 4 0 1 1 0 8 4 4 0 0 1 0-8ZM7 13a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm10 0a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z",
  },
  market: {
    body: "M8 7.2V6.4a4 4 0 0 1 8 0v.8h3a1.2 1.2 0 0 1 1.2 1.1l1.1 12.4c.1.7-.5 1.3-1.2 1.3H3.9c-.7 0-1.3-.6-1.2-1.3L3.8 8.3A1.2 1.2 0 0 1 5 7.2Zm2.2 0h3.6v-.8a1.8 1.8 0 0 0-3.6 0Z",
    dots: [[8.6, 11, 1], [15.4, 11, 1]],
  },
  kit: {
    body: "M9.2 2.4h5.6c.5 0 .9.4.9.9v1.8A6 6 0 0 1 20 11v8.8a2.2 2.2 0 0 1-2.2 2.2H6.2A2.2 2.2 0 0 1 4 19.8V11a6 6 0 0 1 4.3-5.9V3.3c0-.5.4-.9.9-.9Zm1.2 1.8v.6h3.2v-.6Z",
    lines: "M8 14.2h8v4.6H8ZM10.5 14.2v-1.4h3v1.4",
  },
  map: {
    body: "M2 5.2c0-.5.3-.9.7-1L8.6 2l6.8 2.4L20.6 2.4c.7-.3 1.4.2 1.4 1v15.4c0 .5-.3.9-.7 1L15.4 22l-6.8-2.4-5.2 2c-.7.3-1.4-.2-1.4-1Z",
    lines: "M8.6 2.4v17M15.4 4.6V21.6",
  },
  tools: {
    body: "M9 3h6c.6 0 1 .4 1 1v2h4.2c1 0 1.8.8 1.8 1.8v11.4c0 1-.8 1.8-1.8 1.8H3.8c-1 0-1.8-.8-1.8-1.8V7.8C2 6.8 2.8 6 3.8 6H8V4c0-.6.4-1 1-1Zm1 1.8V6h4V4.8Z",
    lines: "M2.4 12.6h19.2M10 12.6v2.6h4v-2.6",
  },
  wiki: {
    body: "M2 4.6c0-.6.5-1.1 1.1-1.1 3.3 0 6.1.8 8.9 2.6 2.8-1.8 5.6-2.6 8.9-2.6.6 0 1.1.5 1.1 1.1V18c0 .6-.5 1.1-1.1 1.1-3 0-5.7.8-8.3 2.5-.4.3-.8.3-1.2 0-2.6-1.7-5.3-2.5-8.3-2.5-.6 0-1.1-.5-1.1-1.1Z",
    lines: "M12 6.4v14.6M5 8.6c1.7.1 3.2.5 4.6 1.2M5 12.2c1.7.1 3.2.5 4.6 1.2M19 8.6c-1.7.1-3.2.5-4.6 1.2M19 12.2c-1.7.1-3.2.5-4.6 1.2",
  },
  // Direct messages: a paper plane tilted up to the right, with its fold cut in.
  dm: {
    body: "M20.6 2.6c.7-.3 1.4.4 1.1 1.1l-6.6 17.2c-.3.8-1.4.8-1.7.1l-3.4-7.3-7.3-3.4c-.7-.3-.7-1.4.1-1.7Z",
    lines: "M10 13.7 21.2 3.1",
  },
};

const FILL = {
  idle: { stops: ["#ffe68f", "#ffc531", "#e98b00"], cut: "#5a2a00" },
  active: { stops: ["#ff8a7e", "#f80801", "#a30400"], cut: "#4a0000" },
};
const BAR = { fill: "#0a0f26", line: "#25336b" };
const PAD = 4.5;
const VIEW = 24 + PAD * 2;
const GAP = 2.8;
/** Shapes are drawn at 84% so they sit inside the bar's bump with room around them, as in the Rivals app. */
const SCALE = 0.84;

/** `edge`: pixels from the icon's top where the bar starts; above it, the bar's line traces the icon. */
export function TabIcon({ name, active, size = 56, edge }: { name: TabIconName; active: boolean; size?: number; edge?: number }) {
  const icon = SHAPES[name];
  const look = active ? FILL.active : FILL.idle;
  const id = `tab-${name}-${active ? "on" : "off"}`;
  const unit = VIEW / size;
  // Where the bar starts, in the shape's own (scaled) units.
  const local = edge === undefined ? 0 : (-PAD + edge * unit - 12 * (1 - SCALE)) / SCALE;
  const cut = edge === undefined ? 0 : Math.min(1, Math.max(0, (local + PAD) / VIEW));
  return (
    <svg viewBox={`${-PAD} ${-PAD} ${VIEW} ${VIEW}`} width={size} height={size} aria-hidden overflow="visible">
      <g transform={`translate(${12 * (1 - SCALE)} ${12 * (1 - SCALE)}) scale(${SCALE})`}>
      <defs>
        <linearGradient id={`f-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={look.stops[0]} />
          <stop offset="0.5" stopColor={look.stops[1]} />
          <stop offset="1" stopColor={look.stops[2]} />
        </linearGradient>
        <linearGradient id={`r-${id}`} gradientUnits="userSpaceOnUse" x1="0" y1={-PAD} x2="0" y2={24 + PAD}>
          <stop offset="0" stopColor={BAR.line} />
          <stop offset={cut} stopColor={BAR.line} />
          <stop offset={cut} stopColor={BAR.line} stopOpacity={0} />
          <stop offset="1" stopColor={BAR.line} stopOpacity={0} />
        </linearGradient>
        <clipPath id={`c-${id}`}>
          <path d={icon.body} clipRule="evenodd" />
        </clipPath>
      </defs>
      {edge !== undefined ? (
        <>
          <path d={icon.body} fill={`url(#r-${id})`} stroke={`url(#r-${id})`} strokeWidth={GAP * 2 + 2.2 * unit} strokeLinejoin="round" />
          <path d={icon.body} fill={BAR.fill} stroke={BAR.fill} strokeWidth={GAP * 2} strokeLinejoin="round" />
        </>
      ) : null}
      <path d={icon.body} fillRule="evenodd" fill={`url(#f-${id})`} stroke="#160a24" strokeWidth={1.5} strokeLinejoin="round" />
      <rect x="-1" y="-1" width="26" height="9.5" fill="rgba(255,255,255,0.3)" clipPath={`url(#c-${id})`} />
      {icon.lines ? <path d={icon.lines} fill="none" stroke={look.cut} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" clipPath={`url(#c-${id})`} /> : null}
      {icon.dots?.map(([cx, cy, r]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={look.cut} />)}
      </g>
    </svg>
  );
}

/**
 * Phones: empty room at the end of the page as tall as the pinned bottom tab bar plus its lifted icons, so the last
 * thing on the page (the footer) can always be scrolled clear of the bar.
 */
export function TabBarSpacer() {
  return <div aria-hidden className="h-[calc(84px+env(safe-area-inset-bottom))] shrink-0 md:hidden" />;
}
