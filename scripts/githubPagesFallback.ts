/** GitHub Pages has no SPA rewrites. Boot the same app from its 404 document without changing the URL. */
export function githubPagesFallback(indexHtml: string, static404: string, base: string) {
  const body = /<body[^>]*>([\s\S]*)<\/body>/.exec(static404)?.[1] || '';
  const fallback = body.replace('href="/"', `href="${base}"`);
  return indexHtml.replace('</head>', '<meta name="robots" content="noindex">\n</head>')
    .replace('<div id="root"></div>', `<div id="root">${fallback}</div>`);
}
