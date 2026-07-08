export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300; // Vercel: allow long streaming responses

interface InMsg {
  role: string;
  content: string;
}

function sse(obj: unknown): string {
  return `data: ${JSON.stringify(obj)}\n\n`;
}

function normBase(raw: unknown): string | null {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/.+/i.test(s)) return null;
  return s;
}

function extractErr(txt: string, status: number): string {
  try {
    const j = JSON.parse(txt);
    const msg =
      j?.error?.message || j?.message || (typeof j?.error === 'string' ? j.error : null);
    if (msg) return `Provider error (${status}): ${String(msg).slice(0, 400)}`;
  } catch {
    /* not json */
  }
  return `Provider error (${status}): ${txt.slice(0, 400)}`;
}

function stripHtml(s: string): string {
  return s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface SearchHit {
  title: string;
  url: string;
  snippet: string;
}

/** Free, key-less web search via DuckDuckGo's HTML endpoint (used for OpenAI-compatible providers). */
async function ddgSearch(q: string): Promise<SearchHit[]> {
  const res = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, {
    headers: {
      'user-agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
      accept: 'text/html',
    },
  });
  if (!res.ok) throw new Error(`search returned ${res.status}`);
  const html = await res.text();
  const snippets = Array.from(
    html.matchAll(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g)
  ).map((m) => stripHtml(m[1]));
  const out: SearchHit[] = [];
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(html)) && out.length < 5) {
    let url = m[1];
    const uddg = /uddg=([^&]+)/.exec(url);
    if (uddg) {
      try {
        url = decodeURIComponent(uddg[1]);
      } catch {
        /* keep raw */
      }
    }
    if (!/^https?:\/\//i.test(url)) {
      i++;
      continue;
    }
    out.push({ title: stripHtml(m[2]) || url, url, snippet: snippets[i++] || '' });
  }
  return out;
}

export async function POST(req: Request) {
  try {
    const b = await req.json();
    const provider: 'anthropic' | 'openai' = b.provider === 'openai' ? 'openai' : 'anthropic';
    const apiKey = String(b.apiKey || '');
    const model = String(b.model || '');
    const system = typeof b.system === 'string' && b.system ? b.system : undefined;
    const stream: boolean = b.stream !== false;
    const webSearch: boolean = b.webSearch === true;
    const effort: 'standard' | 'medium' | 'high' =
      b.effort === 'high' ? 'high' : b.effort === 'medium' ? 'medium' : 'standard';
    const maxTokens = Math.min(Math.max(Number(b.maxTokens) || 4096, 256), 16_000);
    const messages: InMsg[] = Array.isArray(b.messages)
      ? b.messages
          .filter((m: InMsg) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
          .map((m: InMsg) => ({ role: m.role, content: m.content }))
      : [];

    if (!apiKey) return Response.json({ error: 'Missing API key. Open Settings and add one.' }, { status: 400 });
    if (!model) return Response.json({ error: 'No model selected. Open Settings, fetch models, and pick one.' }, { status: 400 });
    if (!messages.length) return Response.json({ error: 'Empty messages.' }, { status: 400 });

    let upstream: Response;
    let searchDowngraded = false;
    if (provider === 'anthropic') {
      const budget = effort === 'high' ? 10_000 : effort === 'medium' ? 4096 : 0;
      const callA = (withThinking: boolean, withTools: boolean) =>
        fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model,
            max_tokens:
              withThinking && budget ? Math.min(maxTokens + budget, 24_000) : maxTokens,
            stream,
            ...(system ? { system } : {}),
            ...(withTools && webSearch
              ? { tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }] }
              : {}),
            ...(withThinking && budget
              ? { thinking: { type: 'enabled', budget_tokens: budget } }
              : {}),
            messages,
          }),
        });
      upstream = await callA(true, true);
      // Models without extended thinking support: retry without it.
      if (!upstream.ok && budget > 0) {
        upstream = await callA(false, true);
      }
      // Models without the web_search tool: retry without it (and note the downgrade).
      if (!upstream.ok && webSearch) {
        upstream = await callA(false, false);
        if (upstream.ok) searchDowngraded = true;
      }
    } else {
      const baseUrl = normBase(b.baseUrl);
      if (!baseUrl) {
        return Response.json(
          { error: 'Base URL must start with http:// or https:// (e.g. https://api.openai.com/v1).' },
          { status: 400 }
        );
      }
      const oaMessages = system ? [{ role: 'system', content: system }, ...messages] : messages;
      if (webSearch) {
        const lastUser = [...messages].reverse().find((m) => m.role === 'user');
        let block: string;
        try {
          const hits = await ddgSearch((lastUser?.content || '').slice(0, 300));
          block = hits.length
            ? '[Live web search results for the latest user message. Use them when relevant and cite the URLs of sources you rely on.]\n' +
              hits.map((h, i) => `${i + 1}. ${h.title}\n${h.url}\n${h.snippet}`).join('\n\n')
            : '[Web search returned no results. Answer from your knowledge and say so.]';
        } catch (e) {
          block = `[Web search was requested but failed (${
            e instanceof Error ? e.message : 'error'
          }). Answer from your knowledge and mention that live search was unavailable.]`;
        }
        if (oaMessages[0]?.role === 'system') {
          oaMessages[0] = { role: 'system', content: `${oaMessages[0].content}\n\n${block}` };
        } else {
          oaMessages.unshift({ role: 'system', content: block });
        }
      }
      const call = (full: boolean) =>
        fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            stream,
            max_tokens: maxTokens,
            messages: oaMessages,
            ...(full && stream ? { stream_options: { include_usage: true } } : {}),
            ...(full && effort !== 'standard' ? { reasoning_effort: effort } : {}),
          }),
        });
      upstream = await call(true);
      // Providers that reject stream_options / reasoning_effort: retry once without extras.
      if (!upstream.ok) {
        upstream = await call(false);
      }
    }

    if (!upstream.ok) {
      const txt = await upstream.text();
      return Response.json({ error: extractErr(txt, upstream.status) }, { status: 502 });
    }

    if (!stream) {
      const j = await upstream.json();
      if (provider === 'anthropic') {
        const text = (j.content || [])
          .filter((c: { type: string }) => c.type === 'text')
          .map((c: { text: string }) => c.text)
          .join('');
        return Response.json({
          text,
          input: j.usage?.input_tokens ?? null,
          output: j.usage?.output_tokens ?? null,
        });
      }
      const text = j.choices?.[0]?.message?.content ?? '';
      return Response.json({
        text,
        input: j.usage?.prompt_tokens ?? null,
        output: j.usage?.completion_tokens ?? null,
      });
    }

    const upBody = upstream.body;
    if (!upBody) return Response.json({ error: 'Empty upstream response.' }, { status: 502 });

    const enc = new TextEncoder();
    const rs = new ReadableStream({
      async start(controller) {
        const reader = upBody.getReader();
        const dec = new TextDecoder();
        let buf = '';
        let inTok: number | null = null;
        let outTok: number | null = null;
        const push = (o: unknown) => controller.enqueue(enc.encode(sse(o)));
        try {
          if (searchDowngraded) {
            push({ t: 'status', v: 'Web search is not supported by this model — answering without it' });
          }
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let i: number;
            while ((i = buf.indexOf('\n')) >= 0) {
              const line = buf.slice(0, i).trim();
              buf = buf.slice(i + 1);
              if (!line.startsWith('data:')) continue;
              const data = line.slice(5).trim();
              if (!data || data === '[DONE]') continue;
              let o: Record<string, unknown>;
              try {
                o = JSON.parse(data);
              } catch {
                continue;
              }
              if (provider === 'anthropic') {
                const type = o.type as string;
                if (type === 'message_start') {
                  const msg = o.message as { usage?: { input_tokens?: number } } | undefined;
                  inTok = msg?.usage?.input_tokens ?? inTok;
                } else if (type === 'content_block_start') {
                  const cb = o.content_block as { type?: string; name?: string } | undefined;
                  if (cb?.type === 'server_tool_use' && cb?.name === 'web_search') {
                    push({ t: 'status', v: 'Searching the web…' });
                  } else if (cb?.type === 'thinking') {
                    push({ t: 'status', v: 'Thinking…' });
                  }
                } else if (type === 'content_block_delta') {
                  const delta = o.delta as {
                    type?: string;
                    text?: string;
                    citation?: { url?: string; title?: string };
                  } | undefined;
                  if (delta?.type === 'text_delta' && typeof delta.text === 'string') {
                    push({ t: 'delta', v: delta.text });
                  } else if (delta?.type === 'citations_delta' && delta.citation?.url) {
                    push({
                      t: 'cite',
                      url: delta.citation.url,
                      title: delta.citation.title || delta.citation.url,
                    });
                  }
                } else if (type === 'message_delta') {
                  const usage = o.usage as { output_tokens?: number; input_tokens?: number } | undefined;
                  if (usage?.output_tokens != null) outTok = usage.output_tokens;
                  if (usage?.input_tokens != null) inTok = usage.input_tokens;
                } else if (type === 'error') {
                  const err = o.error as { message?: string } | undefined;
                  push({ t: 'error', v: err?.message || 'Upstream error' });
                }
              } else {
                const choices = o.choices as { delta?: { content?: string } }[] | undefined;
                const d = choices?.[0]?.delta?.content;
                if (typeof d === 'string' && d) push({ t: 'delta', v: d });
                const usage = o.usage as { prompt_tokens?: number; completion_tokens?: number } | null | undefined;
                if (usage) {
                  if (usage.prompt_tokens != null) inTok = usage.prompt_tokens;
                  if (usage.completion_tokens != null) outTok = usage.completion_tokens;
                }
                const err = o.error as { message?: string } | undefined;
                if (err) push({ t: 'error', v: err.message || 'Upstream error' });
              }
            }
          }
          push({ t: 'usage', in: inTok, out: outTok });
          push({ t: 'done' });
        } catch (e) {
          try {
            push({ t: 'error', v: e instanceof Error ? e.message : 'Stream failed' });
          } catch {
            /* controller may be closed */
          }
        } finally {
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        }
      },
    });

    return new Response(rs, {
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        'x-accel-buffering': 'no',
      },
    });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Server error' }, { status: 500 });
  }
}
