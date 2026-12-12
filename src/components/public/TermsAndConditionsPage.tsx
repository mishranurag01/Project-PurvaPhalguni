import React from 'react';
import termsMarkdown from '../../content/legal/PurvaPhalguni_Terms_and_Conditions_Letterhead.md?raw';
import { openPolicyPdf } from '../../shared/legalPolicyPdf';

type Block = { kind: 'heading' | 'paragraph' | 'list' | 'table'; text?: string; level?: number; items?: string[]; rows?: string[][] };
const safeLink = (url: string) => /^(https:\/\/|mailto:)/i.test(url) ? url : '#';

function inline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const pattern = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*/g;
  let index = 0, match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > index) parts.push(text.slice(index, match.index));
    if (match[1] !== undefined) parts.push(<a key={match.index} href={safeLink(match[2])} className="underline underline-offset-4">{match[1]}</a>);
    else parts.push(<strong key={match.index}>{match[3]}</strong>);
    index = pattern.lastIndex;
  }
  if (index < text.length) parts.push(text.slice(index));
  return parts;
}

function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) { i++; continue; }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) { blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2] }); i++; continue; }
    if (line.startsWith('|') && i + 1 < lines.length && /^\|?\s*:?-{3,}/.test(lines[i + 1].trim())) {
      const split = (value: string) => value.replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
      const rows = [split(line)]; i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(split(lines[i++].trim()));
      blocks.push({ kind: 'table', rows }); continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) items.push(lines[i++].trim().replace(/^[-*]\s+/, ''));
      blocks.push({ kind: 'list', items }); continue;
    }
    const paragraph: string[] = [line]; i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,6})\s|^[-*]\s|^\|/.test(lines[i].trim())) paragraph.push(lines[i++].trim());
    blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
  }
  return blocks;
}

const blocks = parseMarkdown(termsMarkdown);

export default function TermsAndConditionsPage() {
  return <main id="terms-and-conditions-content" className="flex-1 bg-white px-5 py-10 text-[#202020] sm:px-10 sm:py-14 lg:px-16 xl:px-20 dark:bg-[#171717] dark:text-[#f0ede8]">
    <style>{'@media print { @page { margin: 16mm; } body, html, #root { background: #fff !important; color: #000 !important; } #root > div { background: #fff !important; } #terms-and-conditions-content { background: #fff !important; color: #000 !important; padding: 0 !important; } #terms-and-conditions-content article * { color: #000 !important; } #terms-and-conditions-content button, header, footer, nav { display: none !important; } h2 { break-after: avoid; } li, tr { break-inside: avoid; } table { border-collapse: collapse !important; } th, td { border: 1px solid #666 !important; } }'}</style>
    <article className="mx-auto w-full">
      <div className="mb-10 flex flex-wrap items-center justify-between gap-4 border-b border-[#d6d0c7] pb-6 dark:border-[#555]">
        <span className="text-xs uppercase tracking-[0.2em]">PurvaPhalguni · Legal</span>
        <button type="button" onClick={() => void openPolicyPdf(termsMarkdown, 'Terms and Conditions')} className="min-h-11 rounded-lg border border-[#aa9274] px-4 py-2 text-sm text-[#624523] transition-colors hover:bg-[#D9A87B]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#aa9274] dark:border-[#a58a69] dark:text-[#dfbd91]">Open / Print PDF</button>
      </div>
      {blocks.map((block, index) => {
        if (block.kind === 'heading') return <h2 key={index} className="mb-4 mt-9 font-serif text-xl leading-snug sm:text-2xl">{inline(block.text || '')}</h2>;
        if (block.kind === 'list') return <ul key={index} className="mb-5 list-disc space-y-2 pl-6 text-base leading-8 sm:text-lg">{block.items?.map((item, j) => <li key={j}>{inline(item)}</li>)}</ul>;
        if (block.kind === 'table') return <div key={index} className="mb-6 overflow-x-auto"><table className="w-full border-collapse text-left text-base"><thead><tr>{block.rows?.[0]?.map((cell, j) => <th key={j} scope="col" className="border border-[#ccc] bg-[#f3f1ed] p-3 font-semibold dark:border-[#555] dark:bg-[#282828]">{inline(cell)}</th>)}</tr></thead><tbody>{block.rows?.slice(1).map((row, j) => <tr key={j}>{row.map((cell, k) => <td key={k} className="border border-[#ccc] p-3 dark:border-[#555]">{inline(cell)}</td>)}</tr>)}</tbody></table></div>;
        return index === 0 ? <h1 key={index} className="mb-3 font-serif text-2xl font-semibold leading-tight sm:text-3xl">{inline(block.text || '')}</h1> : <p key={index} className="mb-5 text-base leading-8 sm:text-lg">{inline(block.text || '')}</p>;
      })}
    </article>
  </main>;
}
