'use client';

export interface ExtractedFile {
  name: string;
  text: string;
  error?: string;
}

const PER_FILE_CHARS = 60_000;
const ZIP_MAX_FILES = 40;
const ZIP_ENTRY_MAX_BYTES = 1_500_000;

const TEXT_EXT = new Set([
  'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'jsonl', 'js', 'mjs', 'cjs', 'ts', 'tsx',
  'jsx', 'py', 'java', 'sql', 'yaml', 'yml', 'xml', 'html', 'htm', 'css', 'scss', 'sh',
  'bash', 'go', 'rs', 'c', 'cpp', 'h', 'hpp', 'ini', 'toml', 'cfg', 'conf', 'log', 'env',
  'properties', 'rb', 'php', 'kt', 'swift', 'scala', 'r', 'ipynb', 'dockerfile', 'makefile',
  'gitignore', 'gradle', 'bat', 'ps1', 'tf', 'proto',
]);

const BINARY_EXT = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'svg', 'exe', 'dll', 'so', 'bin',
  'pyc', 'class', 'jar', 'woff', 'woff2', 'ttf', 'otf', 'eot', 'mp3', 'mp4', 'mov', 'avi',
  'wav', 'zip', 'gz', 'tar', '7z', 'rar', 'parquet', 'db', 'sqlite', 'pkl', 'pt', 'onnx',
]);

function extOf(name: string): string {
  const base = name.split('/').pop() || name;
  const i = base.lastIndexOf('.');
  return i >= 0 ? base.slice(i + 1).toLowerCase() : base.toLowerCase();
}

function cap(text: string): string {
  return text.length > PER_FILE_CHARS
    ? text.slice(0, PER_FILE_CHARS) + '\n…[truncated]'
    : text;
}

function looksBinary(s: string): boolean {
  return s.includes('\u0000');
}

async function extractXlsx(buf: ArrayBuffer, name: string): Promise<string> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(buf, { type: 'array' });
  const parts: string[] = [];
  for (const sheetName of wb.SheetNames) {
    const csv = XLSX.utils.sheet_to_csv(wb.Sheets[sheetName]);
    parts.push(`--- Sheet: ${sheetName} ---\n${csv}`);
    if (parts.join('\n').length > PER_FILE_CHARS) break;
  }
  if (!parts.length) throw new Error(`No sheets found in ${name}`);
  return parts.join('\n\n');
}

async function extractDocx(buf: ArrayBuffer): Promise<string> {
  const mod = (await import('mammoth')) as unknown as {
    default?: { extractRawText: (o: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }> };
    extractRawText?: (o: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }>;
  };
  const mammoth = mod.default ?? mod;
  const r = await mammoth.extractRawText!({ arrayBuffer: buf });
  return r.value;
}

async function extractPdf(buf: ArrayBuffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  const parts: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const line = content.items
      .map((it) => ('str' in it ? (it as { str: string }).str : ''))
      .join(' ');
    parts.push(line);
    if (parts.join('\n').length > PER_FILE_CHARS) break;
  }
  const text = parts.join('\n').trim();
  if (!text) throw new Error('PDF has no extractable text (scanned image PDF?)');
  return text;
}

async function extractZip(buf: ArrayBuffer): Promise<string> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(buf);
  const parts: string[] = [];
  let count = 0;
  let skipped = 0;
  const names = Object.keys(zip.files).sort();
  for (const entryName of names) {
    const entry = zip.files[entryName];
    if (entry.dir) continue;
    if (count >= ZIP_MAX_FILES) {
      skipped++;
      continue;
    }
    const ext = extOf(entryName);
    if (BINARY_EXT.has(ext) || ext === 'pdf' || ext === 'docx' || ext === 'xlsx' || ext === 'pptx') {
      skipped++;
      continue;
    }
    const raw = await entry.async('uint8array');
    if (raw.byteLength > ZIP_ENTRY_MAX_BYTES) {
      skipped++;
      continue;
    }
    const text = new TextDecoder('utf-8', { fatal: false }).decode(raw);
    if (looksBinary(text)) {
      skipped++;
      continue;
    }
    count++;
    parts.push(`=== ${entryName} ===\n${text.slice(0, PER_FILE_CHARS / 2)}`);
    if (parts.join('\n').length > PER_FILE_CHARS) break;
  }
  if (!parts.length) throw new Error('Zip contained no readable text files');
  return (
    `Zip archive contents (${count} text file${count === 1 ? '' : 's'}${
      skipped ? `, ${skipped} binary/oversized skipped` : ''
    }):\n\n` + parts.join('\n\n')
  );
}

export async function extractFile(file: File): Promise<ExtractedFile> {
  const name = file.name;
  try {
    const ext = extOf(name);
    if (ext === 'zip') {
      return { name, text: cap(await extractZip(await file.arrayBuffer())) };
    }
    if (ext === 'pdf') {
      return { name, text: cap(await extractPdf(await file.arrayBuffer())) };
    }
    if (ext === 'docx') {
      return { name, text: cap(await extractDocx(await file.arrayBuffer())) };
    }
    if (ext === 'xlsx' || ext === 'xls') {
      return { name, text: cap(await extractXlsx(await file.arrayBuffer(), name)) };
    }
    if (BINARY_EXT.has(ext)) {
      return { name, text: '', error: `.${ext} is not supported (text extraction only)` };
    }
    // Text / code / unknown: try UTF-8
    const text = await file.text();
    if (looksBinary(text)) {
      return { name, text: '', error: 'File appears to be binary — not supported' };
    }
    if (!TEXT_EXT.has(ext) && !text.trim()) {
      return { name, text: '', error: 'File is empty' };
    }
    return { name, text: cap(text) };
  } catch (e) {
    return { name, text: '', error: e instanceof Error ? e.message : 'Extraction failed' };
  }
}

export function buildFileBlock(f: ExtractedFile): string {
  return `<<<FILE name="${f.name.replace(/"/g, "'")}">>>\n${f.text}\n<<<END FILE>>>`;
}

export const FILE_MARKER_RE = /<<<FILE name="([^"]*)">>>\n?([\s\S]*?)<<<END FILE>>>/g;
