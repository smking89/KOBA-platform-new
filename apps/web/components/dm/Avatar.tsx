import Image from "next/image";

/** A player's KOBA page picture, or the KOBA K. */
export function DmAvatar({ src, name, size = 44 }: { src: string | null; name: string; size?: number }) {
  return (
    <span className="block shrink-0 overflow-hidden rounded-full border border-line bg-surface" style={{ width: size, height: size }}>
      {src ? (
        <img src={src} alt={`${name} avatar`} width={size} height={size} className="block h-full w-full object-cover" />
      ) : (
        <span className="grid h-full w-full place-items-center">
          <Image src="/brand/k-icon.png" alt="" width={Math.round(size / 2)} height={Math.round(size / 2)} />
        </span>
      )}
    </span>
  );
}
