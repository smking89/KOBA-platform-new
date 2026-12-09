"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { UserError, moveStaffMail, replyToStaffMail, setStaffMailStatus } from "@kobabot/core";
import { requireSession } from "@/lib/session";

const back = (id: string, q: Record<string, string>): never => redirect(`/me/mail/${id}?${new URLSearchParams(q)}`);

export async function replyStaffMailAction(id: string, fd: FormData) {
  const s = await requireSession(`/me/mail/${id}`);
  try {
    await replyToStaffMail(s.userId, id, String(fd.get("text") ?? ""));
    if (fd.get("close") === "1") await setStaffMailStatus(s.userId, id, "closed");
  } catch (err) {
    console.error("Staff reply failed", err);
    back(id, { error: err instanceof UserError ? err.message : "The reply didn't send. Check the Resend key and try again." });
  }
  revalidatePath("/me/mail");
  back(id, { sent: "1" });
}

export async function setStaffMailStatusAction(id: string, fd: FormData) {
  const s = await requireSession(`/me/mail/${id}`);
  const status = fd.get("status") === "closed" ? "closed" : "open";
  await setStaffMailStatus(s.userId, id, status);
  revalidatePath("/me/mail");
  back(id, {});
}

export async function moveStaffMailAction(id: string, fd: FormData) {
  const s = await requireSession(`/me/mail/${id}`);
  try {
    await moveStaffMail(s.userId, id, String(fd.get("mailbox") ?? ""));
  } catch (err) {
    back(id, { error: err instanceof UserError ? err.message : "Couldn't move it." });
  }
  revalidatePath("/me/mail");
  back(id, { moved: "1" });
}
