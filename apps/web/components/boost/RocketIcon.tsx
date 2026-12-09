/**
 * The KOBA Boost rocket, drawn for KOBA. Line style (white) when idle, solid with a red glyph when boosted, following
 * the icon rule: no coloured tile behind it, only the glyph changes.
 */
export function RocketIcon({ size = 22, active = false, className = "" }: { size?: number; active?: boolean; className?: string }) {
  const stroke = active ? "#f80801" : "currentColor";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden className={className}>
      {/* body */}
      <path
        d="M12 2.2c3.1 2.2 4.6 5.6 4.6 9.3v4.1H7.4v-4.1c0-3.7 1.5-7.1 4.6-9.3Z"
        fill={active ? "#f80801" : "none"}
        stroke={stroke}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      {/* window */}
      <circle cx="12" cy="9.3" r="1.9" fill={active ? "#050d22" : "none"} stroke={active ? "#050d22" : stroke} strokeWidth={1.6} />
      {/* fins */}
      <path d="M7.4 11.8 4.3 15v3.1l3.1-1.7M16.6 11.8l3.1 3.2v3.1l-3.1-1.7" fill={active ? "#f80801" : "none"} stroke={stroke} strokeWidth={1.8} strokeLinejoin="round" />
      {/* flame */}
      <path d="M10 18.4c.2 1.5.9 2.6 2 3.4 1.1-.8 1.8-1.9 2-3.4" stroke={active ? "#ffc531" : stroke} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The rocket that flies in the launch effect: solid, with a lit window and fins. */
export function FlyingRocket({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <defs>
        <linearGradient id="kb-rocket-body" x1="0" x2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#d7dbe6" />
        </linearGradient>
      </defs>
      <path d="M7.4 11.8 4.3 15v3.1l3.1-1.7M16.6 11.8l3.1 3.2v3.1l-3.1-1.7Z" fill="#f80801" />
      <path d="M12 2.2c3.1 2.2 4.6 5.6 4.6 9.3v4.1H7.4v-4.1c0-3.7 1.5-7.1 4.6-9.3Z" fill="url(#kb-rocket-body)" stroke="#050d22" strokeWidth={0.8} />
      <path d="M12 2.2c1.5 1.1 2.6 2.4 3.4 3.9H8.6c.8-1.5 1.9-2.8 3.4-3.9Z" fill="#f80801" />
      <circle cx="12" cy="9.6" r="1.8" fill="#13235f" stroke="#050d22" strokeWidth={0.7} />
      <circle cx="11.4" cy="9" r="0.5" fill="#7fa8ff" />
      <rect x="9.6" y="15.6" width="4.8" height="1.4" rx="0.5" fill="#25336b" />
    </svg>
  );
}
