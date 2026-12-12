import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import regularFontUrl from '../../packages/receipts/assets/fonts/LiberationSerif-Regular.ttf?url';
import boldFontUrl from '../../packages/receipts/assets/fonts/LiberationSerif-Bold.ttf?url';
import { appHref } from './appNavigation';

type PolicyBlock =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'table'; rows: string[][] };

const LETTERHEAD_URL = appHref('/documents/PurvaPhalguni%20Letterhead.pdf');
const LEFT = 62;
const TOP_OFFSET = 145;
const BOTTOM_LIMIT = 165;
const INK = rgb(0.12, 0.12, 0.12);
const GOLD = rgb(0.67, 0.43, 0.27);

function plainText(value: string): string {
  return value
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1$2')
    .replace(/\x60([^\x60]+)\x60/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parsePolicyMarkdown(source: string): PolicyBlock[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: PolicyBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) { index += 1; continue; }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      blocks.push({ kind: 'heading', level: heading[1].length, text: plainText(heading[2]) });
      index += 1;
      continue;
    }
    const numberedHeading = /^(\d+(?:\.\d+)*\.?)\s+(.+)$/.exec(line);
    if (numberedHeading && line.length <= 110) {
      blocks.push({ kind: 'heading', level: 2, text: plainText(line) });
      index += 1;
      continue;
    }
    if (index === 0) {
      blocks.push({ kind: 'heading', level: 1, text: plainText(line) });
      index += 1;
      continue;
    }
    if (line.startsWith('|') && index + 1 < lines.length && /^\|?\s*:?-{3,}/.test(lines[index + 1].trim())) {
      const split = (value: string) => value.replace(/^\||\|$/g, '').split('|').map(cell => plainText(cell));
      const rows = [split(line)];
      index += 2;
      while (index < lines.length && lines[index].trim().startsWith('|')) rows.push(split(lines[index++].trim()));
      blocks.push({ kind: 'table', rows });
      continue;
    }
    if (/^(?:[-*]\s+|\d+\.\s+)/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^(?:[-*]\s+|\d+\.\s+)/.test(lines[index].trim())) {
        items.push(plainText(lines[index].trim().replace(/^(?:[-*]\s+|\d+\.\s+)/, '')));
        index += 1;
      }
      blocks.push({ kind: 'list', items });
      continue;
    }
    const paragraph = [line];
    index += 1;
    while (index < lines.length && lines[index].trim() &&
      !/^(?:#{1,6}\s|[-*]\s|\d+\.\s|\|)/.test(lines[index].trim())) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push({ kind: 'paragraph', text: plainText(paragraph.join(' ')) });
  }
  return blocks;
}

async function fetchBytes(url: string, description: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Unable to load ' + description + ' (' + response.status + ')');
  return new Uint8Array(await response.arrayBuffer());
}

function wrapText(text: string, font: any, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? line + ' ' + word : word;
    if (line && font.widthOfTextAtSize(candidate, size) > maxWidth) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  return lines;
}

export async function createPolicyPdf(markdown: string, policyTitle: string): Promise<Blob> {
  const [templateBytes, regularBytes, boldBytes] = await Promise.all([
    fetchBytes(LETTERHEAD_URL, 'the published PurvaPhalguni letterhead'),
    fetchBytes(regularFontUrl, 'the policy font'),
    fetchBytes(boldFontUrl, 'the bold policy font')
  ]);
  const template = await PDFDocument.load(templateBytes);
  if (template.getPageCount() !== 1) throw new Error('The published letterhead must contain one template page.');
  const output = await PDFDocument.create();
  output.registerFontkit(fontkit);
  const regular = await output.embedFont(regularBytes, { subset: true });
  const bold = await output.embedFont(boldBytes, { subset: true });
  const { width, height } = template.getPage(0).getSize();
  const contentWidth = width - LEFT * 2;
  let page: any;
  let y = 0;

  const addLetterheadPage = async () => {
    const [copy] = await output.copyPages(template, [0]);
    page = output.addPage(copy);
    y = height - TOP_OFFSET;
  };
  const ensureRoom = async (needed: number) => {
    if (y - needed < BOTTOM_LIMIT) await addLetterheadPage();
  };
  const drawWrapped = async (text: string, font: any, size: number, x: number, maxWidth: number, lineHeight: number, color = INK) => {
    for (const line of wrapText(text, font, size, maxWidth)) {
      await ensureRoom(lineHeight);
      page.drawText(line, { x, y, size, font, color });
      y -= lineHeight;
    }
  };

  await addLetterheadPage();
  for (const block of parsePolicyMarkdown(markdown)) {
    if (block.kind === 'heading') {
      const size = block.level <= 1 ? 17 : block.level === 2 ? 13 : 11;
      await ensureRoom(size + 20);
      y -= 5;
      await drawWrapped(block.text, bold, size, LEFT, contentWidth, size + 3, GOLD);
      y -= 7;
      continue;
    }
    if (block.kind === 'paragraph') {
      await drawWrapped(block.text, regular, 10, LEFT, contentWidth, 13.5);
      y -= 5;
      continue;
    }
    if (block.kind === 'list') {
      for (const item of block.items) {
        await ensureRoom(15);
        page.drawText('•', { x: LEFT + 5, y, size: 10, font: regular, color: INK });
        await drawWrapped(item, regular, 9.8, LEFT + 19, contentWidth - 19, 13);
        y -= 3;
      }
      y -= 3;
      continue;
    }
    const columnCount = Math.max(1, ...block.rows.map(row => row.length));
    const columnWidth = contentWidth / columnCount;
    for (let rowIndex = 0; rowIndex < block.rows.length; rowIndex += 1) {
      const row = block.rows[rowIndex];
      const cellLines = Array.from({ length: columnCount }, (_, column) =>
        wrapText(row[column] || '', rowIndex === 0 ? bold : regular, 8.4, columnWidth - 10)
      );
      const rowHeight = Math.max(22, ...cellLines.map(lines => lines.length * 10.5 + 8));
      await ensureRoom(rowHeight);
      let x = LEFT;
      for (let column = 0; column < columnCount; column += 1) {
        page.drawRectangle({
          x, y: y - rowHeight + 4, width: columnWidth, height: rowHeight,
          borderColor: rgb(0.65, 0.62, 0.57), borderWidth: 0.45
        });
        let cellY = y - 9;
        const cellFont = rowIndex === 0 ? bold : regular;
        for (const line of cellLines[column]) {
          page.drawText(line, { x: x + 5, y: cellY, size: 8.4, font: cellFont, color: INK });
          cellY -= 10.5;
        }
        x += columnWidth;
      }
      y -= rowHeight;
    }
    y -= 7;
  }

  output.setTitle('PurvaPhalguni — ' + policyTitle);
  output.setSubject(policyTitle + ' rendered on the published PurvaPhalguni letterhead');
  output.setCreator('PurvaPhalguni Legal Policy PDF');
  const bytes = await output.save({ useObjectStreams: false });
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return new Blob([arrayBuffer], { type: 'application/pdf' });
}

export async function downloadPolicyPdf(markdown: string, policyTitle: string): Promise<void> {
  const blob = await createPolicyPdf(markdown, policyTitle);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'PurvaPhalguni_' + policyTitle.replace(/[^a-z0-9]+/gi, '_') + '.pdf';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function openPolicyPdf(markdown: string, policyTitle: string): Promise<void> {
  const preview = window.open('about:blank', '_blank');
  try {
    const blob = await createPolicyPdf(markdown, policyTitle);
    const url = URL.createObjectURL(blob);
    if (preview) preview.location.href = url;
    else {
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'PurvaPhalguni_' + policyTitle.replace(/[^a-z0-9]+/gi, '_') + '.pdf';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
  } catch (error) {
    preview?.close();
    throw error;
  }
}
