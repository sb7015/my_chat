export const KEEP_LAST = 8;
export const COMPACT_RATIO = 0.7;

/** Rough estimate: ~4 characters per token. */
export function estimateTokens(text: string): number {
  return Math.ceil((text || '').length / 4);
}

export function estimateMessages(msgs: { content: string }[], extra = ''): number {
  return msgs.reduce((acc, m) => acc + estimateTokens(m.content) + 4, 0) + estimateTokens(extra);
}

/** Best-effort context window per model family; conservative default. */
export function contextWindow(model: string): number {
  const m = (model || '').toLowerCase();
  if (m.includes('claude')) return 200_000;
  if (m.includes('gemini')) return 1_000_000;
  if (m.includes('gpt-4.1')) return 1_000_000;
  return 128_000;
}

export function compactLimit(model: string): number {
  return Math.floor(contextWindow(model) * COMPACT_RATIO);
}

export function fmtK(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(Math.round(n));
}
