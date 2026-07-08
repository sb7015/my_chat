export type Provider = 'anthropic' | 'openai';

export type Effort = 'standard' | 'medium' | 'high';

export interface Settings {
  provider: Provider;
  baseUrl: string;
  apiKey: string;
  models: string[];
  model: string;
  effort: Effort;
}

export interface Chat {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  summary?: string;
  summaryUpto?: number;
}

export interface Message {
  id: string;
  chatId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  order: number;
}

export interface UsageRecord {
  id: string;
  chatId: string;
  model: string;
  input: number;
  output: number;
  ts: number;
  day: string; // YYYY-MM-DD local
  kind: 'chat' | 'summary';
}

export interface DocxSpec {
  type: 'docx';
  filename: string;
  title?: string;
  sections: {
    heading?: string;
    paragraphs?: string[];
    bullets?: string[];
    table?: { headers: string[]; rows: (string | number)[][] };
  }[];
}

export interface PptxSpec {
  type: 'pptx';
  filename: string;
  slides: { title: string; bullets?: string[]; paragraphs?: string[] }[];
}

export interface XlsxSpec {
  type: 'xlsx';
  filename: string;
  sheets: { name: string; headers: string[]; rows: (string | number)[][] }[];
}

export interface HtmlSpec {
  type: 'html';
  filename: string;
  html: string;
}

export type DocSpec = DocxSpec | PptxSpec | XlsxSpec | HtmlSpec;

export interface ChatPayloadMessage {
  role: 'user' | 'assistant';
  content: string;
}
