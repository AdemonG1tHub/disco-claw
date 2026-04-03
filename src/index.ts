// index.ts
// Entry point for the bot. Creates the Discord client, registers event listeners,
// and handles all slash commands.
//
// File overview:
//   index.ts        — you are here, Discord events and command logic
//   config.ts       — all tuneable settings (models, names, limits)
//   types.ts        — shared TypeScript interfaces
//   ai.ts           — AI provider calls (Anthropic, OpenAI) + AGENT.md loading
//   commands.ts     — slash command definitions and Discord registration
//   sessionStore.ts — reading and writing chat sessions to disk
//   utils.ts        — helpers (history builder, topic formatter, etc.)
//   AGENT.md        — edit this to change how the AI behaves (no restart needed)

import "dotenv/config";
import {
  ChannelType,
  Client,
  EmbedBuilder,
  GatewayIntentBits,
  Guild,
  PermissionFlagsBits,
  TextChannel,
} from "discord.js";

import { DEFAULT_MODEL, HUB_CHANNEL_NAME, MAX_HISTORY_MESSAGES, MODELS } from "./config.js";
import { registerCommandsForGuild } from "./commands.js";
import { askAI } from "./ai.js";
import {
  addTokenUsage,
  createSession,
  deleteSession,
  getSession,
  hasSession,
  loadSessions,
  updateSession,
} from "./sessionStore.js";
import {
  buildChannelTopic,
  buildConversationHistory,
  buildHubEmbed,
  getOrCreateAiCategory,
  sanitiseChannelName,
  splitIntoDiscordMessages,
} from "./utils.js";

const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
if (!DISCORD_TOKEN) {
  console.error("[Fatal] DISCORD_TOKEN is not set in your .env file. The bot cannot start.");
  process.exit(1);
}

// Create the Discord client.
// Intents tell Discord which events we want to receive.
// MessageContent is a privileged intent — you must enable it in the
// Discord Developer Portal under your bot's settings page.
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});


// STARTUP
// Load saved sessions from disk and set up any guilds the bot is already in.
client.once("ready", async () => {
  if (!client.user) return;
  console.log(`[Bot] Logged in as ${client.user.tag}`);
  loadSessions();

  for (const guild of client.guilds.cache.values()) {
    await setupGuild(guild);
  }
});

// NEW GUILD
// Runs setup whenever the bot is added to a new server.
client.on("guildCreate", async (guild) => {
  console.log(`[Bot] Joined new guild: ${guild.name}`);
  await setupGuild(guild);
});

// Sets up the bot in a guild — registers commands and creates the hub channel if needed.
async function setupGuild(guild: Guild): Promise<void> {
  await registerCommandsForGuild(guild.id);

  const existingHub = guild.channels.cache.find(
    (ch) => ch.name === HUB_CHANNEL_NAME && ch.type === ChannelType.GuildText
  );

  if (!existingHub) {
    const category = await getOrCreateAiCategory(guild);
    const hub = await guild.channels.create({
      name: HUB_CHANNEL_NAME,
      type: ChannelType.GuildText,
      parent: category.id,
      topic: "Use /newchat here to start a new AI conversation",
    });
    await hub.send({ embeds: [buildHubEmbed()] });
    console.log(`[Setup] Created #${HUB_CHANNEL_NAME} in "${guild.name}"`);
  }
}


// SLASH COMMANDS
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  const { commandName, guild, channel, user } = interaction;

  if (!guild || !channel) {
    await interaction.reply({ content: "This command can only be used inside a server.", ephemeral: true });
    return;
  }


  // /newchat
  // Creates a new private AI chat channel under the AI Chats category.
  if (commandName === "newchat") {
    await interaction.deferReply({ ephemeral: true });

    const modelKey = interaction.options.getString("model") ?? DEFAULT_MODEL;
    const customName = interaction.options.getString("name");
    const model = MODELS[modelKey];

    if (!model) {
      await interaction.editReply("That model is not recognised. Check /newchat for available options.");
      return;
    }

    if (model.provider === "anthropic" && !process.env.ANTHROPIC_API_KEY) {
      await interaction.editReply("Anthropic API key is not configured on this bot.");
      return;
    }
    if (model.provider === "openai" && !process.env.OPENAI_API_KEY) {
      await interaction.editReply("OpenAI API key is not configured on this bot.");
      return;
    }

    const category = await getOrCreateAiCategory(guild);

    const channelName = customName
      ? sanitiseChannelName(customName)
      : `chat-${sanitiseChannelName(user.username).slice(0, 10)}-${Date.now().toString(36).slice(-4)}`;

    // New session starts with zero token usage
    const initialSession = {
      model: modelKey,
      ownerId: user.id,
      createdAt: new Date().toISOString(),
      usage: { inputTokens: 0, outputTokens: 0 },
    };

    const newChannel = await guild.channels.create({
      name: channelName,
      type: ChannelType.GuildText,
      parent: category.id,
      // The topic shows live usage stats — updated after every AI response
      topic: buildChannelTopic(initialSession, user.tag),
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
        { id: client.user!.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
      ],
    });

    createSession(newChannel.id, initialSession);

    const welcomeEmbed = new EmbedBuilder()
      .setTitle(`New Chat — ${model.label}`)
      .setDescription(
        "Your private AI chat is ready. Type your first message below.\n\n" +
        "The full channel history is used as context on every message, so the AI remembers everything discussed here.\n\n" +
        "Token usage and estimated cost update automatically in the channel topic after each response."
      )
      .addFields(
        { name: "Model", value: model.label, inline: true },
        { name: "Context Window", value: `${(model.contextWindowTokens / 1000).toFixed(0)}k tokens`, inline: true },
        { name: "Est. Cost", value: `~${model.outputCostPer1kTokens}¢ per 1k output tokens`, inline: true }
      )
      .setColor(0x57f287)
      .setFooter({ text: "Use /model to switch models  •  /clear to reset  •  /close to delete" });

    await newChannel.send({ embeds: [welcomeEmbed] });
    await interaction.editReply(`Your chat is ready: ${newChannel}`);
    return;
  }


  // /model
  // Switches the AI model without losing conversation history.
  if (commandName === "model") {
    const session = getSession(channel.id);
    if (!session) {
      await interaction.reply({ content: "This is not an AI chat channel.", ephemeral: true });
      return;
    }

    const modelKey = interaction.options.getString("model", true);
    const model = MODELS[modelKey];

    if (model.provider === "anthropic" && !process.env.ANTHROPIC_API_KEY) {
      await interaction.reply({ content: "Anthropic API key is not configured.", ephemeral: true });
      return;
    }
    if (model.provider === "openai" && !process.env.OPENAI_API_KEY) {
      await interaction.reply({ content: "OpenAI API key is not configured.", ephemeral: true });
      return;
    }

    const previousModelLabel = MODELS[session.model]?.label ?? session.model;
    updateSession(channel.id, { model: modelKey });

    // Fetch the owner's tag to rebuild the topic correctly
    const owner = await guild.members.fetch(session.ownerId).catch(() => null);
    const ownerTag = owner?.user.tag ?? `<@${session.ownerId}>`;

    const updatedSession = getSession(channel.id)!;
    const textChannel = channel as TextChannel;
    await textChannel.setTopic(buildChannelTopic(updatedSession, ownerTag));

    const embed = new EmbedBuilder()
      .setDescription(
        `Model switched from **${previousModelLabel}** to **${model.label}**.\n` +
        `Existing conversation history carries over to the new model.`
      )
      .setColor(0xfee75c);

    await interaction.reply({ embeds: [embed] });
    return;
  }


  // /clear
  // Deletes all messages and resets token usage for a fresh start.
  if (commandName === "clear") {
    if (!hasSession(channel.id)) {
      await interaction.reply({ content: "This is not an AI chat channel.", ephemeral: true });
      return;
    }

    await interaction.deferReply();

    const textChannel = channel as TextChannel;
    let totalDeleted = 0;

    // Discord's bulkDelete only works on messages younger than 14 days.
    // We loop in batches of 100 until there is nothing left.
    let batch;
    do {
      batch = await textChannel.messages.fetch({ limit: 100 });
      if (batch.size === 0) break;
      await textChannel.bulkDelete(batch, true);
      totalDeleted += batch.size;
    } while (batch.size >= 2);

    // Reset the token counter since the conversation is starting over
    updateSession(channel.id, { usage: { inputTokens: 0, outputTokens: 0 } });

    const session = getSession(channel.id)!;
    const owner = await guild.members.fetch(session.ownerId).catch(() => null);
    const ownerTag = owner?.user.tag ?? `<@${session.ownerId}>`;
    await textChannel.setTopic(buildChannelTopic(session, ownerTag));

    const model = MODELS[session.model];
    const embed = new EmbedBuilder()
      .setTitle("History Cleared")
      .setDescription(`${totalDeleted} message(s) deleted. Starting fresh on **${model?.label ?? session.model}**.`)
      .setColor(0xed4245);

    await interaction.editReply({ embeds: [embed] });
    return;
  }


  // /close
  // Removes the session and deletes the channel.
  if (commandName === "close") {
    if (!hasSession(channel.id)) {
      await interaction.reply({ content: "This is not an AI chat channel.", ephemeral: true });
      return;
    }

    await interaction.reply("Closing this chat in 3 seconds...");
    deleteSession(channel.id);

    setTimeout(async () => {
      try {
        await channel.delete("Closed via /close");
      } catch {
        console.warn(`[Close] Could not delete channel ${channel.id}, may already be gone.`);
      }
    }, 3000);

    return;
  }


  // /info
  // Shows session details including token usage and estimated cost so far.
  if (commandName === "info") {
    const session = getSession(channel.id);
    if (!session) {
      await interaction.reply({ content: "This is not an AI chat channel.", ephemeral: true });
      return;
    }

    const model = MODELS[session.model];
    const createdTimestamp = Math.floor(new Date(session.createdAt).getTime() / 1000);

    const totalTokens = session.usage.inputTokens + session.usage.outputTokens;
    const inputCost = (session.usage.inputTokens / 1000) * (model?.inputCostPer1kTokens ?? 0);
    const outputCost = (session.usage.outputTokens / 1000) * (model?.outputCostPer1kTokens ?? 0);
    const totalCostCents = inputCost + outputCost;
    const costDisplay =
      totalCostCents < 10
        ? `${totalCostCents.toFixed(4)}¢`
        : `$${(totalCostCents / 100).toFixed(5)}`;

    const contextUsed = model?.contextWindowTokens
      ? `${totalTokens.toLocaleString()} / ${model.contextWindowTokens.toLocaleString()} tokens (${Math.round((totalTokens / model.contextWindowTokens) * 100)}%)`
      : `${totalTokens.toLocaleString()} tokens`;

    const embed = new EmbedBuilder()
      .setTitle("Chat Session Info")
      .addFields(
        { name: "Model", value: model?.label ?? session.model, inline: true },
        { name: "Owner", value: `<@${session.ownerId}>`, inline: true },
        { name: "Created", value: `<t:${createdTimestamp}:R>`, inline: true },
        { name: "Input Tokens", value: session.usage.inputTokens.toLocaleString(), inline: true },
        { name: "Output Tokens", value: session.usage.outputTokens.toLocaleString(), inline: true },
        { name: "Est. Cost This Session", value: costDisplay, inline: true },
        { name: "Context Used", value: contextUsed },
      )
      .setColor(0x5865f2)
      .setFooter({ text: "Cost is an estimate based on token counts and published pricing" });

    await interaction.reply({ embeds: [embed], ephemeral: true });
    return;
  }
});


// MESSAGE HANDLER
// When a message is sent in an AI chat channel, fetch the history,
// send it to the AI, post the response, then update the channel topic with new usage.
client.on("messageCreate", async (message) => {
  if (message.author.bot) return;
  if (!message.guild) return;

  const session = getSession(message.channel.id);
  if (!session) return;

  const textChannel = message.channel as TextChannel;
  await textChannel.sendTyping();

  try {
    const history = await buildConversationHistory(textChannel, client.user!.id, MAX_HISTORY_MESSAGES);
    const aiResponse = await askAI(session.model, history);

    // Post the response (split into chunks if over Discord's limit)
    const chunks = splitIntoDiscordMessages(aiResponse.text);
    for (const chunk of chunks) {
      await textChannel.send(chunk);
    }

    // Add this request's token counts to the session running total
    addTokenUsage(message.channel.id, aiResponse.inputTokens, aiResponse.outputTokens);

    // Update the channel topic so usage stats are always visible without running /info
    const updatedSession = getSession(message.channel.id)!;
    const owner = await message.guild.members.fetch(updatedSession.ownerId).catch(() => null);
    const ownerTag = owner?.user.tag ?? `<@${updatedSession.ownerId}>`;

    // setTopic is rate limited by Discord — we catch errors here so a rate limit
    // does not interrupt the bot. The next message will update it again.
    await textChannel.setTopic(buildChannelTopic(updatedSession, ownerTag)).catch(() => {
      console.warn(`[Topic] Rate limited when updating topic for channel ${message.channel.id}`);
    });

  } catch (err) {
    console.error("[AI Error]", err);
    const errorEmbed = new EmbedBuilder()
      .setDescription(`**Error:** ${(err as Error).message}`)
      .setColor(0xed4245);
    await textChannel.send({ embeds: [errorEmbed] });
  }
});


client.login(DISCORD_TOKEN);