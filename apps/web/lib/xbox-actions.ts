"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { unlinkXbox } from "@kobabot/core";
import { requireSession } from "@/lib/session";

export async function unlinkXboxAction() {
  const s = await requireSession("/me/profile");
  await unlinkXbox(s.userId);
  revalidatePath("/me/profile");
  redirect("/me/profile?xbox_removed=1");
}
