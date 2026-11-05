/** Production launcher: do not accidentally expose development/prototype APIs by default. */
process.env.NODE_ENV ||= "production";
await import("../server");
export {};
