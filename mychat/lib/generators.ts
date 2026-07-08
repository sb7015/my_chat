'use client';

import type { DocSpec, DocxSpec, PptxSpec, XlsxSpec } from './types';

function saveBlob(blob: Blob, filename: string): void {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function ensureExt(name: string, ext: string): string {
  return name.toLowerCase().endsWith(`.${ext}`) ? name : `${name}.${ext}`;
}

async function buildDocx(spec: DocxSpec): Promise<Blob> {
  const docx = await import('docx');
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType } = docx;

  const children: InstanceType<typeof Paragraph | typeof Table>[] = [];
  if (spec.title) {
    children.push(new Paragraph({ text: spec.title, heading: HeadingLevel.TITLE }));
  }
  for (const sec of spec.sections || []) {
    if (sec.heading) {
      children.push(new Paragraph({ text: sec.heading, heading: HeadingLevel.HEADING_1 }));
    }
    for (const p of sec.paragraphs || []) {
      children.push(new Paragraph({ children: [new TextRun(String(p))], spacing: { after: 160 } }));
    }
    for (const b of sec.bullets || []) {
      children.push(new Paragraph({ text: String(b), bullet: { level: 0 } }));
    }
    if (sec.table && Array.isArray(sec.table.headers)) {
      const headerRow = new TableRow({
        children: sec.table.headers.map(
          (h) =>
            new TableCell({
              children: [new Paragraph({ children: [new TextRun({ text: String(h), bold: true })] })],
            })
        ),
      });
      const bodyRows = (sec.table.rows || []).map(
        (r) =>
          new TableRow({
            children: (r || []).map(
              (c) => new TableCell({ children: [new Paragraph({ children: [new TextRun(String(c))] })] })
            ),
          })
      );
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [headerRow, ...bodyRows],
        })
      );
      children.push(new Paragraph({ text: '' }));
    }
  }
  const doc = new Document({ sections: [{ properties: {}, children }] });
  return Packer.toBlob(doc);
}

async function buildPptx(spec: PptxSpec): Promise<Blob> {
  const mod = (await import('pptxgenjs')) as unknown as { default?: unknown };
  const PptxGenJS = (mod.default ?? mod) as new () => {
    layout: string;
    addSlide: () => {
      addText: (text: unknown, opts: Record<string, unknown>) => void;
    };
    write: (opts: { outputType: string }) => Promise<Blob>;
  };
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  for (const s of spec.slides || []) {
    const slide = pptx.addSlide();
    slide.addText(String(s.title || ''), {
      x: 0.5,
      y: 0.35,
      w: 9,
      h: 0.9,
      fontSize: 26,
      bold: true,
      color: '3D3D3A',
    });
    const runs: { text: string; options: Record<string, unknown> }[] = [];
    for (const p of s.paragraphs || []) {
      runs.push({ text: String(p), options: { breakLine: true, fontSize: 16 } });
    }
    for (const b of s.bullets || []) {
      runs.push({ text: String(b), options: { bullet: true, breakLine: true, fontSize: 16 } });
    }
    if (runs.length) {
      slide.addText(runs, { x: 0.6, y: 1.4, w: 8.8, h: 3.8, color: '3D3D3A', valign: 'top' });
    }
  }
  return pptx.write({ outputType: 'blob' });
}

async function buildXlsx(spec: XlsxSpec): Promise<Blob> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  (spec.sheets || []).forEach((sh, i) => {
    const aoa: (string | number)[][] = [sh.headers || [], ...(sh.rows || [])];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    let name = String(sh.name || `Sheet${i + 1}`)
      .replace(/[\\/?*[\]:]/g, ' ')
      .trim()
      .slice(0, 31);
    if (!name) name = `Sheet${i + 1}`;
    while (used.has(name)) name = `${name.slice(0, 28)}_${i}`;
    used.add(name);
    XLSX.utils.book_append_sheet(wb, ws, name);
  });
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export async function downloadSpec(spec: DocSpec): Promise<void> {
  switch (spec.type) {
    case 'docx':
      saveBlob(await buildDocx(spec), ensureExt(spec.filename, 'docx'));
      return;
    case 'pptx':
      saveBlob(await buildPptx(spec), ensureExt(spec.filename, 'pptx'));
      return;
    case 'xlsx':
      saveBlob(await buildXlsx(spec), ensureExt(spec.filename, 'xlsx'));
      return;
    case 'html':
      saveBlob(new Blob([spec.html || ''], { type: 'text/html;charset=utf-8' }), ensureExt(spec.filename, 'html'));
      return;
  }
}
