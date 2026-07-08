'use client';

import { FileCode, FileSpreadsheet, FileText, Paperclip, Presentation } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { docTypeLabel, extractDocSpecs } from '@/lib/docspec';
import { FILE_MARKER_RE } from '@/lib/extract';
import type { DocSpec } from '@/lib/types';

function DocIcon({ type }: { type: DocSpec['type'] }) {
  const cls = 'shrink-0 text-clay';
  switch (type) {
    case 'docx':
      return <FileText size={18} className={cls} />;
    case 'pptx':
      return <Presentation size={18} className={cls} />;
    case 'xlsx':
      return <FileSpreadsheet size={18} className={cls} />;
    case 'html':
      return <FileCode size={18} className={cls} />;
  }
}

export function Markdown({ content }: { content: string }) {
  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
    </div>
  );
}

interface Props {
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;
  onOpenArtifact: (spec: DocSpec) => void;
}

export default function MessageBubble({ role, content, streaming, onOpenArtifact }: Props) {
  if (role === 'user') {
    const files: { name: string; chars: number }[] = [];
    const visible = content
      .replace(FILE_MARKER_RE, (_, name: string, body: string) => {
        files.push({ name, chars: body.length });
        return '';
      })
      .trim();
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded-2xl bg-panel px-4 py-2.5 text-[15px] leading-relaxed text-ink">
          {visible && <div className="whitespace-pre-wrap">{visible}</div>}
          {files.length > 0 && (
            <div className={`flex flex-wrap gap-1.5 ${visible ? 'mt-2' : ''}`}>
              {files.map((f, i) => (
                <span
                  key={i}
                  className="flex items-center gap-1.5 rounded-lg border border-line bg-paper px-2 py-1 text-[11px] text-ink/80"
                  title={f.name}
                >
                  <Paperclip size={11} />
                  <span className="max-w-[180px] truncate">{f.name}</span>
                  <span className="text-soft">{(f.chars / 1000).toFixed(1)}k</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const { text, specs, invalid } = streaming
    ? { text: content, specs: [] as DocSpec[], invalid: 0 }
    : extractDocSpecs(content);

  return (
    <div className="max-w-[92%]">
      <div className="font-serif text-[16px] leading-[1.75] text-ink">
        <Markdown content={text || (streaming ? '' : content)} />
        {streaming && <span className="ml-0.5 inline-block h-4 w-2 animate-pulse bg-clay align-middle" />}
      </div>
      {specs.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {specs.map((s, i) => (
            <button
              key={i}
              onClick={() => onOpenArtifact(s)}
              className="flex items-center gap-2.5 rounded-xl border border-line bg-paper px-3.5 py-2.5 text-left transition-colors hover:border-clay"
            >
              <DocIcon type={s.type} />
              <span>
                <span className="block text-[13px] font-medium text-ink">{s.filename}</span>
                <span className="block text-[11px] text-soft">
                  {docTypeLabel(s.type)} · opens preview panel
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
      {invalid > 0 && (
        <div className="mt-2 text-xs text-soft">
          Note: {invalid} document block{invalid > 1 ? 's' : ''} could not be parsed — ask the model to
          regenerate it.
        </div>
      )}
    </div>
  );
}
