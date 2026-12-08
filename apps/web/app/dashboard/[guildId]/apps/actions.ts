"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { decideGrant } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

export async function decideGrantAction(guildId: string, grantId: string, decision: "approved" | "denied" | "revoked") {
  const { session } = await requireGuild(guildId);
  await decideGrant(session.userId, guildId, grantId, decision);
  revalidatePath(`/dashboard/${guildId}/apps`);
  redirect(`/dashboard/${guildId}/apps?saved=${decision}`);
}
