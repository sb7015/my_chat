'use client';

import { ArrowUp, Globe, Loader2, Paperclip, Square, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { buildFileBlock, extractFile, type ExtractedFile } from '@/lib/extract';
import { db, useLive } from '@/lib/db';
import { SYSTEM_PROMPT } from '@/lib/prompt';
import { compactLimit, estimateMessages, fmtK } from '@/lib/tokens';
import type { Chat, DocSpec, Message } from '@/lib/types';
import MessageBubble from './MessageBubble';

interface Props {
  chatId: string | null;
  model: string;
  busy: boolean;
  streamingText: string | null;
  error: string | null;
  onSend: (text: string, webSearch: boolean) => void;
  onStop: () => void;
  onOpenArtifact: (spec: DocSpec) => void;
}

const SUGGESTIONS = [
  'Write a Word report on our project status',
  'Make a 5-slide deck about AI governance',
  'Create an Excel sheet comparing 3 options',
];

export default function ChatPane(props: Props) {
  const [input, setInput] = useState('');
  const [webSearch, setWebSearch] = useState(false);
  const [atts, setAtts] = useState<(ExtractedFile & { id: string; loading?: boolean })[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleFiles(list: FileList | null) {
    if (!list) return;
    for (const file of Array.from(list).slice(0, 10)) {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
      setAtts((a) => [...a, { id, name: file.name, text: '', loading: true }]);
      const result = await extractFile(file);
      setAtts((a) => a.map((x) => (x.id === id ? { ...result, id, loading: false } : x)));
    }
  }
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const chat = useLive<Chat | undefined>(
    () => (props.chatId ? db().chats.get(props.chatId) : Promise.resolve(undefined)),
    [props.chatId],
    undefined
  );
  const messages = useLive<Message[]>(
    () =>
      props.chatId
        ? db().messages.where('chatId').equals(props.chatId).sortBy('order')
        : Promise.resolve([]),
    [props.chatId],
    []
  );

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, props.streamingText]);

  const upto = chat?.summaryUpto ?? 0;
  const live = messages.filter((m) => m.order >= upto);
  const sysExtra = SYSTEM_PROMPT + (chat?.summary ? `\n${chat.summary}` : '');
  const est = estimateMessages(live, sysExtra);
  const limit = compactLimit(props.model || 'default');
  const pct = Math.min(100, Math.round((est / limit) * 100));

  function submit() {
    const text = input.trim();
    const ready = atts.filter((a) => !a.loading && !a.error && a.text);
    if ((!text && !ready.length) || props.busy || atts.some((a) => a.loading)) return;
    let content = text || 'Analyze the attached file(s).';
    if (ready.length) {
      content += '\n\n' + ready.map(buildFileBlock).join('\n\n');
    }
    setInput('');
    setAtts([]);
    if (taRef.current) taRef.current.style.height = 'auto';
    props.onSend(content, webSearch);
  }

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <header className="flex items-center justify-between border-b border-line px-5 py-3">
        <div className="min-w-0 truncate text-sm font-medium">
          {chat?.title || 'New chat'}
        </div>
        {props.chatId && (
          <div className="flex shrink-0 items-center gap-2 text-[11px] text-soft" title="Estimated context vs auto-compaction threshold">
            <span>
              {fmtK(est)} / {fmtK(limit)} ctx
            </span>
            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-panel">
              <div className="h-full bg-clay" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
      </header>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-5">
        <div className="mx-auto flex max-w-3xl flex-col gap-5">
          {!props.chatId && (
            <div className="mt-16 text-center">
              <div className="font-serif text-2xl text-ink">What can I help with?</div>
              <div className="mt-1 text-sm text-soft">
                Documents are generated in your browser — Word, PowerPoint, Excel, HTML.
              </div>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => props.onSend(s, false)}
                    className="rounded-full border border-line bg-paper px-3.5 py-1.5 text-xs text-ink/80 hover:border-clay hover:text-clay"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <MessageBubble
              key={m.id}
              role={m.role}
              content={m.content}
              onOpenArtifact={props.onOpenArtifact}
            />
          ))}

          {props.streamingText !== null && (
            <MessageBubble
              role="assistant"
              content={props.streamingText}
              streaming
              onOpenArtifact={props.onOpenArtifact}
            />
          )}

          {props.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {props.error}
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-line px-5 py-4">
        <div className="mx-auto max-w-3xl rounded-2xl border border-line bg-paper px-3 py-2 focus-within:border-clay">
          {atts.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5 border-b border-line pb-2">
              {atts.map((a) => (
                <span
                  key={a.id}
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] ${
                    a.error
                      ? 'border-red-200 bg-red-50 text-red-800'
                      : 'border-line bg-panel text-ink/80'
                  }`}
                  title={a.error || a.name}
                >
                  {a.loading ? (
                    <Loader2 size={11} className="animate-spin" />
                  ) : (
                    <Paperclip size={11} />
                  )}
                  <span className="max-w-[180px] truncate">{a.name}</span>
                  {!a.loading && !a.error && (
                    <span className="text-soft">{(a.text.length / 1000).toFixed(1)}k</span>
                  )}
                  {a.error && <span>failed</span>}
                  <button
                    aria-label="Remove attachment"
                    onClick={() => setAtts((x) => x.filter((y) => y.id !== a.id))}
                    className="text-soft hover:text-ink"
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="flex items-end gap-2">
          <textarea
            ref={taRef}
            rows={1}
            value={input}
            placeholder="Message…"
            className="max-h-40 flex-1 resize-none bg-transparent py-1.5 text-[15px] text-ink outline-none placeholder:text-soft"
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <input
            ref={fileRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            onClick={() => fileRef.current?.click()}
            aria-label="Attach files"
            title="Attach files (txt, code, csv, json, xlsx, docx, pdf, zip)"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-transparent text-soft transition-colors hover:text-ink"
          >
            <Paperclip size={16} />
          </button>
          <button
            onClick={() => setWebSearch((v) => !v)}
            aria-label="Toggle web search"
            title={webSearch ? 'Web search: on' : 'Web search: off'}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
              webSearch
                ? 'border-clay bg-clay/10 text-clay'
                : 'border-transparent text-soft hover:text-ink'
            }`}
          >
            <Globe size={16} />
          </button>
          {props.busy ? (
            <button
              onClick={props.onStop}
              aria-label="Stop"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink text-paper transition-colors hover:bg-black"
            >
              <Square size={14} fill="currentColor" />
            </button>
          ) : (
            <button
              onClick={submit}
              aria-label="Send"
              disabled={!input.trim() && !atts.some((a) => !a.loading && !a.error && !!a.text)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-clay text-white transition-colors hover:bg-claydark disabled:opacity-40"
            >
              <ArrowUp size={16} />
            </button>
          )}
          </div>
        </div>
        <div className="mx-auto mt-1.5 max-w-3xl text-center text-[11px] text-soft">
          Chats are stored only in this browser. Long conversations are auto-summarized to protect context.
        </div>
      </div>
    </div>
  );
}
