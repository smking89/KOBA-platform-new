import "server-only";
import { redirect } from "next/navigation";
import { devLogin } from "./dev-url";
import { getSession } from "./session";

/** Portal pages: sign-in goes through the main site, then comes back here. */
export async function requireDevSession(next: string) {
  const s = await getSession();
  if (!s) redirect(devLogin(next));
  return s;
}
