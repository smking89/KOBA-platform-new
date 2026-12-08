import { redirect } from "next/navigation";

/** The map studio moved to KOBA Maps. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const q = new URLSearchParams(await searchParams);
  redirect(`/maps${q.size ? `?${q}` : ""}`);
}
