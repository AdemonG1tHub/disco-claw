// utils.ts
// Small helper functions used in multiple places across the bot.

import {
  CategoryChannel,
  ChannelType,
  EmbedBuilder,
  Guild,
  TextChannel,
} from "discord.js";
import { AI_CATEGORY_NAME, DISCORD_MESSAGE_MAX_LENGTH, MODELS } from "./config.js";
import { ChatSession, ConversationMessage } from "./types.js";

// Finds the AI Chats category in a guild, or creates it if it does not exist.
export async function getOrCreateAiCategory(guild: Guild): Promise<CategoryChannel> {
  const existing = guild.channels.cache.find(
    (ch) => ch.type === ChannelType.GuildCategory && ch.name === AI_CATEGORY_NAME
  ) as CategoryChannel | undefined;

  if (existing) return existing;

  const created = await guild.channels.create({
    name: AI_CATEGORY_NAME,
    type: ChannelType.GuildCategory,
  });

  console.log(`[Setup] Created category "${AI_CATEGORY_NAME}" in guild "${guild.name}"`);
  return created;
}

// Fetches the last N messages from a channel and converts them into
// the user/assistant format that AI providers expect.
//
// Messages are returned by Discord newest-first, so we reverse them
// to give the AI the correct chronological order.
// Bot embed-only messages (no text content) are skipped because the AI
// cannot do anything useful with them.
export async function buildConversationHistory(
  channel: TextChannel,
  botUserId: string,
  limit: number
): Promise<ConversationMessage[]> {
  const fetched = await channel.messages.fetch({ limit });
  const sorted = [...fetched.values()].reverse();

  const history: ConversationMessage[] = [];

  for (const msg of sorted) {
    if (msg.author.bot) {
      if (msg.author.id === botUserId && msg.content.trim().length > 0) {
        history.push({ role: "assistant", content: msg.content });
      }
      continue;
    }
    history.push({ role: "user", content: msg.content });
  }

  return history;
}

// Splits a string into chunks that fit within Discord's message length limit.
// Prefers splitting on newlines to avoid cutting mid-sentence.
export function splitIntoDiscordMessages(text: string): string[] {
  const chunks: string[] = [];
  let remaining = text;

  while (remaining.length > DISCORD_MESSAGE_MAX_LENGTH) {
    let splitAt = remaining.lastIndexOf("\n", DISCORD_MESSAGE_MAX_LENGTH);
    if (splitAt === -1) splitAt = DISCORD_MESSAGE_MAX_LENGTH;
    chunks.push(remaining.slice(0, splitAt));
    remaining = remaining.slice(splitAt).trimStart();
  }

  if (remaining.length > 0) chunks.push(remaining);
  return chunks;
}

// Converts user-provided channel name input into a Discord-safe format.
// Discord requires lowercase, no spaces, no special characters.
export function sanitiseChannelName(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 20);
}

// Formats the channel topic string shown at the top of every AI chat channel.
// Includes the model, owner, and a live token usage summary.
//
// Discord channel topics are capped at 1024 characters.
// We keep this short so the important info is always visible.
export function buildChannelTopic(session: ChatSession, ownerTag: string): string {
  const model = MODELS[session.model];
  const totalTokens = session.usage.inputTokens + session.usage.outputTokens;

  // Calculate approximate cost in cents based on the model's pricing
  const inputCost = (session.usage.inputTokens / 1000) * (model?.inputCostPer1kTokens ?? 0);
  const outputCost = (session.usage.outputTokens / 1000) * (model?.outputCostPer1kTokens ?? 0);
  const totalCostCents = inputCost + outputCost;

  // Format cost: show cents if under $0.10, otherwise show dollars
  const costDisplay =
    totalCostCents < 10
      ? `${totalCostCents.toFixed(3)}¢`
      : `$${(totalCostCents / 100).toFixed(4)}`;

  // Show tokens used vs the model's context window so you know how close you are to the limit
  const contextUsedPercent =
    model?.contextWindowTokens
      ? Math.round((totalTokens / model.contextWindowTokens) * 100)
      : 0;

  return (
    `Model: ${model?.label ?? session.model} | ` +
    `Tokens used: ${totalTokens.toLocaleString()} (${contextUsedPercent}% of context) | ` +
    `Est. cost: ${costDisplay} | ` +
    `Owner: ${ownerTag}`
  );
}

// Builds the welcome embed shown in the hub channel.
export function buildHubEmbed(): EmbedBuilder {
  const modelList = Object.entries(MODELS)
    .map(([key, def]) => {
      const inputCost = def.inputCostPer1kTokens;
      const outputCost = def.outputCostPer1kTokens;
      return `\`${key}\` — ${def.label} (in: ${inputCost}¢/1k · out: ${outputCost}¢/1k tokens)`;
    })
    .join("\n");

  return new EmbedBuilder()
    .setTitle("AI Chat Hub")
    .setDescription(
      "Use `/newchat` to start a new AI conversation in a private channel.\n\n" +
      "Each channel is a separate conversation thread. The full message history is sent " +
      "as context on every message — just like ChatGPT or Claude.ai.\n\n" +
      "Token usage and estimated cost are shown in each channel's topic bar."
    )
    .addFields(
      { name: "Available Models", value: modelList },
      {
        name: "Commands",
        value:
          "`/newchat [model] [name]` — Start a new chat\n" +
          "`/model <model>` — Switch the AI model mid-conversation\n" +
          "`/clear` — Delete all messages and start fresh\n" +
          "`/close` — Delete this chat channel\n" +
          "`/info` — Show session details and token usage",
      },
      {
        name: "API Keys and Costs",
        value:
          "This bot uses pay-per-use API keys (not subscriptions). " +
          "You are only charged for tokens used — roughly $0.001 to $0.003 per message depending on model. " +
          "New Anthropic accounts get $5 free credit.",
      }
    )
    .setColor(0x5865f2)
    .setFooter({ text: "Edit AGENT.md in the bot folder to change how the AI responds" });
}