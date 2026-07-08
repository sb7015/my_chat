'use client';

import Dexie, { liveQuery, type Table } from 'dexie';
import { useEffect, useState } from 'react';
import type { Chat, Message, UsageRecord } from './types';

class MyChatDB extends Dexie {
  chats!: Table<Chat, string>;
  messages!: Table<Message, string>;
  usage!: Table<UsageRecord, string>;

  constructor() {
    super('mychat');
    this.version(1).stores({
      chats: 'id, updatedAt',
      messages: 'id, chatId, [chatId+order]',
      usage: 'id, chatId, day, ts, model',
    });
  }
}

let _db: MyChatDB | null = null;

/** Lazy singleton — only ever constructed in the browser. */
export function db(): MyChatDB {
  if (!_db) _db = new MyChatDB();
  return _db;
}

export function uid(): string {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** Minimal replacement for dexie-react-hooks' useLiveQuery (avoids peer-dep issues). */
export function useLive<T>(fn: () => Promise<T> | T, deps: unknown[], initial: T): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const sub = liveQuery(fn).subscribe({
      next: (v) => setValue(v as T),
      error: (e) => console.error('liveQuery error', e),
    });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

export function localDay(ts?: number): string {
  const d = ts ? new Date(ts) : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function addUsage(
  chatId: string,
  model: string,
  input: number,
  output: number,
  kind: 'chat' | 'summary'
): Promise<void> {
  await db().usage.add({
    id: uid(),
    chatId,
    model,
    input: Math.max(0, Math.round(input)),
    output: Math.max(0, Math.round(output)),
    ts: Date.now(),
    day: localDay(),
    kind,
  });
}
