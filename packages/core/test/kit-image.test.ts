import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { KIT_IMAGE_H, KIT_IMAGE_W, kitImageKey, renderKitImage } from "../src/kit-image";

const items = [{ shortname: "rifle.ak", amount: 1 }, { shortname: "ammo.rifle", amount: 128 }];

describe("kit picture", () => {
  it("uses item pictures when they load, and says when it's complete", async () => {
    const tiny = await sharp({ create: { width: 8, height: 8, channels: 4, background: "#f00" } }).png().toBuffer();
    const ok = (async () => new Response(new Uint8Array(tiny), { status: 200 })) as unknown as typeof fetch;
    const r = await renderKitImage("Raid kit", items, { fetchImpl: ok });
    const meta = await sharp(r.png).metadata();
    expect([meta.width, meta.height]).toEqual([KIT_IMAGE_W, KIT_IMAGE_H]);
    expect(r.complete).toBe(true);
  });
  it("still makes a picture when the CDN fails, but isn't complete", async () => {
    const fail = (async () => new Response("no", { status: 404 })) as unknown as typeof fetch;
    const r = await renderKitImage("<b>Raid</b>", items, { fetchImpl: fail });
    expect(r.complete).toBe(false);
    expect(r.png.length).toBeGreaterThan(1000);
  });
  it("changes key when the kit changes", () => {
    expect(kitImageKey("A", items)).not.toBe(kitImageKey("A", [{ shortname: "rifle.ak", amount: 2 }]));
  });
});

describe("kit slots", () => {
  it("keeps items in their slots and fills free inventory slots with the rest", async () => {
    const { placeItems } = await import("../src/kit-image");
    const m = placeItems([
      { shortname: "metal.facemask", container: "Wear", slot: 0 },
      { shortname: "rifle.ak", container: "Belt", slot: 0 },
      { shortname: "ammo.rifle", amount: 128 },
      { shortname: "syringe.medical", container: "Belt", slot: 0 },
    ]);
    expect(m.get("Wear:0")?.shortname).toBe("metal.facemask");
    expect(m.get("Belt:0")?.shortname).toBe("rifle.ak");
    expect(m.get("Main:0")?.shortname).toBe("ammo.rifle");
    expect(m.get("Main:1")?.shortname).toBe("syringe.medical");
  });
});
