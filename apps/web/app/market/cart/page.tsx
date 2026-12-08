import { CartView } from "@/components/market/CartView";
import { PublicShell } from "@/components/PublicShell";

export const metadata = { title: "Cart · KOBA marketplace" };

export default async function Cart({ searchParams }: { searchParams: Promise<{ only?: string; error?: string }> }) {
  const p = await searchParams;
  return (
    <PublicShell active="/market">
      <CartView only={p.only} error={p.error} />
    </PublicShell>
  );
}
