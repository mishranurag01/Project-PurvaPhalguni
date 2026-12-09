import { PaymentGatewayError, unavailable } from "./errors";

export interface HttpContext {
  requestId: string;
  origin: string | null;
}

export function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      ...headers,
    },
  });
}

export function corsHeaders(
  request: Request,
  allowedOrigins: readonly string[],
): Record<string, string> {
  const origin = request.headers.get("origin");
  if (origin && allowedOrigins.includes(origin)) {
    return {
      "access-control-allow-origin": origin,
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "authorization, content-type, idempotency-key",
      "access-control-max-age": "600",
      vary: "origin",
    };
  }
  return { vary: "origin" };
}

export function originAllowed(
  request: Request,
  allowedOrigins: readonly string[],
): boolean {
  const origin = request.headers.get("origin");
  return origin === null || allowedOrigins.includes(origin);
}

export async function readJsonBody(
  request: Request,
  maxBytes = 8 * 1024,
): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes)
    throw new PaymentGatewayError(413, "payload_too_large", "Request too large.");
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes)
    throw new PaymentGatewayError(413, "payload_too_large", "Request too large.");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new PaymentGatewayError(400, "invalid_request", "Malformed JSON.");
  }
}

export function errorResponse(
  error: unknown,
  headers: Record<string, string>,
): Response {
  if (error instanceof PaymentGatewayError) {
    const extra: Record<string, string> = {};
    if (error.retryAfter !== undefined)
      extra["retry-after"] = String(Math.ceil(error.retryAfter));
    return jsonResponse(
      error.status,
      { error: { code: error.code, message: error.message } },
      { ...headers, ...extra },
    );
  }
  // Keep the public error deliberately generic, but retain a safe diagnostic
  // category in Worker logs so backend failures can be fixed without exposing
  // credentials, customer data, tokens, request bodies, or provider responses.
  const name = error instanceof Error ? error.name : "UnknownError";
  const message = error instanceof Error ? error.message : "";
  const firestoreFailure = /^(Firestore (?:service-account token|read|transaction start|commit) failed) \((\d{3})\)/.exec(message);
  const category = firestoreFailure
    ? `${firestoreFailure[1]}:${firestoreFailure[2]}`
    : message === "Firestore service-account token missing."
      ? "firestore_token_missing"
      : message === "Firestore transaction id missing."
        ? "firestore_transaction_id_missing"
        : name === "OperationError"
          ? "web_crypto_operation_error"
          : name === "DataError"
            ? "web_crypto_data_error"
            : `unexpected_${name.slice(0, 40)}`;
  const safeDetail = message
    .replace(/Bearer\\s+\\S+/gi, "Bearer [REDACTED]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/gi, "[email]")
    .replace(/-----BEGIN[\\s\\S]*?-----END[^-]+-----/g, "[private key]")
    .replace(/\\b[A-Za-z0-9_-]{80,}\\b/g, "[redacted]")
    .slice(0, 180);
  console.error("payment_gateway_internal_failure", { name, category, detail: safeDetail });

  const fallback = unavailable();
  return jsonResponse(
    fallback.status,
    { error: { code: fallback.code, message: fallback.message } },
    { ...headers, "retry-after": String(fallback.retryAfter ?? 10) },
  );
}

export async function withTimeout<T>(
  operation: () => Promise<T>,
  milliseconds: number,
  message = "The payment provider did not respond in time.",
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new PaymentGatewayError(504, "upstream_timeout", message, 5)),
          milliseconds,
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
