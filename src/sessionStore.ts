// sessionStore.ts
// Manages all active chat sessions and persists them to a local JSON file.
// Sessions survive bot restarts because everything is written to disk after each change.
//
// Each session is keyed by its Discord channel ID.

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { ChatSession, TokenUsage } from "./types.js";

// Get __dirname in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Path to the JSON file where sessions are saved.
const SESSIONS_FILE = path.join(__dirname, "..", "sessions.json");

// In-memory store. All reads and writes go through the exported functions.
const sessions = new Map<string, ChatSession>();

// Reads sessions from disk into memory on startup.
export function loadSessions(): void {
  if (!fs.existsSync(SESSIONS_FILE)) {
    console.log("[Sessions] No saved sessions file found, starting fresh.");
    return;
  }

  try {
    const raw = fs.readFileSync(SESSIONS_FILE, "utf-8");
    const parsed: Record<string, ChatSession> = JSON.parse(raw);

    for (const [channelId, session] of Object.entries(parsed)) {
      // Migrate sessions saved before usage tracking was added
      if (!session.usage) {
        session.usage = { inputTokens: 0, outputTokens: 0 };
      }
      sessions.set(channelId, session);
    }

    console.log(`[Sessions] Loaded ${sessions.size} session(s) from disk.`);
  } catch (err) {
    console.error("[Sessions] Failed to load sessions file:", err);
  }
}

// Writes the current in-memory sessions to disk.
function saveSessions(): void {
  try {
    const data: Record<string, ChatSession> = {};
    for (const [channelId, session] of sessions.entries()) {
      data[channelId] = session;
    }
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify(data, null, 2), "utf-8");
  } catch (err) {
    console.error("[Sessions] Failed to save sessions:", err);
  }
}

export function getSession(channelId: string): ChatSession | undefined {
  return sessions.get(channelId);
}

export function createSession(channelId: string, session: ChatSession): void {
  sessions.set(channelId, session);
  saveSessions();
  console.log(`[Sessions] Created session for channel ${channelId} (model: ${session.model})`);
}

export function updateSession(channelId: string, updates: Partial<ChatSession>): void {
  const existing = sessions.get(channelId);
  if (!existing) {
    console.warn(`[Sessions] Tried to update non-existent session ${channelId}`);
    return;
  }
  sessions.set(channelId, { ...existing, ...updates });
  saveSessions();
}

// Adds token counts from a single AI response to the session's running total.
// Call this after every successful AI response.
export function addTokenUsage(channelId: string, inputTokens: number, outputTokens: number): void {
  const session = sessions.get(channelId);
  if (!session) return;

  session.usage.inputTokens += inputTokens;
  session.usage.outputTokens += outputTokens;
  saveSessions();
}

export function deleteSession(channelId: string): void {
  sessions.delete(channelId);
  saveSessions();
  console.log(`[Sessions] Deleted session for channel ${channelId}`);
}

export function hasSession(channelId: string): boolean {
  return sessions.has(channelId);
}