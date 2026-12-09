import { describe, expect, it } from "vitest";
import { xboxAuthorizeUrl, xboxErrorText, xboxProfileFromCode, xboxRedirectUri } from "../src/xbox";
import { sendEmail } from "../src/email";

const env = { XBOX_CLIENT_ID: "cid", XBOX_CLIENT_SECRET: "sec", WEB_URL: "https://beta.koba.games/" };
const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** A fake fetch that answers Microsoft, Xbox user auth and XSTS in turn and records what was sent. */
function fakeXbox(xsts: Response) {
  const calls: { url: string; body: string }[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, body: String(init?.body ?? "") });
    if (url.includes("login.microsoftonline.com")) return ok({ access_token: "ms-token" });
    if (url.includes("user.auth.xboxlive.com")) return ok({ Token: "xbl-token" });
    return xsts;
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe("Xbox linking", () => {
  it("builds the Microsoft sign-in link with KOBA's callback", () => {
    expect(xboxRedirectUri("https://beta.koba.games/")).toBe("https://beta.koba.games/api/xbox/callback");
    const u = new URL(xboxAuthorizeUrl("st", env));
    expect(u.origin + u.pathname).toBe("https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize");
    expect(u.searchParams.get("scope")).toBe("XboxLive.signin");
    expect(u.searchParams.get("redirect_uri")).toBe("https://beta.koba.games/api/xbox/callback");
    expect(u.searchParams.get("state")).toBe("st");
  });

  it("reads the gamertag and XUID from Xbox Live", async () => {
    const { f, calls } = fakeXbox(ok({ Token: "xsts", DisplayClaims: { xui: [{ gtg: "Kova US", xid: "2535400000000001", uhs: "1" }] } }));
    expect(await xboxProfileFromCode("code", env, f)).toEqual({ xuid: "2535400000000001", gamertag: "Kova US" });
    expect(calls[1]!.body).toContain('"RpsTicket":"d=ms-token"');
    expect(calls[2]!.body).toContain('"UserTokens":["xbl-token"]');
    expect(calls[2]!.body).toContain('"RelyingParty":"http://xboxlive.com"');
  });

  it("explains Xbox Live refusals in plain words", async () => {
    const { f } = fakeXbox(ok({ XErr: 2148916233 }, 401));
    await expect(xboxProfileFromCode("code", env, f)).rejects.toMatchObject({ code: "xbox_2148916233" });
    const odd = fakeXbox(ok({ XErr: 1 }, 401));
    await expect(xboxProfileFromCode("code", env, odd.f)).rejects.toMatchObject({ code: "xbox_account" });
  });

  it("only ever shows its own error texts", () => {
    expect(xboxErrorText("xbox_taken")).toMatch(/already linked/);
    expect(xboxErrorText("Click here to claim a prize")).toBe(xboxErrorText("failed"));
    expect(xboxErrorText(undefined)).toBeNull();
  });
});

describe("email (Resend)", () => {
  const mailEnv = { RESEND_API_KEY: "re_test", EMAIL_FROM: "KOBA <no-reply@koba.games>" };
  it("sends through Resend with the key and a retry-safe id", async () => {
    let sent: { url: string; init: RequestInit } | null = null;
    const f = (async (url: string, init: RequestInit) => {
      sent = { url, init };
      return ok({ id: "msg_1" });
    }) as unknown as typeof fetch;
    expect(await sendEmail({ to: "player@example.com", subject: "Hi", text: "Hello", idempotencyKey: "k1" }, mailEnv, f)).toEqual({ id: "msg_1" });
    const headers = sent!.init.headers as Record<string, string>;
    expect(sent!.url).toBe("https://api.resend.com/emails");
    expect(headers.Authorization).toBe("Bearer re_test");
    expect(headers["Idempotency-Key"]).toBe("k1");
    expect(JSON.parse(String(sent!.init.body))).toMatchObject({ from: mailEnv.EMAIL_FROM, to: ["player@example.com"], subject: "Hi", text: "Hello" });
  });
  it("refuses without a key or with a bad address", async () => {
    await expect(sendEmail({ to: "a@b.co", subject: "s", text: "t" }, {})).rejects.toMatchObject({ code: "email_off" });
    await expect(sendEmail({ to: "not an email", subject: "s", text: "t" }, mailEnv)).rejects.toMatchObject({ code: "email_to" });
  });
});
