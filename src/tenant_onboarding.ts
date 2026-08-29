import { createServer } from "node:http";
import { z } from "zod";
import { InfraiError, ingestTenantDocument, type SaaSDocument } from "./document_ingest.js";

export const onboardingRequest = z.object({
  tenantId: z.string().min(2).regex(/^[a-z0-9-]+$/),
  accountState: z.enum(["onboarding", "active", "suspended"]),
  document: z.object({
    documentId: z.string().min(1),
    title: z.string().min(1),
    body: z.string().min(1),
  }),
});

export function canIngest(state: z.infer<typeof onboardingRequest>["accountState"]): boolean {
  return state === "onboarding" || state === "active";
}

const server = createServer(async (request, response) => {
  if (request.method !== "POST" || request.url !== "/tenant-documents") {
    response.writeHead(404).end();
    return;
  }

  try {
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(Buffer.from(part));
    const input = onboardingRequest.parse(JSON.parse(Buffer.concat(parts).toString("utf8")));
    if (!canIngest(input.accountState)) {
      response.writeHead(409, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ error: "Account must be onboarding or active" }));
      return;
    }

    const apiKey = process.env.INFRAI_API_KEY;
    if (!apiKey) throw new Error("Set INFRAI_API_KEY before starting the service");
    const document: SaaSDocument = {
      documentId: input.document.documentId ?? "",
      tenantId: input.tenantId,
      accountState: input.accountState,
      title: input.document.title ?? "",
      body: input.document.body ?? "",
    };
    const result = await ingestTenantDocument(document, apiKey);
    response.writeHead(201, { "Content-Type": "application/json" });
    response.end(JSON.stringify(result));
  } catch (error) {
    const status = error instanceof z.ZodError ? 400
      : error instanceof InfraiError && error.status < 500 ? error.status
      : 500;
    const message = error instanceof Error ? error.message : "Request failed";
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ error: message }));
  }
});

if (process.env.NODE_ENV !== "test") {
  server.listen(Number(process.env.PORT ?? 3000), () => {
    console.log("Tenant document service listening on http://localhost:3000");
  });
}
