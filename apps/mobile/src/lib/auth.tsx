import Constants, { ExecutionEnvironment } from "expo-constants";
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
const PENDING = "koba.signin";

/** States already swapped for a token, so the sheet and the link never use one code twice. */
const done = new Set<string>();

type Pending = { verifier: string; state: string; back: string; at: number };

export type Session = { token: string; expiresAt: number };
export type SignInProvider = "discord" | "xbox";

type AuthState = {
  ready: boolean;
  session: Session | null;
  /** `provider` jumps straight to Discord or Xbox; without it the KOBA site shows its sign-in choices (email too). */
  signIn: (provider?: SignInProvider) => Promise<string | null>;
  /** Finishes a sign-in from the link back (code + state). Returns an error message, or null. */
  complete: (params: Record<string, unknown>) => Promise<string | null>;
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

/**
 * Where the browser comes back to: koba://auth in a real build, exp://<your computer>/--/auth in Expo Go.
 * Built by hand: Linking.createURL("auth") gave koba://auth inside Expo Go too, which Expo Go doesn't own, so
 * Android sent players to the Play Store looking for the KOBA app instead of back into Expo Go.
 */
export function redirectUri() {
  const host = Constants.expoConfig?.hostUri;
  if ((Constants.expoGoConfig || Constants.executionEnvironment === ExecutionEnvironment.StoreClient) && host) {
    return `exp://${host.replace(/\/+$/, "")}/--/auth`;
  }
  return "koba://auth";
}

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

  /**
   * Swaps the one-time code for a token. Called by signIn when the browser sheet hands the code back, and by the
   * auth screen (app/auth.tsx) when the code arrives as a link instead: on phones Discord often opens its own app
   * to sign in, and Discord then sends the player back through Safari or Chrome rather than the sign-in sheet,
   * so the sheet never sees the return and only the link reaches the app.
   */
  const complete = useCallback(async (params: Record<string, unknown>): Promise<string | null> => {
    const raw = await SecureStore.getItemAsync(PENDING).catch(() => null);
    const pending = raw ? (JSON.parse(raw) as Pending) : null;
    if (typeof params.state === "string" && done.has(params.state)) return null; // already finished by the other path
    if (params.error) {
      await SecureStore.deleteItemAsync(PENDING).catch(() => {});
      return params.error === "access_denied" ? "You cancelled the sign-in." : "KOBA said no to that sign-in.";
    }
    if (!pending || pending.at < Date.now() - 15 * 60_000) return "That sign-in took too long. Tap Sign in again.";
    if (params.state !== pending.state || typeof params.code !== "string") return "That sign-in link didn't match. Tap Sign in again.";
    done.add(pending.state);
    await SecureStore.deleteItemAsync(PENDING).catch(() => {});
    const r = await fetch(`${API_BASE}/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code: params.code, client_id: CLIENT_ID, redirect_uri: pending.back, code_verifier: pending.verifier }).toString(),
    }).catch(() => null);
    if (!r?.ok) return "Couldn't finish signing in. Check your internet and try again.";
    const t = (await r.json()) as { access_token: string; expires_in: number };
    const s = { token: t.access_token, expiresAt: Date.now() + t.expires_in * 1000 };
    await SecureStore.setItemAsync(KEY, JSON.stringify(s));
    setSession(s);
    return null;
  }, []);

  /** Returns an error message, or null when signed in (or when the sign-in finishes through the link instead). */
  const signIn = useCallback(async (provider?: SignInProvider) => {
    const verifier = randomString(48);
    const challenge = b64url(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }));
    const state = randomString(12);
    const back = redirectUri();
    // Kept in secure storage, not memory: the link back can arrive after Expo Go reloads the app.
    await SecureStore.setItemAsync(PENDING, JSON.stringify({ verifier, state, back, at: Date.now() } satisfies Pending));
    const q = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: back, response_type: "code", scope: SCOPES, state, code_challenge: challenge, code_challenge_method: "S256" });
    if (provider) q.set("provider", provider);
    const res = await WebBrowser.openAuthSessionAsync(`${API_BASE}/oauth/authorize?${q.toString()}`, back);
    if (res.type === "success") return complete(Linking.parse(res.url).queryParams ?? {});
    // Closed or cancelled. If the link already finished the sign-in, that's fine too.
    return res.type === "cancel" || res.type === "dismiss" || done.has(state) ? null : "Sign-in didn't finish. Try again.";
  }, [complete]);

  const value = useMemo(() => ({ ready, session, signIn, complete, signOut }), [ready, session, signIn, complete, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}
