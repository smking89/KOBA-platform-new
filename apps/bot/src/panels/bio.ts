import type { ChatInputCommandInteraction } from "discord.js";
import { BIO_LIMIT, allCommandIds, buildBio, commandId, setCommandIds } from "../command-ids";
import { PRIVATE, embed } from "../ui";

/** /admin bio: a ready-to-paste bot description with clickable commands, plus every command's id. */
export async function bioCommand(i: ChatInputCommandInteraction) {
  if (!commandId("commands")) {
    const fetched = await i.client.application.commands.fetch();
    setCommandIds([...fetched.values()].map((c) => ({ id: c.id, name: c.name })));
  }
  const bio = buildBio();
  const ids = allCommandIds()
    .map(([name, id]) => `/${name} · ${id}`)
    .join("\n");
  await i.reply({
    embeds: [
      embed()
        .setTitle("Bot description")
        .setDescription(
          [
            "Copy the box below. Paste it in the **Discord Developer Portal** > your app > **General Information** > **Description**, then **Save Changes**.",
            "```\n" + bio + "\n```",
            `${bio.length}/${BIO_LIMIT} characters. This is how it looks:`,
            bio,
          ].join("\n"),
        ),
      embed().setTitle("Command ids").setDescription("Write any command as `</name:id>` (or `</name sub:id>`) to make it clickable.\n```\n" + ids + "\n```"),
    ],
    ...PRIVATE,
  });
}
