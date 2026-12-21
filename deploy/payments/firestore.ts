/**
 * Minimal Firestore REST client for the payment Worker: service-account auth,
 * short-lived token cache, read-write transactions, field-mask updates so a
 * payment write can never replace unrelated booking fields.
 */
import { fromBase64Url, toBase64Url, utf8 } from "./crypto";

export interface FirestoreRestOptions {
  projectId: string;
  clientEmail: string;
  privateKey: string;
  fetch: typeof fetch;
  clock?: () => number;
  root?: string;
  tokenUrl?: string;
}

export type FirestoreFields = Record<string, unknown>;

export interface FirestoreSnapshot {
  path: string;
  fields: FirestoreFields;
  updateTime: string;
}

interface EncodedValue {
  [kind: string]: unknown;
}

export type FirestoreWrite =
  | {
      update: {
        name: string;
        fields: Record<string, EncodedValue>;
      };
      updateMask: { fieldPaths: string[] };
      currentDocument: { updateTime: string } | { exists: false };
    }
  | { delete: string; currentDocument: { exists: true } };

export class FirestoreRest {
  private token: { value: string; expiresAt: number } | null = null;
  private readonly base: string;
  private readonly nameBase: string;
  private readonly clock: () => number;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: FirestoreRestOptions) {
    this.clock = options.clock ?? (() => Date.now());
    this.fetchImpl = options.fetch.bind(globalThis);
    const root = options.root ?? "https://firestore.googleapis.com/v1";
    this.base = `${root}/projects/${options.projectId}/databases/(default)/documents`;
    this.nameBase = `projects/${options.projectId}/databases/(default)/documents`;
  }

  private async accessToken(): Promise<string> {
    const now = this.clock();
    if (this.token && this.token.expiresAt - 30_000 > now) return this.token.value;
    const iat = Math.floor(now / 1000);
    const header = toBase64Url(
      utf8(JSON.stringify({ alg: "RS256", typ: "JWT" })),
    );
    const claims = toBase64Url(
      utf8(
        JSON.stringify({
          iss: this.options.clientEmail,
          scope: "https://www.googleapis.com/auth/datastore",
          aud: "https://oauth2.googleapis.com/token",
          iat,
          exp: iat + 3600,
        }),
      ),
    );
    const signature = await this.sign(utf8(`${header}.${claims}`));
    const assertion = `${header}.${claims}.${signature}`;
    const response = await this.fetchImpl(
      this.options.tokenUrl ?? "https://oauth2.googleapis.com/token",
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion,
        }).toString(),
      },
    );
    if (!response.ok)
      throw new Error(`Firestore service-account token failed (${response.status}).`);
    const payload = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!payload.access_token)
      throw new Error("Firestore service-account token missing.");
    this.token = {
      value: payload.access_token,
      expiresAt: now + (payload.expires_in ?? 3600) * 1000,
    };
    return this.token.value;
  }

  private signer: Promise<CryptoKey> | null = null;

  private async sign(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
    if (!this.signer) {
      const der = pemToDer(this.options.privateKey);
      this.signer = crypto.subtle.importKey(
        "pkcs8",
        der,
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["sign"],
      );
    }
    const key = await this.signer;
    const signature = await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      key,
      bytes,
    );
    return toBase64Url(new Uint8Array(signature));
  }

  private async authorized(
    path: string,
    init: RequestInit = {},
  ): Promise<Response> {
    const token = await this.accessToken();
    return this.fetchImpl(`${this.base}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });
  }

  documentName(path: string): string {
    return `${this.nameBase}/${path}`;
  }

  /**
   * Reads one document. A transactional read goes through `:batchGet`: the
   * REST `documents.get` accepts a `transaction` query parameter but the
   * Firestore emulator (1.22.0) never answers such a request, which stalls
   * every transaction in the integration tests. `:batchGet` is the documented
   * transactional read and behaves the same against the real service.
   */
  async getRaw(
    path: string,
    transaction?: string,
  ): Promise<FirestoreSnapshot | null> {
    if (transaction) {
      const response = await this.authorized(`:batchGet`, {
        method: "POST",
        body: JSON.stringify({
          documents: [this.documentName(encodeDocumentPath(path))],
          transaction,
        }),
      });
      if (!response.ok)
        throw new Error(`Firestore read failed (${response.status}).`);
      const results = (await response.json()) as Array<{
        found?: {
          fields?: Record<string, EncodedValue>;
          updateTime?: string;
        };
        missing?: string;
      }>;
      const [result] = results;
      if (!result || result.missing || !result.found) return null;
      if (!result.found.updateTime)
        throw new Error("Firestore read missing updateTime.");
      return {
        path,
        fields: decodeFields(result.found.fields ?? {}),
        updateTime: result.found.updateTime,
      };
    }
    const response = await this.authorized(`/${encodeDocumentPath(path)}`);
    if (response.status === 404) return null;
    if (!response.ok)
      throw new Error(`Firestore read failed (${response.status}).`);
    const body = (await response.json()) as {
      name?: string;
      fields?: Record<string, EncodedValue>;
      updateTime?: string;
    };
    if (!body.updateTime) throw new Error("Firestore read missing updateTime.");
    return {
      path,
      fields: decodeFields(body.fields ?? {}),
      updateTime: body.updateTime,
    };
  }

  async get(path: string): Promise<FirestoreSnapshot | null> {
    return this.getRaw(path);
  }

  async beginTransaction(): Promise<string> {
    const response = await this.authorized(`:beginTransaction`, {
      method: "POST",
      body: JSON.stringify({ options: { readWrite: {} } }),
    });
    if (!response.ok)
      throw new Error(`Firestore transaction start failed (${response.status}).`);
    const body = (await response.json()) as { transaction?: string };
    if (!body.transaction) throw new Error("Firestore transaction id missing.");
    return body.transaction;
  }

  async commit(
    transaction: string,
    writes: FirestoreWrite[],
  ): Promise<void> {
    const response = await this.authorized(`:commit`, {
      method: "POST",
      body: JSON.stringify({ transaction, writes }),
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      const error = new Error(
        `Firestore commit failed (${response.status}): ${detail}`,
      ) as Error & { retryable?: boolean };
      error.retryable = response.status === 409 || response.status >= 500;
      throw error;
    }
  }

  async rollback(transaction: string): Promise<void> {
    await this.authorized(`:rollback`, {
      method: "POST",
      body: JSON.stringify({ transaction }),
    });
  }

  async runTransaction<T>(
    work: (tx: FirestoreTransaction) => Promise<T>,
  ): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const id = await this.beginTransaction();
      const writes: FirestoreWrite[] = [];
      const tx = new FirestoreTransaction(this, id, writes);
      try {
        const result = await work(tx);
        await this.commit(id, writes);
        return result;
      } catch (error) {
        lastError = error;
        const retryable =
          (error as { retryable?: boolean }).retryable === true;
        await this.rollback(id).catch(() => undefined);
        if (!retryable) throw error;
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error("Firestore transaction aborted.");
  }
}

export class FirestoreTransaction {
  constructor(
    private readonly client: FirestoreRest,
    readonly id: string,
    private readonly writes: FirestoreWrite[],
  ) {}

  async get(path: string): Promise<FirestoreSnapshot | null> {
    const response = await (
      this.client as unknown as {
        getRaw(p: string, t: string): Promise<FirestoreSnapshot | null>;
      }
    ).getRaw(path, this.id);
    return response;
  }

  create(path: string, fields: FirestoreFields): void {
    this.writes.push({
      update: {
        name: this.client.documentName(path),
        fields: encodeFields(fields),
      },
      updateMask: { fieldPaths: Object.keys(fields) },
      currentDocument: { exists: false },
    });
  }

  update(path: string, fields: FirestoreFields, updateTime: string): void {
    this.writes.push({
      update: {
        name: this.client.documentName(path),
        fields: encodeFields(fields),
      },
      updateMask: { fieldPaths: Object.keys(fields) },
      currentDocument: { updateTime },
    });
  }

  delete(path: string): void {
    this.writes.push({
      delete: this.client.documentName(path),
      currentDocument: { exists: true },
    });
  }
}

function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace(/-----BEGIN [^-]+-----/g, "")
    .replace(/-----END [^-]+-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1)
    bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function encodeDocumentPath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}


export function encodeValue(value: unknown): EncodedValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Firestore number is not finite.");
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (typeof value === "boolean") return { booleanValue: value };
  if (Array.isArray(value))
    return { arrayValue: { values: value.map(encodeValue) } };
  if (typeof value === "object")
    return { mapValue: { fields: encodeFields(value as FirestoreFields) } };
  throw new Error("Unsupported Firestore value.");
}

export function encodeFields(
  fields: FirestoreFields,
): Record<string, EncodedValue> {
  const encoded: Record<string, EncodedValue> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    encoded[key] = encodeValue(value);
  }
  return encoded;
}

export function decodeValue(value: EncodedValue): unknown {
  if ("nullValue" in value) return null;
  if ("stringValue" in value) return value.stringValue as string;
  if ("integerValue" in value) return Number(value.integerValue as string);
  if ("doubleValue" in value) return Number(value.doubleValue as number);
  if ("booleanValue" in value) return Boolean(value.booleanValue);
  if ("timestampValue" in value) return String(value.timestampValue);
  if ("arrayValue" in value) {
    const list = (value.arrayValue as { values?: EncodedValue[] }).values ?? [];
    return list.map(decodeValue);
  }
  if ("mapValue" in value) {
    const map = (value.mapValue as { fields?: Record<string, EncodedValue> })
      .fields;
    return decodeFields(map ?? {});
  }
  return null;
}

export function decodeFields(
  fields: Record<string, EncodedValue>,
): FirestoreFields {
  const decoded: FirestoreFields = {};
  for (const [key, value] of Object.entries(fields))
    decoded[key] = decodeValue(value);
  return decoded;
}

export { fromBase64Url };
