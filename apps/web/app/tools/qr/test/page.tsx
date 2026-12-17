import Link from "next/link";
import { QR_GAME_STYLE_NAMES, isQrGameStyle } from "@kobabot/core/qr";
import { PublicShell } from "@/components/PublicShell";
import { Icon } from "@/components/Icon";

export const metadata = { title: "QR test · KOBA", robots: { index: false } };

/** Where the in-game QR test codes lead: tells the owner which style their phone just read. */
export default async function QrTest({ searchParams }: { searchParams: Promise<{ style?: string }> }) {
  const { style } = await searchParams;
  const ok = isQrGameStyle(style);
  return (
    <PublicShell active="/tools">
      <div className="card mx-auto max-w-md space-y-3 text-center">
        <Icon name="check" size={40} className="mx-auto text-koba-green" />
        <h1 className="font-display text-2xl font-bold title-shadow">{ok ? `${QR_GAME_STYLE_NAMES[style]} works` : "The test code works"}</h1>
        <p className="text-sm text-soft">Your phone read the QR code from the game screen. In your dashboard, open QR codes and pick {ok ? `style ${QR_GAME_STYLE_NAMES[style].slice(0, 1)}` : "this style"} under In-game QR test.</p>
        <Link href="/dashboard" className="btn-primary">Open dashboard</Link>
      </div>
    </PublicShell>
  );
}
