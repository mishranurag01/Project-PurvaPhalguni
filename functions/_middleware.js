// Cloudflare Pages middleware: serve consistent, hostname-aware SEO and social metadata.
// Social crawlers receive complete metadata in the initial HTML response without running JavaScript.
const HOSTS = new Set(['test.purvaphalguni.com', 'purvaphalguni.com', 'www.purvaphalguni.com']);
const SITE_TITLE = 'PurvaPhalguni | Where Curiosity Meets the Cosmos';
const SITE_DESCRIPTION = 'Explore Vedic astrology, medical astrology, tarot, cartomancy and Ayurveda through PurvaPhalguni. Reflective guidance grounded in curiosity and responsibility.';

export async function onRequest(context) {
  const response = await context.next();
  const url = new URL(context.request.url);
  const host = url.hostname.toLowerCase();
  const contentType = response.headers.get('content-type') || '';

  if (!HOSTS.has(host) || !['/', '/index.html'].includes(url.pathname) ||
      response.status !== 200 || !contentType.includes('text/html')) {
    return response;
  }

  const canonicalHost = host === 'www.purvaphalguni.com' ? 'purvaphalguni.com' : host;
  const origin = `https://${canonicalHost}`;
  const image = `${origin}/og-cover.jpg`;
  const rewrite = new HTMLRewriter()
    .on('title', {
      element(element) { element.setInnerContent(SITE_TITLE); },
    })
    .on('meta[name]', {
      element(element) {
        const name = element.getAttribute('name');
        if (name === 'description' || name === 'twitter:description') element.setAttribute('content', SITE_DESCRIPTION);
        if (name === 'twitter:title') element.setAttribute('content', SITE_TITLE);
        if (name === 'twitter:image') element.setAttribute('content', image);
        if (name === 'twitter:image:alt') element.setAttribute('content', 'PurvaPhalguni celestial artwork');
      },
    })
    .on('meta[property]', {
      element(element) {
        const property = element.getAttribute('property');
        if (property === 'og:url') element.setAttribute('content', `${origin}/`);
        if (property === 'og:title') element.setAttribute('content', SITE_TITLE);
        if (property === 'og:description') element.setAttribute('content', SITE_DESCRIPTION);
        if (property === 'og:image' || property === 'og:image:secure_url') element.setAttribute('content', image);
        if (property === 'og:image:type') element.setAttribute('content', 'image/jpeg');
      },
    })
    .on('link[rel="canonical"]', {
      element(element) { element.setAttribute('href', `${origin}/`); },
    });

  return rewrite.transform(response);
}
