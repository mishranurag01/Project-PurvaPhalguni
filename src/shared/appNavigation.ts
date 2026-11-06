/** The same URL builder is used by SPA history, anchors and public assets. APIs stay at their origin root. */
export function stripAppBase(path: string, basePath = '/') {
  const base = '/' + basePath.split('/').filter(Boolean).join('/');
  return base !== '/' && (path === base || path.startsWith(base + '/') || path.startsWith(base + '?') || path.startsWith(base + '#'))
    ? path.slice(base.length) || '/' : path;
}
export function appHref(path: string, basePath = import.meta.env?.BASE_URL || '/') {
  if (!path.startsWith('/') || path.startsWith('//') || /^\/api(?:[/?#]|$)/.test(path)) return path;
  const base = '/' + basePath.split('/').filter(Boolean).join('/');
  const local = stripAppBase(path, base);
  const match = /^([^?#]*)(.*)$/.exec(local)!;
  const pathname = '/' + match[1].split('/').filter(Boolean).join('/');
  return (base === '/' ? '' : base) + pathname + match[2];
}
