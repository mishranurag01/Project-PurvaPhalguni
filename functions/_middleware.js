// Cloudflare Pages middleware: serve hostname-specific social metadata in HTML.
// Social crawlers do not reliably execute client-side JavaScript.
const HOSTS = new Set(['test.purvaphalguni.com', 'purvaphalguni.com', 'www.purvaphalguni.com']);
const SOCIAL_PROPERTIES = new Set(['og:url', 'og:image', 'og:image:secure_url']);
const SOCIAL_NAMES = new Set(['twitter:image']);

export async function onRequest(context) {
  const response = await context.next();
  const url = new URL(context.request.url);
  const host = url.hostname.toLowerCase();
  const contentType = response.headers.get('content-type') || '';

  if (!HOSTS.has(host) || !['/', '/index.html'].includes(url.pathname) ||
      response.status !== 200 || !contentType.includes('text/html')) {
    return response;
  }

  const origin = `https://${host}`;
  const image = `${origin}/og-cover.png`;
  const rewrite = new HTMLRewriter()
    .on('meta[property]', {
      element(element) {
        const property = element.getAttribute('property');
        if (property === 'og:url') element.setAttribute('content', `${origin}/`);
        if (property === 'og:image' || property === 'og:image:secure_url') {
          element.setAttribute('content', image);
        }
      },
    })
    .on('meta[name]', {
      element(element) {
        if (element.getAttribute('name') === 'twitter:image') {
          element.setAttribute('content', image);
        }
      },
    })
    .on('link[rel="canonical"]', {
      element(element) {
        element.setAttribute('href', `${origin}/`);
      },
    });

  return rewrite.transform(response);
}
