/**
 * Verified KOBA accounts. Verification changes what a KOBA Boost gives (see pulse/store.ts). For now only KOBA staff
 * can verify an account; Xbox sign-in can add method "xbox" later.
 */
import { prisma } from "./db";
import { isDevStaff } from "./developer";
import { UserError } from "./errors";

export async function isVerifiedAccount(userId: string): Promise<boolean> {
  return !!(await prisma.verifiedAccount.findUnique({ where: { userId }, select: { userId: true } }));
}

/** Staff only, logged. `on` false removes the verification. */
export async function setAccountVerified(staffId: string, userId: string, on: boolean, note = "") {
  if (!isDevStaff(staffId)) throw new UserError("staff", "Only KOBA staff can do that.");
  if (!userId || userId.length > 40) throw new UserError("account", "That isn't a Discord user id.");
  if (on) await prisma.verifiedAccount.upsert({ where: { userId }, create: { userId, method: "staff", staffId }, update: { method: "staff", staffId } });
  else await prisma.verifiedAccount.deleteMany({ where: { userId } });
  await prisma.devAudit.create({ data: { actorId: staffId, action: on ? "account.verify" : "account.unverify", details: { userId, note: note.slice(0, 300) } } });
}
