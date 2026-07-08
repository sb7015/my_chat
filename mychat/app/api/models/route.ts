export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300; // Vercel: allow long streaming responses

function normBase(raw: unknown): string | null {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/.+/i.test(s)) return null;
  return s;
}

export async function POST(req: Request) {
  try {
    const b = await req.json();
    const provider: 'anthropic' | 'openai' = b.provider === 'openai' ? 'openai' : 'anthropic';
    const apiKey = String(b.apiKey || '');
    if (!apiKey) return Response.json({ error: 'Missing API key.' }, { status: 400 });

    let res: Response;
    if (provider === 'anthropic') {
      res = await fetch('https://api.anthropic.com/v1/models?limit=1000', {
        headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      });
    } else {
      const baseUrl = normBase(b.baseUrl);
      if (!baseUrl) {
        return Response.json(
          { error: 'Base URL must start with http:// or https:// (e.g. https://api.openai.com/v1).' },
          { status: 400 }
        );
      }
      res = await fetch(`${baseUrl}/models`, {
        headers: { authorization: `Bearer ${apiKey}` },
      });
    }

    if (!res.ok) {
      const txt = await res.text();
      return Response.json(
        { error: `Provider error (${res.status}): ${txt.slice(0, 300)}` },
        { status: 502 }
      );
    }

    const j = await res.json();
    const list: unknown[] = Array.isArray(j?.data) ? j.data : Array.isArray(j) ? j : [];
    const models = list
      .map((m) => (m && typeof m === 'object' && 'id' in m ? String((m as { id: unknown }).id) : ''))
      .filter(Boolean)
      .sort((a, b2) => a.localeCompare(b2));

    if (!models.length) return Response.json({ error: 'Provider returned no models.' }, { status: 502 });
    return Response.json({ models });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Server error' }, { status: 500 });
  }
}
