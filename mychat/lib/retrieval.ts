'use client';

import { db } from './db';
import type { Chat } from './types';

const INTENT =
  /\b(find|search|open|show|get|read|which|where|what)\b[\s\S]*\b(chat|chats|conversation|conversations|discussion|discussed|talked|history)\b|\b(previous|earlier|last|past|old)\b[\s\S]*\b(chat|conversation|discussion|session)\b|\bwe (discussed|talked about)\b|\bi (asked|discussed|talked) (you )?(about|regarding)\b/i;

export function detectHistoryIntent(text: string): boolean {
  return INTENT.test(text);
}

const STOP = new Set([
  'find', 'the', 'chat', 'chats', 'where', 'discussed', 'about', 'and', 'was', 'were',
  'conversation', 'conversations', 'discussion', 'previous', 'earlier', 'last', 'past',
  'search', 'talked', 'you', 'that', 'this', 'open', 'show', 'get', 'read', 'which',
  'what', 'when', 'history', 'session', 'please', 'can', 'could', 'did', 'have', 'had',
  'asked', 'regarding', 'with', 'from', 'for', 'told', 'said', 'want', 'need', 'old',
]);

export function extractKeywords(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !STOP.has(w))
    )
  ).slice(0, 6);
}

export interface HistoryHit {
  chat: Chat;
  score: number;
  snippet: string;
}

export async function searchHistory(
  keywords: string[],
  excludeChatId: string | null
): Promise<HistoryHit[]> {
  if (!keywords.length) return [];
  const msgs = await db().messages.toArray();
  const byChat = new Map<string, { score: number; snippet: string }>();
  for (const m of msgs) {
    if (m.chatId === excludeChatId) continue;
    const lc = m.content.toLowerCase();
    let score = 0;
    let firstIdx = -1;
    for (const k of keywords) {
      const i = lc.indexOf(k);
      if (i >= 0) {
        score++;
        if (firstIdx < 0) firstIdx = i;
      }
    }
    if (score > 0) {
      const cur = byChat.get(m.chatId);
      const snippet = m.content
        .slice(Math.max(0, firstIdx - 40), firstIdx + 120)
        .replace(/\s+/g, ' ');
      if (cur) {
        cur.score += score;
      } else {
        byChat.set(m.chatId, { score, snippet });
      }
    }
  }
  const hits: HistoryHit[] = [];
  for (const [id, v] of byChat) {
    const chat = await db().chats.get(id);
    if (chat) hits.push({ chat, score: v.score, snippet: v.snippet });
  }
  hits.sort((a, b) => b.score - a.score || b.chat.updatedAt - a.chat.updatedAt);
  return hits.slice(0, 3);
}

const MAX_TRANSCRIPT = 6000;

export async function buildHistoryBlock(hits: HistoryHit[]): Promise<string> {
  if (!hits.length) {
    return '[The user asked about a past conversation, but no stored chats matched their keywords. Tell them nothing matched and ask for a more specific keyword. The sidebar search box is also available.]';
  }
  const best = hits[0];
  const msgs = await db().messages.where('chatId').equals(best.chat.id).sortBy('order');
  let transcript = '';
  for (const m of msgs) {
    const line = `${m.role.toUpperCase()}: ${m.content}\n`;
    if (transcript.length + line.length > MAX_TRANSCRIPT) {
      transcript += '…[transcript truncated]';
      break;
    }
    transcript += line;
  }
  const when = new Date(best.chat.updatedAt).toLocaleDateString();
  const others = hits
    .slice(1)
    .map(
      (h) =>
        `- "${h.chat.title}" (updated ${new Date(h.chat.updatedAt).toLocaleDateString()}): …${h.snippet}…`
    )
    .join('\n');
  return (
    `[Chat history retrieval: the user asked about a past conversation. Best matching stored chat: "${best.chat.title}" (updated ${when}). Answer using this transcript — summarize or quote as asked, and mention the chat title.]\n` +
    `TRANSCRIPT OF "${best.chat.title}":\n${transcript}` +
    (others ? `\n\nOther matching chats:\n${others}` : '')
  );
}
