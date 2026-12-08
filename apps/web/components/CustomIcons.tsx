import type { SVGProps } from "react";

/**
 * KOBAbot's own icons, for things Phosphor has no clear icon for. Same 256 grid and API
 * (size, weight) as Phosphor so they drop into <Icon>. Shapes match scripts/custom-icons.mjs.
 */
type Props = { size?: number; weight?: "fill" | "regular" } & Omit<SVGProps<SVGSVGElement>, "fill">;

function Svg({ size = 24, children, ...rest }: Props & { children: React.ReactNode }) {
  const { weight: _w, ...svg } = rest;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width={size} height={size} fill="currentColor" {...svg}>
      {children}
    </svg>
  );
}

export function SkullIcon(props: Props) {
  return (
    <Svg {...props}>
      {props.weight === "fill" ? (
        <path
          fillRule="evenodd"
          d="M128 20C68 20 28 62 28 116c0 32 14 58 42 72v24c0 12 10 22 22 22h72c12 0 22-10 22-22v-24c28-14 42-40 42-72 0-54-40-96-100-96ZM90 92a28 28 0 1 0 0 56 28 28 0 1 0 0-56Zm76 0a28 28 0 1 0 0 56 28 28 0 1 0 0-56ZM128 158l-16 28h32ZM98 200h12v34H98Zm24 0h12v34h-12Zm24 0h12v34h-12Z"
        />
      ) : (
        <g fill="none" stroke="currentColor" strokeWidth={16} strokeLinejoin="round" strokeLinecap="round">
          <path d="M128 28C72 28 36 66 36 116c0 31 15 55 42 67v29c0 8 6 14 14 14h72c8 0 14-6 14-14v-29c27-12 42-36 42-67 0-50-36-88-92-88Z" />
          <circle cx="90" cy="120" r="22" />
          <circle cx="166" cy="120" r="22" />
          <path d="M128 160l-12 22h24Z" />
          <path d="M106 200v26M128 200v26M150 200v26" />
        </g>
      )}
    </Svg>
  );
}

const bullet = (x: number) => `M${x - 30} 232V114c0-44 30-84 30-84s30 40 30 84v118Z`;

export function AmmoIcon(props: Props) {
  return (
    <Svg {...props}>
      {props.weight === "fill" ? (
        <path fillRule="evenodd" d={`${bullet(84)}M54 146h60v12H54Z${bullet(172)}M142 146h60v12h-60Z`} />
      ) : (
        <g fill="none" stroke="currentColor" strokeWidth={16} strokeLinejoin="round">
          <path d={`${bullet(84)}M54 152h60`} />
          <path d={`${bullet(172)}M142 152h60`} />
        </g>
      )}
    </Svg>
  );
}
