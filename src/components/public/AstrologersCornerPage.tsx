import React, { useEffect, useRef } from 'react';
import celestialQueryEngineHtml from './astrologers-corner/CelestialQueryEngine.html?raw';

/**
 * Hosts the source-controlled engine without creating a second scrolling viewport.
 * The sandboxed document reports its content height; the parent owns page scrolling.
 */
export default function AstrologersCornerPage() {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const engineDocument = celestialQueryEngineHtml.replace(
    '<head>',
    `<head>\n  <base href="${import.meta.env.BASE_URL}astrologers-corner/" />`,
  );

  useEffect(() => {
    const resizeEngine = (event: MessageEvent) => {
      const frame = iframeRef.current;
      if (event.source !== frame?.contentWindow || event.data?.type !== 'purvaphalguni:engine-height') return;
      const height = Number(event.data.height);
      if (!Number.isFinite(height) || height < 320 || height > 20000) return;
      frame.style.height = `${Math.ceil(height)}px`;
    };
    window.addEventListener('message', resizeEngine);
    return () => window.removeEventListener('message', resizeEngine);
  }, []);

  return (
    <main className="w-full flex-none bg-[#080D18]">
      <iframe
        ref={iframeRef}
        title="PurvaPhalguni Astrologer's Corner"
        srcDoc={engineDocument}
        sandbox="allow-scripts allow-forms allow-downloads"
        scrolling="no"
        loading="eager"
        referrerPolicy="strict-origin-when-cross-origin"
        className="block w-full border-0 bg-[#f5f2eb]"
        style={{ height: '1200px', overflow: 'hidden' }}
      />
    </main>
  );
}
