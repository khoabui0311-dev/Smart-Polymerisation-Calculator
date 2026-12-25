import { strFromU8, unzipSync } from 'fflate';

const unescapeXml = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&');
const attr = (tag: string, name: string) => tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];
/** Text of a string item: its runs joined, without the phonetic guide (rPh). */
const itemText = (xml: string) => [...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescapeXml(m[1])).join('');
const column = (ref: string) => [...ref.replace(/\d+$/, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** Cells of the first sheet of an Excel workbook as text: what was typed, or the stored result of a formula. Formats are not applied. */
export function readFirstSheet(bytes: Uint8Array): string[][] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(f.name) && f.originalSize < 50e6 });
  } catch {
    throw Error('This is not an Excel workbook (.xlsx).');
  }
  const text = (name: string) => (files[name] ? strFromU8(files[name]) : undefined);
  const id = attr(text('xl/workbook.xml')?.match(/<sheet\s[^>]*>/)?.[0] ?? '', 'r:id');
  const rel = [...(text('xl/_rels/workbook.xml.rels') ?? '').matchAll(/<Relationship\s[^>]*>/g)].map((m) => m[0]).find((t) => attr(t, 'Id') === id);
  const target = rel && attr(rel, 'Target');
  const sheet = text(target ? (target.startsWith('/') ? target.slice(1) : `xl/${target}`) : 'xl/worksheets/sheet1.xml');
  if (sheet === undefined) throw Error('No worksheet was found in this workbook.');
  const shared = [...(text('xl/sharedStrings.xml') ?? '').matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map((m) => itemText(m[1]));
  const rows: string[][] = [];
  for (const r of sheet.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const c of r[1].matchAll(/<c((?:\s[^>]*?)?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = attr(c[1], 'r');
      const type = attr(c[1], 't');
      const v = c[2]?.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1];
      const value = type === 'inlineStr' ? itemText(c[2] ?? '') : type === 's' ? (shared[Number(v)] ?? '') : unescapeXml(v ?? '');
      row[at ? column(at) : row.length] = value;
    }
    rows.push(Array.from(row, (x) => x ?? ''));
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}
