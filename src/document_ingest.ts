import OpenAI from "openai";

const INFRAI_BASE_URL = "https://api.infrai.cc";
const EMBEDDING_MODEL = "text-embedding-3-small";

export type SaaSDocument = {
  documentId: string;
  tenantId: string;
  accountState: "onboarding" | "active" | "suspended";
  title: string;
  body: string;
};

type Envelope<T> = {
  ok: boolean;
  data?: T;
  error?: { code?: string; message?: string };
  metadata?: unknown;
};

export class InfraiError extends Error {
  readonly status: number;
  readonly detail?: Envelope<unknown>["error"];

  constructor(
    message: string,
    status: number,
    detail?: Envelope<unknown>["error"],
  ) {
    super(message);
    this.name = "InfraiError";
    this.status = status;
    this.detail = detail;
  }
}

export function chunkDocument(document: SaaSDocument, maxCharacters = 700): string[] {
  const paragraphs = document.body.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = "";

  for (const paragraph of paragraphs) {
    if (current && current.length + paragraph.length + 2 > maxCharacters) {
      chunks.push(current);
      current = paragraph;
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function postEnvelope<T>(
  path: "/v1/vector/collection/create" | "/v1/vector/upsert",
  apiKey: string,
  body: Record<string, unknown>,
  idempotencyKey: string,
): Promise<T> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(`${INFRAI_BASE_URL}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(body),
    });
    const envelope = await response.json() as Envelope<T>;

    if (response.status === 429 && attempt < 3) {
      const retryAfter = Number(response.headers.get("retry-after"));
      const delayMs = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : 250 * (2 ** attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      continue;
    }
    if (!envelope.ok) {
      throw new InfraiError(
        envelope.error?.message ?? "Infrai rejected the request",
        response.status,
        envelope.error,
      );
    }
    if (response.status >= 500) {
      throw new InfraiError("Infrai transport request failed", response.status);
    }
    return envelope.data as T;
  }
  throw new InfraiError("Infrai request retry limit reached", 429);
}

export async function ingestTenantDocument(document: SaaSDocument, apiKey: string) {
  const openai = new OpenAI({ apiKey, baseURL: "https://api.infrai.cc/v1" });
  const collection = `tenant-${document.tenantId}`;
  const chunks = chunkDocument(document);
  if (chunks.length === 0) throw new Error("Document body must contain text");

  const embedded = await openai.embeddings.create({ model: EMBEDDING_MODEL, input: chunks });
  const dimension = embedded.data[0]?.embedding.length;
  if (!dimension) throw new Error("Embedding response contained no vectors");

  await postEnvelope("/v1/vector/collection/create", apiKey, {
    collection,
    dimension,
    metric: "cosine",
    metadata: { tenantId: document.tenantId, purpose: "learning-content" },
  }, `collection:${collection}`);

  const vectors = embedded.data.map((item, index) => ({
    id: `${document.documentId}:${index}`,
    values: item.embedding,
    metadata: {
      tenantId: document.tenantId,
      documentId: document.documentId,
      accountState: document.accountState,
      title: document.title,
      chunkIndex: index,
      text: chunks[index],
    },
  }));
  await postEnvelope("/v1/vector/upsert", apiKey, { collection, vectors }, `document:${document.documentId}`);

  return { collection, documentId: document.documentId, chunksIngested: vectors.length };
}
