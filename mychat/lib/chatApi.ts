'use client';

import type { ChatPayloadMessage, Settings } from './types';

export interface ChatCallOpts {
  settings: Settings;
  system: string;
  messages: ChatPayloadMessage[];
  maxTokens?: number;
  signal?: AbortSignal;
  webSearch?: boolean;
}

function payloadOf(opts: ChatCallOpts, stream: boolean) {
  const { settings, system, messages, maxTokens } = opts;
  return {
    provider: settings.provider,
    baseUrl: settings.baseUrl,
    apiKey: settings.apiKey,
    model: settings.model,
    system,
    messages,
    maxTokens: maxTokens ?? 8000,
    stream,
    webSearch: opts.webSearch === true,
    effort: settings.effort || 'standard',
  };
}

async function readError(res: Response): Promise<string> {
  try {
    const j = await res.json();
    if (j && typeof j.error === 'string') return j.error;
  } catch {
    /* ignore */
  }
  return `Request failed (${res.status})`;
}

export async function streamChat(
  opts: ChatCallOpts,
  cb: {
    onDelta: (text: string) => void;
    onUsage: (input: number | null, output: number | null) => void;
    onStatus?: (text: string) => void;
    onCite?: (url: string, title: string) => void;
  }
): Promise<void> {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payloadOf(opts, true)),
    signal: opts.signal,
  });
  if (!res.ok) throw new Error(await readError(res));
  if (!res.body) throw new Error('Empty response body');

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data) continue;
      let obj: {
        t?: string;
        v?: string;
        in?: number | null;
        out?: number | null;
        url?: string;
        title?: string;
      };
      try {
        obj = JSON.parse(data);
      } catch {
        continue;
      }
      if (obj.t === 'delta' && typeof obj.v === 'string') cb.onDelta(obj.v);
      else if (obj.t === 'usage') cb.onUsage(obj.in ?? null, obj.out ?? null);
      else if (obj.t === 'status' && typeof obj.v === 'string') cb.onStatus?.(obj.v);
      else if (obj.t === 'cite' && obj.url) cb.onCite?.(obj.url, obj.title || obj.url);
      else if (obj.t === 'error') throw new Error(obj.v || 'Upstream error');
    }
  }
}

export async function completeOnce(
  opts: ChatCallOpts
): Promise<{ text: string; input: number | null; output: number | null }> {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payloadOf(opts, false)),
    signal: opts.signal,
  });
  if (!res.ok) throw new Error(await readError(res));
  const j = await res.json();
  return { text: j.text ?? '', input: j.input ?? null, output: j.output ?? null };
}

export async function fetchModels(settings: Settings): Promise<string[]> {
  const res = await fetch('/api/models', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      provider: settings.provider,
      baseUrl: settings.baseUrl,
      apiKey: settings.apiKey,
    }),
  });
  if (!res.ok) throw new Error(await readError(res));
  const j = await res.json();
  return Array.isArray(j.models) ? j.models : [];
}
