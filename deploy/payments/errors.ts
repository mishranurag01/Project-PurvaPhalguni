/** Safe, stable error surface for the payment gateway Worker. */
export class PaymentGatewayError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfter?: number,
  ) {
    super(message);
    this.name = "PaymentGatewayError";
  }
}

export const unavailable = () =>
  new PaymentGatewayError(
    503,
    "payment_gateway_unavailable",
    "Payment is temporarily unavailable. Please retry shortly.",
    10,
  );

export const unauthorized = () =>
  new PaymentGatewayError(401, "unauthenticated", "Sign in to continue.");

export const forbidden = () =>
  new PaymentGatewayError(403, "forbidden", "This booking is not available.");

export const notFound = () =>
  new PaymentGatewayError(404, "not_found", "Payment attempt not found.");

export const invalidRequest = (message = "Invalid request.") =>
  new PaymentGatewayError(400, "invalid_request", message);

export const conflict = (message: string) =>
  new PaymentGatewayError(409, "conflict", message);

export const rateLimited = (message: string, retryAfter = 60) =>
  new PaymentGatewayError(429, "rate_limited", message, retryAfter);
