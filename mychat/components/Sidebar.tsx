'use client';

import {
  BarChart3,
  FileInput,
  MessageSquare,
  Plus,
  Search,
  Settings as SettingsIcon,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { db, useLive } from '@/lib/db';
import type { Chat, Effort, Settings } from '@/lib/types';

interface Props {
  view: 'chat' | 'usage';
  chatId: string | null;
  settings: Settings;
  busy: boolean;
  onNewChat: () => void;
  onSelectChat: (id: string) => void;
  onDeleteChat: (id: string) => void;
  onShowUsage: () => void;
  onModelChange: (model: string) => void;
  onEffortChange: (effort: Effort) => void;
  onOpenSettings: () => void;
  onSummarizeChat: (id: string) => void;
}

interface SearchHit {
  chat: Chat;
  snippet: string;
}

const MAX_RESULTS = 20;

export default function Sidebar(props: Props) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const chats = useLive<Chat[]>(
    () => db().chats.orderBy('updatedAt').reverse().limit(100).toArray(),
    [],
    []
  );

  const results = useLive<SearchHit[] | null>(
    async () => {
      if (!q) return null;
      const byChat = new Map<string, string>(); // chatId -> snippet
      const msgs = await db()
        .messages.filter((m) => m.content.toLowerCase().includes(q))
        .limit(400)
        .toArray();
      for (const m of msgs) {
        if (byChat.has(m.chatId)) continue;
        const i = m.content.toLowerCase().indexOf(q);
        const start = Math.max(0, i - 30);
        byChat.set(
          m.chatId,
          (start > 0 ? '…' : '') + m.content.slice(start, i + q.length + 50).replace(/\s+/g, ' ')
        );
      }
      const titleChats = await db()
        .chats.filter((c) => c.title.toLowerCase().includes(q))
        .toArray();
      for (const c of titleChats) if (!byChat.has(c.id)) byChat.set(c.id, '');
      const allChats = await db().chats.bulkGet(Array.from(byChat.keys()));
      const hits: SearchHit[] = [];
      for (const c of allChats) {
        if (c) hits.push({ chat: c, snippet: byChat.get(c.id) || '' });
      }
      hits.sort((a, b) => b.chat.updatedAt - a.chat.updatedAt);
      return hits.slice(0, MAX_RESULTS);
    },
    [q],
    null
  );

  const hasModels = props.settings.models.length > 0;

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-line bg-panel">
      <div className="px-4 pb-2 pt-4">
        <div className="font-serif text-lg font-semibold tracking-tight">MyChat</div>
      </div>

      <div className="px-3">
        <button
          onClick={props.onNewChat}
          className="flex w-full items-center gap-2 rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink transition-colors hover:border-clay hover:text-clay"
        >
          <Plus size={16} /> New chat
        </button>
      </div>

      <div className="mt-3 px-3">
        <div className="flex items-center gap-2 rounded-lg border border-line bg-paper px-2.5 py-1.5 focus-within:border-clay">
          <Search size={14} className="shrink-0 text-soft" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats…"
            className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-soft"
          />
          {query && (
            <button aria-label="Clear search" onClick={() => setQuery('')} className="text-soft hover:text-ink">
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 flex-1 overflow-y-auto px-3">
        {q ? (
          <>
            <div className="px-1 pb-1 text-[11px] font-medium uppercase tracking-wide text-soft">
              Results
            </div>
            {results === null && <div className="px-1 py-2 text-xs text-soft">Searching…</div>}
            {results !== null && results.length === 0 && (
              <div className="px-1 py-2 text-xs text-soft">No matches</div>
            )}
            {(results || []).map(({ chat: c, snippet }) => (
              <div
                key={c.id}
                className="group mb-1 cursor-pointer rounded-lg px-2 py-1.5 hover:bg-paper/70"
                onClick={() => {
                  props.onSelectChat(c.id);
                  setQuery('');
                }}
                title={c.title}
              >
                <div className="flex items-center gap-2">
                  <MessageSquare size={14} className="shrink-0 text-soft" />
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{c.title || 'Untitled'}</span>
                  <button
                    aria-label="Summarize into current chat"
                    title="Summarize into current chat"
                    className="hidden shrink-0 text-soft hover:text-clay group-hover:block"
                    onClick={(e) => {
                      e.stopPropagation();
                      setQuery('');
                      props.onSummarizeChat(c.id);
                    }}
                  >
                    <FileInput size={14} />
                  </button>
                </div>
                {snippet && <div className="mt-0.5 truncate pl-6 text-[11px] text-soft">{snippet}</div>}
              </div>
            ))}
          </>
        ) : (
          <>
        <div className="px-1 pb-1 text-[11px] font-medium uppercase tracking-wide text-soft">
          Recents
        </div>
        {chats.length === 0 && (
          <div className="px-1 py-2 text-xs text-soft">No chats yet</div>
        )}
        {chats.map((c) => {
          const active = props.view === 'chat' && c.id === props.chatId;
          return (
            <div
              key={c.id}
              className={`group mb-0.5 flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${
                active ? 'bg-paper text-ink' : 'text-ink/80 hover:bg-paper/70'
              }`}
              onClick={() => props.onSelectChat(c.id)}
              title={c.title}
            >
              <MessageSquare size={14} className="shrink-0 text-soft" />
              <span className="min-w-0 flex-1 truncate">{c.title || 'Untitled'}</span>
              <button
                aria-label="Delete chat"
                className="hidden shrink-0 text-soft hover:text-red-700 group-hover:block"
                onClick={(e) => {
                  e.stopPropagation();
                  props.onDeleteChat(c.id);
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          );
        })}
          </>
        )}
      </div>

      <div className="border-t border-line px-3 py-3">
        <button
          onClick={props.onShowUsage}
          className={`mb-3 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${
            props.view === 'usage'
              ? 'bg-clay/10 font-medium text-clay'
              : 'text-ink/80 hover:bg-paper/70'
          }`}
        >
          <BarChart3 size={15} /> Usage
        </button>

        <div className="mb-1 px-1 text-[11px] font-medium uppercase tracking-wide text-soft">
          Model
        </div>
        {hasModels ? (
          <select
            className="w-full rounded-lg border border-line bg-paper px-2 py-1.5 text-sm text-ink outline-none focus:border-clay"
            value={props.settings.model}
            disabled={props.busy}
            onChange={(e) => props.onModelChange(e.target.value)}
          >
            {!props.settings.model && <option value="">Select a model…</option>}
            {props.settings.models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        ) : (
          <button
            onClick={props.onOpenSettings}
            className="w-full rounded-lg border border-dashed border-line px-2 py-1.5 text-left text-xs text-soft hover:border-clay hover:text-clay"
          >
            Add an API key to load models
          </button>
        )}

        <div className="mb-1 mt-2 px-1 text-[11px] font-medium uppercase tracking-wide text-soft">
          Effort
        </div>
        <select
          className="w-full rounded-lg border border-line bg-paper px-2 py-1.5 text-sm text-ink outline-none focus:border-clay"
          value={props.settings.effort || 'standard'}
          disabled={props.busy}
          onChange={(e) => props.onEffortChange(e.target.value as Effort)}
        >
          <option value="standard">Standard</option>
          <option value="medium">Medium — thinking</option>
          <option value="high">High — deep thinking</option>
        </select>

        <button
          onClick={props.onOpenSettings}
          className="mt-3 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-ink/80 hover:bg-paper/70"
        >
          <SettingsIcon size={15} /> Settings · API key
        </button>
      </div>
    </aside>
  );
}
