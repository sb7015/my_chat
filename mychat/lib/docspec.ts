import type { DocSpec } from './types';

const RE = /```docspec\s*([\s\S]*?)```/g;
const TYPES = ['docx', 'pptx', 'xlsx', 'html'];

export interface ExtractResult {
  text: string;
  specs: DocSpec[];
  invalid: number;
}

/** Pull docspec fenced blocks out of assistant content; leave unparseable blocks in place. */
export function extractDocSpecs(content: string): ExtractResult {
  const specs: DocSpec[] = [];
  let invalid = 0;
  const text = content.replace(RE, (whole, body: string) => {
    try {
      const j = JSON.parse(body.trim());
      if (
        j &&
        typeof j === 'object' &&
        TYPES.includes(j.type) &&
        typeof j.filename === 'string' &&
        j.filename.length > 0
      ) {
        specs.push(j as DocSpec);
        return '';
      }
      invalid++;
      return '';
    } catch {
      invalid++;
      return whole; // keep raw block visible so nothing is silently lost
    }
  });
  return { text: text.trim(), specs, invalid };
}

export function docTypeLabel(t: DocSpec['type']): string {
  switch (t) {
    case 'docx':
      return 'Word document';
    case 'pptx':
      return 'PowerPoint deck';
    case 'xlsx':
      return 'Excel spreadsheet';
    case 'html':
      return 'HTML page';
  }
}
