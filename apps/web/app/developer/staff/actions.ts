"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { UserError, createLicenses, isDevStaff, prisma, revokeLicense } from "@kobabot/core";
import { devUrl } from "@/lib/dev-url";
import { requireDevSession } from "@/lib/dev-session";

const back = (p: Record<string, string>): never => redirect(`${devUrl("/staff/licenses")}?${new URLSearchParams(p)}`);
const msg = (e: unknown) => (e instanceof UserError ? e.message : "That didn't work. Try again.");

async function staff() {
  const s = await requireDevSession("/staff/licenses");
  if (!isDevStaff(s.userId)) back({ error: "KOBA staff only." });
  return s;
}

export async function createLicensesAction(fd: FormData) {
  const s = await staff();
  let keys: string[] = [];
  try {
    const days = String(fd.get("days") ?? "").trim();
    keys = await createLicenses(s.userId, { tier: String(fd.get("tier") ?? ""), days: days ? Number(days) : null, count: Number(fd.get("count")) || 1, note: String(fd.get("note") ?? "") });
    await prisma.devAudit.create({ data: { actorId: s.userId, action: "license.create", details: { tier: String(fd.get("tier")), count: keys.length } } });
  } catch (e) {
    back({ error: msg(e) });
  }
  revalidatePath("/developer/staff/licenses");
  back({ made: keys.join(",") });
}

export async function revokeLicenseAction(key: string) {
  const s = await staff();
  try {
    await revokeLicense(key);
    await prisma.devAudit.create({ data: { actorId: s.userId, action: "license.revoke", details: { key: key.slice(-4) } } });
  } catch (e) {
    back({ error: msg(e) });
  }
  revalidatePath("/developer/staff/licenses");
  back({ saved: "1" });
}
