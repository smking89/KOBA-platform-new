import { ApiError, serverMapView } from "@kobabot/core";
import { json, preflight, v1 } from "@/lib/api-v1";

export const OPTIONS = preflight;

const web = () => (process.env.WEB_URL ?? "").replace(/\/$/, "");

/** One game server's map: picture, calibration, real monument positions, live events and this wipe. */
export const GET = v1<{ serverId: string }>("/v1/maps/servers/{serverId}", "maps:read", async ({ params, caller }) => {
  if (caller.sandbox) {
    return json({
      sandbox: true, serverId: "srv_sandbox_1", name: "Sandbox EU 2x", community: "KOBA Sandbox Server", kind: "picture", imageUrl: null, width: 1024, height: 1024, worldSize: 4000, border: 0.05,
      monuments: [{ label: "Launch Site", x: -900, z: 1200 }, { label: "Airfield", x: 700, z: -300 }],
      events: [{ id: "evt_sandbox", source: "native", title: "Cargo Ship", note: null, x: 1500, z: 1500, grid: "R4", color: "#ffc531", startsAt: new Date().toISOString(), endsAt: null, live: true }],
      wipe: { synced: "2m ago", wiped: "3h ago", seed: 1203214132, size: 4000, monuments: ["Launch Site", "Airfield"] },
    });
  }
  const m = await serverMapView(params.serverId);
  if (!m) throw new ApiError(404, "not_found", "No public KOBA server has that id, or KOBA hasn't read it yet.");
  const { image, guildId, ...rest } = m;
  return json({ ...rest, discordServerId: guildId, imageUrl: image ? `${web()}${image}` : null }, { cache: "public, max-age=15" });
});
