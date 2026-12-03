import React from 'react';
import privacyMarkdown from '../../content/legal/PurvaPhalguni_Privacy_Policy_Final.md?raw';
import { openPolicyPdf } from '../../shared/legalPolicyPdf';

type Block = {
  kind: 'heading' | 'paragraph' | 'list' | 'table';
  text?: string;
  level?: number;
  items?: string[];
  rows?: string[][];
};

const safeLink = (url: string) => /^(https:\/\/|mailto:)/i.test(url) ? url : '#';

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const pattern = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*/g;
  let index = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > index) parts.push(text.slice(index, match.index));

    if (match[1] !== undefined) {
      parts.push(
        <a
          key={match.index}
          href={safeLink(match[2])}
          className="underline decoration-[#D9A87B]/60 underline-offset-4 hover:text-[#D9A87B]"
        >
          {match[1]}
        </a>,
      );
    } else {
      parts.push(<strong key={match.index}>{match[3]}</strong>);
    }

    index = pattern.lastIndex;
  }

  if (index < text.length) parts.push(text.slice(index));
  return parts;
}

function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) {
      index += 1;
      continue;
    }

    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2] });
      index += 1;
      continue;
    }

    if (
      line.startsWith('|') &&
      index + 1 < lines.length &&
      /^\|?\s*:?-{3,}/.test(lines[index + 1].trim())
    ) {
      const splitRow = (value: string) =>
        value.replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());

      const rows = [splitRow(line)];
      index += 2;

      while (index < lines.length && lines[index].trim().startsWith('|')) {
        rows.push(splitRow(lines[index].trim()));
        index += 1;
      }

      blocks.push({ kind: 'table', rows });
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];

      while (index < lines.length && /^[-*]\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^[-*]\s+/, ''));
        index += 1;
      }

      blocks.push({ kind: 'list', items });
      continue;
    }

    const paragraph = [line];
    index += 1;

    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,6})\s|^[-*]\s|^\|/.test(lines[index].trim())
    ) {
      paragraph.push(lines[index].trim());
      index += 1;
    }

    blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
  }

  return blocks;
}

const policyBlocks = parseMarkdown(privacyMarkdown);

export default function PrivacyPolicyPage() {
  return (
    <main
      id="privacy-policy-content"
      className="flex-1 bg-white px-5 py-10 text-[#202020] sm:px-10 sm:py-14 lg:px-16 xl:px-20 dark:bg-[#171717] dark:text-[#f0ede8]"
    >
      <style>{`
        @media print {
          @page { margin: 16mm; }
          body, html, #root { background: #fff !important; color: #000 !important; }
          #root > div { background: #fff !important; }
          #privacy-policy-content { background: #fff !important; color: #000 !important; padding: 0 !important; }
          #privacy-policy-content article * { color: #000 !important; }
          #privacy-policy-content button, header, footer, nav { display: none !important; }
          #privacy-policy-content h2 { break-after: avoid; }
          #privacy-policy-content li, #privacy-policy-content tr { break-inside: avoid; }
          #privacy-policy-content table { border-collapse: collapse !important; }
          #privacy-policy-content th, #privacy-policy-content td { border: 1px solid #666 !important; }
        }
      `}</style>

      <article className="mx-auto w-full">
        <div className="mb-10 flex flex-wrap items-center justify-between gap-4 border-b border-[#d6d0c7] pb-6 dark:border-[#555]">
          <span className="text-xs uppercase tracking-[0.2em]">PurvaPhalguni · Legal</span>
          <button
            type="button"
            onClick={() => void openPolicyPdf(privacyMarkdown, 'Privacy Policy')}
            className="min-h-11 rounded-lg border border-[#aa9274] px-4 py-2 text-sm text-[#624523] transition-colors hover:bg-[#D9A87B]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#aa9274] dark:border-[#a58a69] dark:text-[#dfbd91]"
          >
            Open / Print PDF
          </button>
        </div>

        {policyBlocks.map((block, blockIndex) => {
          if (block.kind === 'heading') {
            return (
              <h2 key={blockIndex} className="mb-4 mt-9 font-serif text-xl leading-snug sm:text-2xl">
                {renderInline(block.text || '')}
              </h2>
            );
          }

          if (block.kind === 'list') {
            return (
              <ul key={blockIndex} className="mb-5 list-disc space-y-2 pl-6 text-base leading-8 sm:text-lg">
                {block.items?.map((item, itemIndex) => (
                  <li key={itemIndex}>{renderInline(item)}</li>
                ))}
              </ul>
            );
          }

          if (block.kind === 'table') {
            return (
              <div key={blockIndex} className="mb-6 overflow-x-auto">
                <table className="w-full border-collapse text-left text-base">
                  <thead>
                    <tr>
                      {block.rows?.[0]?.map((cell, cellIndex) => (
                        <th
                          key={cellIndex}
                          scope="col"
                          className="border border-[#ccc] bg-[#f3f1ed] p-3 font-semibold dark:border-[#555] dark:bg-[#282828]"
                        >
                          {renderInline(cell)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows?.slice(1).map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {row.map((cell, cellIndex) => (
                          <td key={cellIndex} className="border border-[#ccc] p-3 dark:border-[#555]">
                            {renderInline(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }

          return blockIndex === 0 ? (
            <h1 key={blockIndex} className="mb-3 font-serif text-2xl font-semibold leading-tight sm:text-3xl">
              {renderInline(block.text || '')}
            </h1>
          ) : (
            <p key={blockIndex} className="mb-5 text-base leading-8 sm:text-lg">
              {renderInline(block.text || '')}
            </p>
          );
        })}
      </article>
    </main>
  );
}
