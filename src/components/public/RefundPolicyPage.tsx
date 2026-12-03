import React from 'react';
import { downloadPolicyPdf, openPolicyPdf } from '../../shared/legalPolicyPdf';
import policyMarkdown from '../../content/legal/refund-policy.md?raw';

type Block = { kind: 'heading' | 'paragraph' | 'list' | 'table'; text?: string; level?: number; items?: string[]; rows?: string[][] };
const safeLink = (url: string) => /^(https:\/\/|mailto:)/i.test(url) ? url : '#';

function inline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const pattern = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*/g;
  let index = 0, match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > index) parts.push(text.slice(index, match.index));
    if (match[1] !== undefined) {
      const href = safeLink(match[2]);
      parts.push(<a key={match.index} href={href} className="underline decoration-[#D9A87B]/60 underline-offset-4 hover:text-[#D9A87B]">{match[1]}</a>);
    } else parts.push(<strong key={match.index}>{match[3]}</strong>);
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
      const rows: string[][] = [];
      const split = (value: string) => value.replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
      rows.push(split(line)); i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(split(lines[i++].trim()));
      blocks.push({ kind: 'table', rows }); continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i++].trim().replace(/^[-*]\s+/, ''));
        while (i < lines.length && !lines[i].trim()) i++;
      }
      blocks.push({ kind: 'list', items }); continue;
    }
    const paragraph: string[] = [line]; i++;
    while (i < lines.length && lines[i].trim() && !/^#{1,6}\s|^[-*]\s|^\|/.test(lines[i].trim())) paragraph.push(lines[i++].trim());
    blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
  }
  return blocks;
}

const blocks = parseMarkdown(policyMarkdown);

export default function RefundPolicyPage() {
  return <main id="refund-policy-content" className="refund-policy-page flex-1 px-5 py-10 sm:px-10 sm:py-14 lg:px-16 xl:px-20">
    <style>{`.refund-policy-page { color-scheme: light dark; background: #fff; color: #202020; }\n      .refund-policy-page article { color: inherit; background: transparent; width: 100%; }\n      .refund-policy-page article h2 { color: #624523; }\n      .refund-policy-page article p, .refund-policy-page article li, .refund-policy-page article td { color: inherit; }\n      .refund-policy-page .refund-policy-actions { border-color: #d6d0c7; }\n      .refund-policy-page .refund-policy-actions a, .refund-policy-page .refund-policy-actions button { color: #624523; border-color: #aa9274; }\n      .refund-policy-page table th { background: #f3f1ed; }\n      .refund-policy-page table th, .refund-policy-page table td { border-color: #ccc; }\n      @media (prefers-color-scheme: dark) {\n        .refund-policy-page { background: #171717; color: #f0ede8; }\n        .refund-policy-page article h2 { color: #dfbd91; }\n        .refund-policy-page .refund-policy-actions { border-color: #555; }\n        .refund-policy-page .refund-policy-actions a, .refund-policy-page .refund-policy-actions button { color: #dfbd91; border-color: #a58a69; }\n        .refund-policy-page table th { background: #282828; }\n        .refund-policy-page table th, .refund-policy-page table td { border-color: #555; }\n      }\n      .refund-policy-page article, .refund-policy-page article h1, .refund-policy-page article h2, .refund-policy-page article p, .refund-policy-page article li, .refund-policy-page article table, .refund-policy-page article th, .refund-policy-page article td { font-family: "Liberation Serif", "Times New Roman", "Nimbus Roman", Georgia, serif; }\n      .refund-policy-page article { font-size: 17px; }\n      .refund-policy-page .refund-policy-actions, .refund-policy-page .refund-policy-actions * { font-family: Inter, "Plus Jakarta Sans", system-ui, sans-serif; }\n      @media print {
      @page { margin: 16mm; }
      body, html, #root { background: white !important; color: black !important; }
      #root > div { background: white !important; }
      .refund-policy-page { background: white !important; color: black !important; padding: 0 !important; }
      .refund-policy-page article { max-width: none !important; border: 0 !important; box-shadow: none !important; padding: 0 !important; background: white !important; color: black !important; }
      .refund-policy-page article * { color: black !important; }
      .refund-policy-page table { border-collapse: collapse !important; }
      .refund-policy-page th, .refund-policy-page td { border: 1px solid #666 !important; }
      .refund-policy-page h2 { break-after: avoid; }
      .refund-policy-page tr { break-inside: avoid; }
      .refund-policy-actions, header, footer, nav, .refund-policy-page + * { display: none !important; }
    }`}</style>
    <article className="w-full">
      <div className="refund-policy-actions mb-10 flex flex-wrap items-center justify-between gap-4 border-b pb-6">
        <span className="text-xs uppercase tracking-[0.2em]">PurvaPhalguni · Legal</span>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => void openPolicyPdf(policyMarkdown, 'Refund Policy')} className="rounded-lg border border-[#D9A87B]/60 px-4 py-2 text-sm text-[#D9A87B] transition-colors hover:bg-[#D9A87B]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9A87B]">Open / Print PDF</button>
          <button type="button" onClick={() => void downloadPolicyPdf(policyMarkdown, 'Refund Policy')} className="rounded-lg border border-[#D9A87B]/60 px-4 py-2 text-sm text-[#D9A87B] transition-colors hover:bg-[#D9A87B]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9A87B]">Download PDF</button>
        </div>
      </div>
      {blocks.map((block, index) => {
        if (block.kind === 'heading') return <h2 key={index} className="mb-4 mt-9 text-xl leading-snug sm:text-2xl">{inline(block.text || '')}</h2>;
        if (block.kind === 'list') return <ul key={index} className="mb-5 list-disc space-y-2 pl-6 text-base leading-8 sm:text-lg">{block.items?.map((item, j) => <li key={j}>{inline(item)}</li>)}</ul>;
        if (block.kind === 'table') return <div key={index} className="mb-6 overflow-x-auto"><table className="w-full border-collapse text-left text-base"><thead><tr>{block.rows?.[0]?.map((cell, j) => <th key={j} scope="col" className="border p-3 font-semibold">{inline(cell)}</th>)}</tr></thead><tbody>{block.rows?.slice(1).map((row, j) => <tr key={j}>{row.map((cell, k) => <td key={k} className="border p-3">{inline(cell)}</td>)}</tr>)}</tbody></table></div>;
        return index === 0 ? <h1 key={index} className="mb-3 font-serif text-2xl font-semibold leading-tight sm:text-3xl">{inline(block.text || '')}</h1> : <p key={index} className="mb-5 text-base leading-8 sm:text-lg">{inline(block.text || '')}</p>;
      })}
    </article>
  </main>;
}
