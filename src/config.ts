// config.ts
// All bot configuration lives here.
// You should not need to touch any other file just to tweak behaviour
// like adding a new model, changing the category name, or adjusting history length.

import { ModelDefinition } from "./types";

// The name of the Discord category that will be created to house all AI chat channels.
export const AI_CATEGORY_NAME = "AI Chats";

// The name of the hub channel where users go to create new chats.
export const HUB_CHANNEL_NAME = "new-chat";

// How many Discord messages to pull back per channel when building AI context.
// Higher = longer memory, but also more tokens sent to the AI on every message.
export const MAX_HISTORY_MESSAGES = 30;

// The model key used when a user runs /newchat without specifying a model.
export const DEFAULT_MODEL = "claude-sonnet";

// Path to the AGENT.md file that contains the bot's behaviour instructions.
// The bot reads this file on every AI request so you can edit it without restarting.
// The path is relative to the project root (where package.json lives).
export const AGENT_FILE_PATH = "AGENT.md";

// All available AI models.
// To add a new model:
//   1. Add a new entry here with a unique key
//   2. Set provider, id, costs, and context window size
//   3. The slash command choices are built from this automatically
//
// Token costs are in USD cents per 1000 tokens (so 0.3 = $0.003 per 1k tokens).
// Pricing pages:
//   Anthropic: https://www.anthropic.com/pricing
//   OpenAI:    https://openai.com/api/pricing
export const MODELS: Record<string, ModelDefinition> = {
  "claude-sonnet": {
    label: "Claude Sonnet 4",
    provider: "anthropic",
    id: "claude-sonnet-4-5",
    inputCostPer1kTokens: 0.3,
    outputCostPer1kTokens: 1.5,
    contextWindowTokens: 200000,
  },
  "claude-haiku": {
    label: "Claude Haiku",
    provider: "anthropic",
    id: "claude-haiku-4-5-20251001",
    inputCostPer1kTokens: 0.08,
    outputCostPer1kTokens: 0.4,
    contextWindowTokens: 200000,
  },
  "gpt-4o": {
    label: "GPT-4o",
    provider: "openai",
    id: "gpt-4o",
    inputCostPer1kTokens: 0.25,
    outputCostPer1kTokens: 1.0,
    contextWindowTokens: 128000,
  },
  "gpt-4o-mini": {
    label: "GPT-4o Mini",
    provider: "openai",
    id: "gpt-4o-mini",
    inputCostPer1kTokens: 0.015,
    outputCostPer1kTokens: 0.06,
    contextWindowTokens: 128000,
  },
};

// limit is 2000.
export const DISCORD_MESSAGE_MAX_LENGTH = 1900;