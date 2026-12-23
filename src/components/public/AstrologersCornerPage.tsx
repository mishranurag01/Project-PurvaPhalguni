import React from 'react';
import { ArrowLeft } from 'lucide-react';
import celestialQueryEngineHtml from './astrologers-corner/CelestialQueryEngine.html?raw';

interface AstrologersCornerPageProps {
  onBack: () => void;
}

/**
 * Hosts the standalone Celestial Query Engine from its source-controlled HTML file.
 * The engine markup and styles stay source-controlled; its script and fonts load as same-origin assets so the site CSP can remain strict.
 */
export default function AstrologersCornerPage({ onBack }: AstrologersCornerPageProps) {
  const engineDocument = celestialQueryEngineHtml.replace(
    '<head>',
    `<head>\n  <base href="${import.meta.env.BASE_URL}astrologers-corner/" />`,
  );

  return (
    <main className="flex w-full flex-1 flex-col bg-[#080D18]">
      <div className="shrink-0 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-lg border border-[#D9A87B]/35 px-4 py-2 text-sm text-[#E7C18D] transition-colors hover:bg-[#D9A87B]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9A87B]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Observatory
        </button>
      </div>
      <iframe
        title="PurvaPhalguni Celestial Query Engine"
        srcDoc={engineDocument}
        sandbox="allow-scripts allow-forms allow-downloads"
        loading="eager"
        referrerPolicy="strict-origin-when-cross-origin"
        className="block w-full flex-1 border-0 bg-[#f5f2eb]"
        style={{ height: 'calc(100vh - 7rem)', minHeight: '720px' }}
      />
    </main>
  );
}
