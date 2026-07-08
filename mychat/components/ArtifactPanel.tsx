'use client';

import { Download, Loader2, X } from 'lucide-react';
import { useState } from 'react';
import { docTypeLabel } from '@/lib/docspec';
import { downloadSpec } from '@/lib/generators';
import type { DocSpec, DocxSpec, PptxSpec, XlsxSpec } from '@/lib/types';

function DocxPreview({ spec }: { spec: DocxSpec }) {
  return (
    <div className="rounded-lg border border-line bg-white p-6 font-serif text-[14px] leading-relaxed text-ink">
      {spec.title && <h1 className="mb-4 text-xl font-semibold">{spec.title}</h1>}
      {(spec.sections || []).map((s, i) => (
        <div key={i} className="mb-4">
          {s.heading && <h2 className="mb-2 text-base font-semibold">{s.heading}</h2>}
          {(s.paragraphs || []).map((p, j) => (
            <p key={j} className="mb-2">
              {p}
            </p>
          ))}
          {s.bullets && s.bullets.length > 0 && (
            <ul className="mb-2 list-disc pl-5">
              {s.bullets.map((b, j) => (
                <li key={j}>{b}</li>
              ))}
            </ul>
          )}
          {s.table && (
            <table className="mb-2 w-full border-collapse text-[13px]">
              <thead>
                <tr>
                  {s.table.headers.map((h, j) => (
                    <th key={j} className="border border-line bg-panel px-2 py-1 text-left font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.table.rows.map((r, j) => (
                  <tr key={j}>
                    {r.map((c, k) => (
                      <td key={k} className="border border-line px-2 py-1">
                        {String(c)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ))}
    </div>
  );
}

function PptxPreview({ spec }: { spec: PptxSpec }) {
  return (
    <div className="flex flex-col gap-3">
      {(spec.slides || []).map((s, i) => (
        <div key={i} className="aspect-video rounded-lg border border-line bg-white p-5 shadow-sm">
          <div className="mb-1 text-[10px] text-soft">Slide {i + 1}</div>
          <div className="mb-2 text-base font-semibold text-ink">{s.title}</div>
          {(s.paragraphs || []).map((p, j) => (
            <p key={j} className="mb-1 text-[13px] text-ink/90">
              {p}
            </p>
          ))}
          {s.bullets && (
            <ul className="list-disc pl-5 text-[13px] text-ink/90">
              {s.bullets.map((b, j) => (
                <li key={j}>{b}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

function XlsxPreview({ spec }: { spec: XlsxSpec }) {
  return (
    <div className="flex flex-col gap-4">
      {(spec.sheets || []).map((sh, i) => (
        <div key={i}>
          <div className="mb-1 text-xs font-medium text-soft">{sh.name || `Sheet${i + 1}`}</div>
          <div className="overflow-x-auto rounded-lg border border-line bg-white">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr>
                  {(sh.headers || []).map((h, j) => (
                    <th key={j} className="border-b border-line bg-panel px-2 py-1.5 text-left font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(sh.rows || []).map((r, j) => (
                  <tr key={j} className="odd:bg-paper">
                    {(r || []).map((c, k) => (
                      <td key={k} className="border-b border-line px-2 py-1">
                        {String(c)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function ArtifactPanel({
  spec,
  onClose,
}: {
  spec: DocSpec;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'preview' | 'json'>('preview');
  const [downloading, setDownloading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function handleDownload() {
    setErr(null);
    setDownloading(true);
    try {
      await downloadSpec(spec);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Download failed');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="flex h-full w-[460px] shrink-0 flex-col border-l border-line bg-paper max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-20 max-lg:shadow-xl">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium">{spec.filename}</span>
          <span className="shrink-0 rounded-full bg-clay/10 px-2 py-0.5 text-[10px] font-medium uppercase text-clay">
            {spec.type}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            onClick={handleDownload}
            disabled={downloading}
            className="flex items-center gap-1.5 rounded-lg bg-clay px-3 py-1.5 text-xs font-medium text-white hover:bg-claydark disabled:opacity-50"
          >
            {downloading ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            Download
          </button>
          <button onClick={onClose} aria-label="Close panel" className="text-soft hover:text-ink">
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="flex gap-1 border-b border-line px-4 pt-2">
        {(['preview', 'json'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3 py-1.5 text-xs font-medium ${
              tab === t ? 'border-b-2 border-ink text-ink' : 'text-soft hover:text-ink'
            }`}
          >
            {t === 'preview' ? 'Preview' : 'Spec (JSON)'}
          </button>
        ))}
      </div>

      {err && <div className="mx-4 mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">{err}</div>}

      <div className="flex-1 overflow-y-auto bg-panel/50 p-4">
        {tab === 'json' ? (
          <pre className="overflow-x-auto rounded-lg border border-line bg-white p-3 text-[12px] leading-relaxed text-ink">
            {JSON.stringify(spec, null, 2)}
          </pre>
        ) : spec.type === 'docx' ? (
          <DocxPreview spec={spec} />
        ) : spec.type === 'pptx' ? (
          <PptxPreview spec={spec} />
        ) : spec.type === 'xlsx' ? (
          <XlsxPreview spec={spec} />
        ) : (
          <iframe
            title="HTML preview"
            sandbox="allow-scripts"
            srcDoc={spec.html}
            className="h-full min-h-[480px] w-full rounded-lg border border-line bg-white"
          />
        )}
      </div>
    </div>
  );
}
