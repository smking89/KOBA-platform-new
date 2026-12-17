import { describe, expect, it } from "vitest";
import { KOBA_APP_ID, PUBLIC_READ_SCOPES, redirectAllowed } from "../src/developer";

describe("KOBA phone app sign-in", () => {
  const app = { id: KOBA_APP_ID, redirectUris: ["koba://auth"] };

  it("allows the store app and Expo Go return addresses", () => {
    expect(redirectAllowed(app, "koba://auth", {})).toBe(true);
    expect(redirectAllowed(app, "exp://192.168.1.20:8081/--/auth", {})).toBe(true);
    expect(redirectAllowed(app, "exp://abc-koba-8081.exp.direct/--/auth", {})).toBe(true);
  });

  it("refuses anything else, and Expo Go once switched off", () => {
    expect(redirectAllowed(app, "exp://192.168.1.20:8081/--/other", {})).toBe(false);
    expect(redirectAllowed(app, "https://evil.example.com/--/auth", {})).toBe(false);
    expect(redirectAllowed(app, "exp://a.b/--/auth?x=1", {})).toBe(false);
    expect(redirectAllowed(app, "exp://192.168.1.20:8081/--/auth", { KOBA_APP_EXPO_GO: "off" })).toBe(false);
  });

  it("never gives other apps the Expo Go rule", () => {
    expect(redirectAllowed({ id: "other", redirectUris: [] }, "exp://192.168.1.20:8081/--/auth", {})).toBe(false);
  });

  it("lets signed-in players read only public data", () => {
    expect(PUBLIC_READ_SCOPES).toEqual(expect.arrayContaining(["maps:read", "rankings:read"]));
    expect(PUBLIC_READ_SCOPES).not.toContain("servers:write");
  });
});
