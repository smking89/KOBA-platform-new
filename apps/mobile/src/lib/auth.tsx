import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { API_BASE, CLIENT_ID, SCOPES } from "./config";

/*
 * "Login with KOBA": authorization code + PKCE in the phone's own browser sheet. The player signs in on the
 * KOBA site (Xbox, Discord or an email code), allows the app, and the browser hands a one-time code back to the app, which swaps it
 * for a one-hour access token. The token is kept in the phone's secure storage, never in plain storage.
 */

WebBrowser.maybeCompleteAuthSession();

const KEY = "koba.session";

export type Session = { token: string; expiresAt: number };

type AuthState = {
  ready: boolean;
  session: Session | null;
  signIn: () => Promise<string | null>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthState | null>(null);

const b64url = (b64: string) => b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function randomString(bytes: number) {
  const a = Crypto.getRandomBytes(bytes);
  let s = "";
  for (const x of a) s += x.toString(16).padStart(2, "0");
  return s;
}

/** Where the browser comes back to: koba://auth in a real build, exp://<your computer>/--/auth in Expo Go. */
export const redirectUri = () => Linking.createURL("auth");

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    SecureStore.getItemAsync(KEY)
      .then((raw) => {
        const s = raw ? (JSON.parse(raw) as Session) : null;
        if (s && s.expiresAt > Date.now() + 60_000) setSession(s);
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const signOut = useCallback(async () => {
    setSession(null);
    await SecureStore.deleteItemAsync(KEY).catch(() => {});
  }, []);

  /** Returns an error message, or null when signed in. */
  const signIn = useCallback(async () => {
    const verifier = randomString(48);
    const challenge = b64url(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }));
    const state = randomString(12);
    const back = redirectUri();
    const q = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: back, response_type: "code", scope: SCOPES, state, code_challenge: challenge, code_challenge_method: "S256" });
    const res = await WebBrowser.openAuthSessionAsync(`${API_BASE}/oauth/authorize?${q.toString()}`, back);
    if (res.type !== "success") return res.type === "cancel" || res.type === "dismiss" ? null : "Sign-in didn't finish. Try again.";
    const { queryParams } = Linking.parse(res.url);
    if (queryParams?.error) return queryParams.error === "access_denied" ? "You cancelled the sign-in." : "KOBA said no to that sign-in.";
    if (queryParams?.state !== state || typeof queryParams?.code !== "string") return "That sign-in link didn't match. Try again.";
    const r = await fetch(`${API_BASE}/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code: queryParams.code, client_id: CLIENT_ID, redirect_uri: back, code_verifier: verifier }).toString(),
    }).catch(() => null);
    if (!r?.ok) return "Couldn't finish signing in. Check your internet and try again.";
    const t = (await r.json()) as { access_token: string; expires_in: number };
    const s = { token: t.access_token, expiresAt: Date.now() + t.expires_in * 1000 };
    await SecureStore.setItemAsync(KEY, JSON.stringify(s));
    setSession(s);
    return null;
  }, []);

  const value = useMemo(() => ({ ready, session, signIn, signOut }), [ready, session, signIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}
