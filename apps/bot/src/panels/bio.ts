import { AttachmentBuilder, type ChatInputCommandInteraction } from "discord.js";
import { BIO_LIMIT, allCommandIds, buildBio, commandId, setCommandIds } from "../command-ids";
import { PRIVATE } from "../ui";

/**
 * /admin bio (KOBA developers only): the bot description with the raw </name:id> codes, ready to paste.
 * Sent as plain text in a code block (Discord shows code blocks as-is, so copying keeps the ids)
 * and as a .txt file. No rendered preview: copying a rendered mention loses its id.
 */
export async function bioCommand(i: ChatInputCommandInteraction) {
  if (!commandId("commands")) {
    const fetched = await i.client.application.commands.fetch();
    setCommandIds([...fetched.values()].map((c) => ({ id: c.id, name: c.name })));
  }
  const bio = buildBio();
  const ids = allCommandIds()
    .map(([name, id]) => `</${name}:${id}>`)
    .join("\n");
  const content = [
    "**Bot description.** Copy everything inside the box (or open bio.txt), paste it in the Discord Developer Portal > KOBAbot > **General Information** > **Description**, then **Save Changes**.",
    "The `</...:123>` codes are what make the commands clickable, so keep them as they are.",
    "```",
    bio,
    "```",
    `${bio.length}/${BIO_LIMIT} characters.`,
  ].join("\n");
  await i.reply({
    content,
    files: [new AttachmentBuilder(Buffer.from(bio + "\n", "utf8"), { name: "bio.txt" }), new AttachmentBuilder(Buffer.from(ids + "\n", "utf8"), { name: "command-ids.txt" })],
    ...PRIVATE,
  });
}
