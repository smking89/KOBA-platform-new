import { canUseTemplate, getPrebuiltTemplate, parseLayout, prisma } from "@kobabot/core";
import { requireGuild } from "@/lib/session";

/** A template as a file owners can keep, share or upload to another server. */
export async function GET(_req: Request, { params }: { params: Promise<{ guildId: string; templateId: string }> }) {
  const { guildId, templateId } = await params;
  await requireGuild(guildId);
  const pre = getPrebuiltTemplate(templateId);
  const custom = pre ? null : await prisma.guildTemplate.findFirst({ where: { id: templateId, guildId } });
  if ((!pre || !canUseTemplate(pre, guildId)) && !custom) return new Response("Not found", { status: 404 });
  const file = pre
    ? { kind: "kobabot-template", version: 1, name: pre.name, description: pre.description, layout: pre.layout }
    : { kind: "kobabot-template", version: 1, name: custom!.name, description: custom!.description, layout: parseLayout(custom!.layout) };
  const slug = file.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "template";
  return new Response(JSON.stringify(file, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="kobabot-template-${slug}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
