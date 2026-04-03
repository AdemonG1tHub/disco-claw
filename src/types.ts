// types.ts
// This file defines all the shared data shapes used across the bot.
// If you want to add new fields to a session or model, start here.

// Represents a single AI model the bot can use.
// To add a new model, add an entry to the MODELS object in config.ts
// and make sure it matches this shape.
export interface ModelDefinition {
  label: string;
  provider: "anthropic" | "openai";
  id: string;
  // Approximate cost per 1000 input tokens in USD cents.
  // Check: https://www.anthropic.com/pricing or https://openai.com/api/pricing
  inputCostPer1kTokens: number;
  // Approximate cost per 1000 output tokens in USD cents.
  outputCostPer1kTokens: number;
  // Max tokens this model supports in one request (input + output).
  // Used to show how much context the session has consumed.
  contextWindowTokens: number;
}

// Tracks cumulative token usage for a single chat session.
// Both Anthropic and OpenAI return token counts in their API responses.
export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

// Represents an active AI chat session tied to a Discord channel.
export interface ChatSession {
  model: string;
  ownerId: string;
  // ISO date string so it survives JSON serialization
  createdAt: string;
  // Running token totals updated after every AI response
  usage: TokenUsage;
}

// The shape of a single message in the AI conversation history.
// Both providers use "user" / "assistant" roles so this works for both.
export interface ConversationMessage {
  role: "user" | "assistant";
  content: string;
}

// Returned from askAI — the response text plus token counts from this request.
// The caller uses usage to update the session running total.
export interface AIResponse {
  text: string;
  inputTokens: number;
  outputTokens: number;
}