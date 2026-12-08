/** Big outlined lettering for big moments, the same as the koba.games app. */
export function Big({ children, tone = "gold", className = "" }: { children: string; tone?: "gold" | "red" | "white"; className?: string }) {
  return (
    <span className={`kb-big${tone === "gold" ? "" : ` kb-big--${tone}`} ${className}`} data-text={children}>
      {children}
    </span>
  );
}
