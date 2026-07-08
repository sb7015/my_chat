'use client';

import { useMemo, useState } from 'react';
import { db, localDay, useLive } from '@/lib/db';
import { fmtK } from '@/lib/tokens';
import type { Chat, UsageRecord } from '@/lib/types';

type Tab = 'day' | 'chat' | 'model';

interface Agg {
  input: number;
  output: number;
  requests: number;
  lastTs: number;
}

function aggInto(map: Map<string, Agg>, key: string, r: UsageRecord) {
  const cur = map.get(key) || { input: 0, output: 0, requests: 0, lastTs: 0 };
  cur.input += r.input;
  cur.output += r.output;
  cur.requests += 1;
  cur.lastTs = Math.max(cur.lastTs, r.ts);
  map.set(key, cur);
}

export default function UsageView() {
  const [tab, setTab] = useState<Tab>('day');
  const usage = useLive<UsageRecord[]>(() => db().usage.orderBy('ts').reverse().toArray(), [], []);
  const chats = useLive<Chat[]>(() => db().chats.toArray(), [], []);

  const today = localDay();
  const todayAgg = useMemo(() => {
    let input = 0,
      output = 0,
      requests = 0;
    for (const r of usage) {
      if (r.day === today) {
        input += r.input;
        output += r.output;
        requests += 1;
      }
    }
    return { input, output, requests };
  }, [usage, today]);

  const titleOf = useMemo(() => {
    const m = new Map(chats.map((c) => [c.id, c.title]));
    return (id: string) => m.get(id) || '(deleted chat)';
  }, [chats]);

  const rows = useMemo(() => {
    const map = new Map<string, Agg>();
    for (const r of usage) {
      if (tab === 'day') aggInto(map, `${r.day}|${r.model}`, r);
      else if (tab === 'chat') aggInto(map, r.chatId, r);
      else aggInto(map, r.model, r);
    }
    const arr = Array.from(map.entries());
    if (tab === 'day') arr.sort((a, b) => (a[0] < b[0] ? 1 : -1));
    else if (tab === 'chat') arr.sort((a, b) => b[1].lastTs - a[1].lastTs);
    else arr.sort((a, b) => b[1].input + b[1].output - (a[1].input + a[1].output));
    return arr;
  }, [usage, tab]);

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <header className="border-b border-line px-5 py-3 text-sm font-medium">Usage</header>
      <div className="flex-1 overflow-y-auto px-5 py-4">
        <div className="mx-auto max-w-3xl">
          <div className="mb-5 grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-panel px-4 py-3">
              <div className="text-[11px] text-soft">Input today</div>
              <div className="text-2xl font-medium">{fmtK(todayAgg.input)}</div>
            </div>
            <div className="rounded-xl bg-panel px-4 py-3">
              <div className="text-[11px] text-soft">Output today</div>
              <div className="text-2xl font-medium">{fmtK(todayAgg.output)}</div>
            </div>
            <div className="rounded-xl bg-panel px-4 py-3">
              <div className="text-[11px] text-soft">Requests today</div>
              <div className="text-2xl font-medium">{todayAgg.requests}</div>
            </div>
          </div>

          <div className="mb-2 flex gap-1 border-b border-line">
            {(
              [
                ['day', 'By day'],
                ['chat', 'By chat'],
                ['model', 'By model'],
              ] as [Tab, string][]
            ).map(([t, label]) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 text-xs font-medium ${
                  tab === t ? 'border-b-2 border-ink text-ink' : 'text-soft hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {rows.length === 0 ? (
            <div className="py-8 text-center text-sm text-soft">
              No usage yet — send a message to start tracking.
            </div>
          ) : (
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left text-[11px] text-soft">
                  {tab === 'day' && (
                    <>
                      <th className="w-28 py-1.5 font-normal">Date</th>
                      <th className="py-1.5 font-normal">Model</th>
                    </>
                  )}
                  {tab === 'chat' && <th className="py-1.5 font-normal">Chat</th>}
                  {tab === 'model' && <th className="py-1.5 font-normal">Model</th>}
                  <th className="w-20 py-1.5 text-right font-normal">Input</th>
                  <th className="w-20 py-1.5 text-right font-normal">Output</th>
                  <th className="w-20 py-1.5 text-right font-normal">Requests</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([key, a]) => {
                  let cells: React.ReactNode;
                  if (tab === 'day') {
                    const [day, model] = key.split('|');
                    cells = (
                      <>
                        <td className="py-2">{day}</td>
                        <td className="max-w-0 truncate py-2 pr-2" title={model}>
                          {model}
                        </td>
                      </>
                    );
                  } else if (tab === 'chat') {
                    cells = (
                      <td className="max-w-0 truncate py-2 pr-2" title={titleOf(key)}>
                        {titleOf(key)}
                      </td>
                    );
                  } else {
                    cells = (
                      <td className="max-w-0 truncate py-2 pr-2" title={key}>
                        {key}
                      </td>
                    );
                  }
                  return (
                    <tr key={key} className="border-t border-line">
                      {cells}
                      <td className="py-2 text-right">{fmtK(a.input)}</td>
                      <td className="py-2 text-right">{fmtK(a.output)}</td>
                      <td className="py-2 text-right">{a.requests}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          <p className="mt-4 text-[11px] text-soft">
            Token counts come from the provider&apos;s API response when available; otherwise they are
            estimated (~4 characters per token). Summarization calls are included.
          </p>
        </div>
      </div>
    </div>
  );
}
