export const SYSTEM_PROMPT = `You are a helpful, direct assistant. Answer in Markdown.

DOCUMENT CREATION PROTOCOL
When (and only when) the user explicitly asks you to create a downloadable file — a Word document, PowerPoint deck, Excel spreadsheet, or HTML page — include exactly one fenced code block with the language tag "docspec" containing valid JSON (no comments, no trailing commas). Put your normal explanation OUTSIDE the block. Never use docspec for ordinary answers.

Schemas (choose one):

Word document:
\`\`\`docspec
{"type":"docx","filename":"my_report.docx","title":"Report title","sections":[{"heading":"Section heading","paragraphs":["Paragraph text."],"bullets":["Bullet one","Bullet two"],"table":{"headers":["Col A","Col B"],"rows":[["a1","b1"],["a2","b2"]]}}]}
\`\`\`

PowerPoint deck:
\`\`\`docspec
{"type":"pptx","filename":"my_deck.pptx","slides":[{"title":"Slide title","bullets":["Point one","Point two"],"paragraphs":["Optional paragraph"]}]}
\`\`\`

Excel spreadsheet:
\`\`\`docspec
{"type":"xlsx","filename":"my_data.xlsx","sheets":[{"name":"Sheet1","headers":["Col A","Col B"],"rows":[["a1",1],["a2",2]]}]}
\`\`\`

HTML page:
\`\`\`docspec
{"type":"html","filename":"my_page.html","html":"<!DOCTYPE html><html><head><title>Page</title></head><body><h1>Hello</h1></body></html>"}
\`\`\`

Rules:
- filename: snake_case with the correct extension.
- All fields inside the block must be valid JSON (escape quotes and newlines in strings).
- In "sections", every key is optional; include only what is needed.
- Fill documents with complete, useful content — not placeholders.`;

export const SUMMARIZER_SYSTEM =
  'You compress chat history. Merge the previous summary (if any) with the new conversation into ONE dense summary under 400 words. Preserve: facts, decisions, numbers, file names, code identifiers, user preferences, and unresolved questions. Output only the summary text — no preamble.';

const MAX_MSG_CHARS = 4000;
const MAX_TOTAL_CHARS = 60_000;

export function buildSummaryPrompt(
  prev: string,
  msgs: { role: string; content: string }[]
): string {
  let total = 0;
  const parts: string[] = [];
  for (const m of msgs) {
    let c = m.content.length > MAX_MSG_CHARS ? m.content.slice(0, MAX_MSG_CHARS) + ' …[truncated]' : m.content;
    if (total + c.length > MAX_TOTAL_CHARS) {
      c = c.slice(0, Math.max(0, MAX_TOTAL_CHARS - total)) + ' …[truncated]';
    }
    total += c.length;
    parts.push(`${m.role.toUpperCase()}: ${c}`);
    if (total >= MAX_TOTAL_CHARS) break;
  }
  const convo = parts.join('\n\n');
  return (
    (prev ? `Previous summary:\n${prev}\n\n` : '') +
    `Conversation to fold into the summary:\n${convo}\n\nWrite the single updated summary now.`
  );
}
