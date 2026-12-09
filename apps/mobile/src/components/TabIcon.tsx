import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";

/**
 * Tab bar icons in the KOBA Rivals style, same as the website's phone tab bar (apps/web/components/TabIcon.tsx):
 * a solid shiny shape, gold, red for the open tab, with a dark edge, a shine on top and its details cut in.
 */
export type TabIconName = "home" | "rank" | "map" | "chat" | "me";

const SHAPES: Record<TabIconName, { body: string; lines?: string; dots?: [number, number, number][] }> = {
  home: { body: "M12 2.4 22.2 10.5c.5.4.3 1.2-.4 1.2H20V21a1 1 0 0 1-1 1h-4.5v-6.2h-5V22H5a1 1 0 0 1-1-1v-9.3H2.2c-.7 0-.9-.8-.4-1.2Z" },
  rank: {
    body: "M6 2.5h12c.6 0 1 .4 1 1v1h2.2c.6 0 1 .4 1 1V8a5 5 0 0 1-4.6 5 6 6 0 0 1-4.1 3.4V19H17c.6 0 1 .4 1 1v1.5H6V20c0-.6.4-1 1-1h3.5v-2.6A6 6 0 0 1 6.4 13 5 5 0 0 1 1.8 8V5.5c0-.6.4-1 1-1H5v-1c0-.6.4-1 1-1Z",
    lines: "M5 6.6H3.8V8a3 3 0 0 0 1.5 2.6M19 6.6h1.2V8a3 3 0 0 1-1.5 2.6M12 6.2l1.1 2.2 2.4.3-1.7 1.7.4 2.4-2.2-1.1-2.2 1.1.4-2.4-1.7-1.7 2.4-.3Z",
  },
  map: {
    body: "M2 5.2c0-.5.3-.9.7-1L8.6 2l6.8 2.4L20.6 2.4c.7-.3 1.4.2 1.4 1v15.4c0 .5-.3.9-.7 1L15.4 22l-6.8-2.4-5.2 2c-.7.3-1.4-.2-1.4-1Z",
    lines: "M8.6 2.4v17M15.4 4.6V21.6",
  },
  chat: {
    body: "M4.5 3h15A2.5 2.5 0 0 1 22 5.5v10a2.5 2.5 0 0 1-2.5 2.5H11l-5.2 3.8c-.6.4-1.3 0-1.3-.7V18A2.5 2.5 0 0 1 2 15.5v-10A2.5 2.5 0 0 1 4.5 3Z",
    dots: [[7.5, 10.5, 1.4], [12, 10.5, 1.4], [16.5, 10.5, 1.4]],
  },
  me: {
    body: "M12 2.2a5 5 0 1 1 0 10 5 5 0 0 1 0-10ZM4 21.8c-.6 0-1-.4-1-1 .2-4.6 4-7.6 9-7.6s8.8 3 9 7.6c0 .6-.4 1-1 1Z",
    lines: "M8 17.6h8",
  },
};

const FILL = {
  idle: { stops: ["#ffe68f", "#ffc531", "#e98b00"], cut: "#5a2a00" },
  active: { stops: ["#ff8a7e", "#f80801", "#a30400"], cut: "#4a0000" },
};

export function TabIcon({ name, active, size = 34 }: { name: TabIconName; active: boolean; size?: number }) {
  const icon = SHAPES[name];
  const look = active ? FILL.active : FILL.idle;
  const id = `${name}-${active ? "on" : "off"}`;
  return (
    <Svg viewBox="-2 -2 28 28" width={size} height={size}>
      <Defs>
        <LinearGradient id={`f-${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={look.stops[0]} />
          <Stop offset="0.5" stopColor={look.stops[1]} />
          <Stop offset="1" stopColor={look.stops[2]} />
        </LinearGradient>
        <ClipPath id={`c-${id}`}>
          <Path d={icon.body} />
        </ClipPath>
      </Defs>
      <Path d={icon.body} fillRule="evenodd" fill={`url(#f-${id})`} stroke="#160a24" strokeWidth={1.5} strokeLinejoin="round" />
      <G clipPath={`url(#c-${id})`}>
        <Rect x={-1} y={-1} width={26} height={9.5} fill="rgba(255,255,255,0.3)" />
        {icon.lines ? <Path d={icon.lines} fill="none" stroke={look.cut} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" /> : null}
        {icon.dots?.map(([cx, cy, r]) => <Circle key={`${cx}`} cx={cx} cy={cy} r={r} fill={look.cut} />)}
      </G>
    </Svg>
  );
}
