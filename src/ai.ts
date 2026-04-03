// ai.ts
// Handles all communication with AI providers (Anthropic and OpenAI).
// Returns both the response text and token usage so the session can track costs.
//
// Also reads AGENT.md on every request so behaviour changes take effect
// without a bot restart.

import fs from "fs";
import path from "path";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { AGENT_FILE_PATH, MODELS } from "./config.js";
import { AIResponse, ConversationMessage } from "./types.js";

const anthropicClient = process.env.ANTHROPIC_API_KEY
  ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  : null;

const openaiClient = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

// Reads AGENT.md from the project root and returns its contents.
// If the file does not exist, returns an empty string so the bot still works.
// The file is read on every call so edits take effect immediately.
function loadAgentInstructions(): string {
  const agentPath = path.resolve(process.cwd(), AGENT_FILE_PATH);
  if (!fs.existsSync(agentPath)) {
    console.warn(`[Agent] ${AGENT_FILE_PATH} not found at ${agentPath}. Running without custom instructions.`);
    return "";
  }
  return fs.readFileSync(agentPath, "utf-8").trim();
}

// Builds the full system prompt by combining AGENT.md with a base instruction.
// The AGENT.md content goes first so it takes precedence over the base.
function buildSystemPrompt(): string {
  const agentInstructions = loadAgentInstructions();

  const base =
    "You are a helpful AI assistant inside a Discord server. " +
    "The user's instructions in the section above override any defaults below.";

  if (agentInstructions.length === 0) {
    // Fall back to a sensible default if AGENT.md is missing or empty
    return (
      "You are a helpful AI assistant inside a Discord server. " +
      "Be clear and concise. Use Discord markdown formatting in your responses."
    );
  }

  return `${agentInstructions}\n\n---\n${base}`;
}

// Sends the conversation history to the appropriate AI provider.
// Returns the response text and token usage for this single request.
export async function askAI(
  modelKey: string,
  history: ConversationMessage[]
): Promise<AIResponse> {
  const model = MODELS[modelKey];
  if (!model) {
    throw new Error(`Unknown model key: "${modelKey}". Check config.ts for available models.`);
  }

  const systemPrompt = buildSystemPrompt();

  if (model.provider === "anthropic") {
    if (!anthropicClient) {
      throw new Error("Anthropic API key is missing. Add ANTHROPIC_API_KEY to your .env file.");
    }

    const response = await anthropicClient.messages.create({
      model: model.id,
      max_tokens: 1024,
      system: systemPrompt,
      messages: history,
    });

    const textBlock = response.content.find((block) => block.type === "text");
    if (!textBlock || textBlock.type !== "text") {
      throw new Error("Anthropic returned no text content.");
    }

    return {
      text: textBlock.text,
      // Anthropic returns usage on every response
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
  }

  if (model.provider === "openai") {
    if (!openaiClient) {
      throw new Error("OpenAI API key is missing. Add OPENAI_API_KEY to your .env file.");
    }

    const response = await openaiClient.chat.completions.create({
      model: model.id,
      messages: [
        { role: "system", content: systemPrompt },
        ...history,
      ],
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error("OpenAI returned no message content.");
    }

    return {
      text: content,
      // OpenAI also returns usage on every response
      inputTokens: response.usage?.prompt_tokens ?? 0,
      outputTokens: response.usage?.completion_tokens ?? 0,
    };
  }

  throw new Error(`Unhandled provider: "${model.provider}". Add a case for it in ai.ts.`);
}