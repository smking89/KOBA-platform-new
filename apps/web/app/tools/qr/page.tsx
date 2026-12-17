import Link from "next/link";
import { PublicShell } from "@/components/PublicShell";
import { QrStudio } from "@/components/qr/QrStudio";

export const metadata = { title: "QR code maker · KOBA tools", description: "Free QR codes with your colours, patterns, frames and logo. Links, text, Wi-Fi, email and SMS. Download PNG or SVG." };

export default function Page() {
  return (
    <PublicShell active="/tools" wide>
      <Link href="/tools" className="text-sm text-muted">Tools</Link>
      <h1 className="mb-1 font-display text-2xl font-bold title-shadow">QR code maker</h1>
      <p className="mb-4 text-sm text-soft">Pick a type, fill it in, then make it yours. Free, no login, nothing saved.</p>
      <QrStudio mode="free" />
    </PublicShell>
  );
}
