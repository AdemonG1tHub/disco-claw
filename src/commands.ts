// commands.ts
// Defines every slash command the bot registers with Discord.
// Discord requires commands to be registered before they show up in the UI.
// Registration is done per-guild (server) so changes appear instantly
// rather than taking up to an hour with global registration.
//
// To add a new command:
//   1. Add a new SlashCommandBuilder entry to the commands array here
//   2. Add a matching handler block in the interactionCreate event in index.ts

import { REST, Routes, SlashCommandBuilder } from "discord.js";
import { MODELS } from "./config.js";

// Build the list of model choices from config so we do not have to keep them in sync manually.
// This feeds directly into the slash command option choices shown in Discord.
const modelChoices = Object.entries(MODELS).map(([value, { label }]) => ({
  name: label,
  value,
}));

// All slash commands the bot supports.
// Each command is defined using Discord.js's SlashCommandBuilder which handles
// the formatting Discord's API requires.
export const commands = [
  // Creates a new private AI chat channel for the user
  new SlashCommandBuilder()
    .setName("newchat")
    .setDescription("Create a new AI chat channel")
    .addStringOption((opt) =>
      opt
        .setName("model")
        .setDescription("Which AI model to use (defaults to Claude Sonnet)")
        .addChoices(...modelChoices)
    )
    .addStringOption((opt) =>
      opt
        .setName("name")
        .setDescription("Optional custom name for the channel (letters and numbers only)")
    ),

  // Switches the AI model being used in the current chat channel
  new SlashCommandBuilder()
    .setName("model")
    .setDescription("Switch the AI model in this chat channel")
    .addStringOption((opt) =>
      opt
        .setName("model")
        .setDescription("The model to switch to")
        .setRequired(true)
        .addChoices(...modelChoices)
    ),

  // Deletes all messages in the channel, giving the AI a clean slate
  new SlashCommandBuilder()
    .setName("clear")
    .setDescription("Clear this chat history and start fresh"),

  // Deletes the channel entirely
  new SlashCommandBuilder()
    .setName("close")
    .setDescription("Close and delete this AI chat channel"),

  // Displays session metadata like model, owner, and creation time
  new SlashCommandBuilder()
    .setName("info")
    .setDescription("Show info about this chat session"),
];

// Registers all commands with Discord for a specific guild (server).
// This is called on startup for every guild the bot is in,
// and also whenever the bot joins a new guild.
//
// Note: if you add a new command, existing users will not see it until
// this function runs again (i.e. the bot restarts or rejoins the guild).
export async function registerCommandsForGuild(guildId: string): Promise<void> {
  const token = process.env.DISCORD_TOKEN;
  const clientId = process.env.CLIENT_ID;

  if (!token || !clientId) {
    throw new Error(
      "DISCORD_TOKEN and CLIENT_ID must be set in your .env file before commands can be registered."
    );
  }

  const rest = new REST({ version: "10" }).setToken(token);

  await rest.put(Routes.applicationGuildCommands(clientId, guildId), {
    body: commands.map((cmd) => cmd.toJSON()),
  });

  console.log(`[Commands] Registered ${commands.length} command(s) for guild ${guildId}`);
}