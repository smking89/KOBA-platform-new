import { ActionRowBuilder, ButtonStyle, type ButtonBuilder, type ButtonInteraction, type Client } from "discord.js";
import {
  MINTED_PASS_PCT,
  castMintedVote,
  finishDueRaces,
  finishMintedVotes,
  joinRace,
  mintedVoteState,
  prisma,
  raceStandings,
  racePrizes,
  startDueRaces,
  unpostedMintedVotes,
} from "@kobabot/core";
import { iconText } from "./icons";
import { PRIVATE, button, cid, embed, formatAmount, replyError } from "./ui";

/**
 * Minted currency removal votes and kill races (core/src/minted.ts, core/src/kill-race.ts).
 * Every minute: post new vote cards, close finished votes, start and end kill races.
 */

const place = (n: number) => ["1st", "2nd", "3rd"][n] ?? `${n + 1}th`;

async function voteCard(voteId: string) {
  const st = await mintedVoteState(voteId);
  if (!st) return null;
  const { vote, currency, tally } = st;
  const name = currency?.name ?? "this currency";
  const open = vote.status === "open";
  const result = vote.status === "passed" ? `\n\n**Passed.** ${name} is no longer minted: staff can give it again.` : vote.status === "failed" ? `\n\n**Didn't pass.** ${name} stays minted.` : "";
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("check")}Vote: stop ${name} being minted?`)
        .setDescription(
          [
            `${name} is **minted**: it can only be earned by playing. Staff can't give it out, so nobody can print coins.`,
            `Vote **Yes** to turn that off. It needs ${MINTED_PASS_PCT}% yes. Members with a linked gamertag can vote, and change their vote until it ends.`,
            "",
            `Yes **${tally.yes}** · No **${tally.no}** · ${tally.pct}% yes`,
            open ? `Ends <t:${Math.floor(vote.endsAt.getTime() / 1000)}:R>.` : "",
          ].join("\n") + result,
        ),
    ],
    components: open
      ? [new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("mv", "y", vote.id), "Yes", "check", ButtonStyle.Success), button(cid("mv", "n", vote.id), "No", "cross", ButtonStyle.Danger))]
      : [],
  };
}

async function raceCard(raceId: string) {
  const race = await prisma.killRace.findUnique({ where: { id: raceId }, include: { _count: { select: { entries: true } } } });
  if (!race) return null;
  const cur = race.currencyId ? await prisma.currency.findUnique({ where: { id: race.currencyId } }) : null;
  const prizes = racePrizes(race.prizes).filter((p) => p > 0);
  const prizeText = cur && prizes.length ? prizes.map((p, n) => `${place(n)}: ${cur.emoji} ${formatAmount(p)} ${cur.name}`).join(" · ") : "Bragging rights.";
  return {
    embeds: [
      embed()
        .setTitle(`${iconText("weapons")}Kill race`)
        .setDescription(
          [
            "Most PvP kills wins. Press **Join**: only kills after you join count, on any of this Discord's servers.",
            "",
            `Prizes: ${prizeText}`,
            `Ends <t:${Math.floor(race.endsAt.getTime() / 1000)}:R> · ${race._count.entries} joined`,
          ].join("\n"),
        ),
    ],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button(cid("kr", "join", race.id), "Join", "check", ButtonStyle.Success), button(cid("kr", "top", race.id), "Standings", "top"))],
  };
}

async function send(client: Client, channelId: string, payload: object) {
  const ch = await client.channels.fetch(channelId).catch(() => null);
  return ch?.isSendable() ? ch.send(payload).catch(() => null) : null;
}

async function edit(client: Client, channelId: string, messageId: string | null, payload: object) {
  if (!messageId) return;
  const ch = await client.channels.fetch(channelId).catch(() => null);
  if (!ch?.isTextBased()) return;
  const msg = await ch.messages.fetch(messageId).catch(() => null);
  await msg?.edit(payload).catch(() => {});
}

async function tick(client: Client) {
  for (const v of await unpostedMintedVotes()) {
    const card = await voteCard(v.id);
    const msg = card ? await send(client, v.channelId, card) : null;
    // A channel the bot can't post in: give up on the card but keep the vote, so it still closes.
    await prisma.mintedVote.update({ where: { id: v.id }, data: { messageId: msg?.id ?? "unposted" } });
  }
  for (const v of await finishMintedVotes()) {
    const card = await voteCard(v.id);
    if (card) await edit(client, v.channelId, v.messageId === "unposted" ? null : v.messageId, card);
  }
  for (const { race, results, currency } of await finishDueRaces()) {
    const lines = results.slice(0, 10).map((r, n) => `**${place(n)}** <@${r.discordId}> (${r.gamertag}) · ${r.kills} kills${r.prize && currency ? ` · ${currency.emoji} ${formatAmount(r.prize)} ${currency.name}` : ""}`);
    await edit(client, race.channelId, race.messageId, { components: [] });
    await send(client, race.channelId, { embeds: [embed().setTitle(`${iconText("top")}Kill race results`).setDescription(lines.length ? lines.join("\n") : "Nobody got a kill this time.")], allowedMentions: { parse: [] } });
  }
  for (const race of await startDueRaces()) {
    const card = await raceCard(race.id);
    const msg = card ? await send(client, race.channelId, card) : null;
    if (msg) await prisma.killRace.update({ where: { id: race.id }, data: { messageId: msg.id } });
  }
}

export function startEconomyLoops(client: Client) {
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await tick(client);
    } catch (e) {
      console.error("minted votes / kill race:", e);
    } finally {
      running = false;
    }
  }, 60_000);
}

/** kb:mv:y|n:<voteId> */
export async function handleMintedVoteButton(i: ButtonInteraction, parts: string[]) {
  try {
    const t = await castMintedVote(parts[2]!, i.guildId!, i.user.id, parts[1] === "y");
    await i.reply({ embeds: [embed().setDescription(`${iconText("check")}You voted **${parts[1] === "y" ? "Yes" : "No"}**. Now ${t.yes} yes, ${t.no} no.`)], ...PRIVATE });
    const card = await voteCard(parts[2]!);
    if (card) await i.message.edit(card).catch(() => {});
  } catch (err) {
    await replyError(i, err);
  }
}

/** kb:kr:join|top:<raceId> */
export async function handleKillRaceButton(i: ButtonInteraction, parts: string[]) {
  try {
    const raceId = parts[2]!;
    if (parts[1] === "join") {
      const r = await joinRace(raceId, i.guildId!, i.user.id);
      await i.reply({ embeds: [embed().setDescription(r.joined ? `${iconText("check")}You're in as **${r.gamertag}**. Every PvP kill from now counts.` : `You're already in as **${r.gamertag}**.`)], ...PRIVATE });
      if (r.joined) {
        const card = await raceCard(raceId);
        if (card) await i.message.edit(card).catch(() => {});
      }
      return;
    }
    const top = (await raceStandings(raceId)).slice(0, 10);
    const mine = top.findIndex((s) => s.discordId === i.user.id);
    const lines = top.map((s, n) => `**${n + 1}.** ${s.gamertag} · ${s.kills} kills`);
    await i.reply({ embeds: [embed().setTitle("Kill race standings").setDescription((lines.length ? lines.join("\n") : "Nobody has joined yet.") + (mine >= 0 ? `\n\nYou're #${mine + 1}.` : ""))], ...PRIVATE });
  } catch (err) {
    await replyError(i, err);
  }
}
