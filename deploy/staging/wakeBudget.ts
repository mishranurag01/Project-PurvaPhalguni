/** Internal service binding only. No public route, secrets, network or storage. */
export interface BudgetEnvironment {
  PER_CLIENT: { limit(options: { key: string }): Promise<{ success: boolean }> };
  TOTAL: { limit(options: { key: string }): Promise<{ success: boolean }> };
}
export async function wakeBudget(request: Request, env: BudgetEnvironment) {
  if (request.method !== 'POST' || new URL(request.url).pathname !== '/limit') return new Response(null, { status: 404 });
  try {
    const client = request.headers.get('X-Wake-Client') || 'unknown';
    if (client.length > 128) return new Response(null, { status: 400 });
    const allowed = await env.PER_CLIENT.limit({ key: client });
    if (!allowed.success) return new Response(null, { status: 429 });
    const total = await env.TOTAL.limit({ key: 'wake-total' });
    return new Response(null, { status: total.success ? 204 : 429 });
  } catch { return new Response(null, { status: 503 }); }
}
export default { fetch: wakeBudget };
