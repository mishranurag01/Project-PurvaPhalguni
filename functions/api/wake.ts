import { wakeRequest, type WakeEnvironment } from '../../deploy/staging/wake';

const STUDIO_HOSTS = new Set([
  'https://studio-purvaphalguni.pages.dev',
  'https://studio.purvaphalguni.com',
]);

const PUBLIC_HOSTS = new Set([
  'https://test.purvaphalguni.com',
]);

export function onRequest(context: {
  request: Request;
  env: WakeEnvironment;
}): Promise<Response> {
  const origin = new URL(context.request.url).origin;

  if (!STUDIO_HOSTS.has(origin) && !PUBLIC_HOSTS.has(origin)) {
    return Promise.resolve(new Response(
      JSON.stringify({ error: 'Endpoint unavailable' }),
      {
        status: 404,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      },
    ));
  }

  return wakeRequest(
    context.request,
    context.env,
    fetch,
    { studio: STUDIO_HOSTS.has(origin) },
  );
}
