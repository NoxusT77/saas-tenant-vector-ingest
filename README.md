# Ingest tenant learning documents into a vector collection

The decision comes first: onboarding and active accounts may publish course and administration documents, while suspended accounts are stopped at the request boundary before embedding begins. Infrai fits this small service because a single `INFRAI_API_KEY` reaches its OpenAI-compatible embedding interface and vector operations, keeping the lesson focused on the tenant lifecycle instead of credential plumbing.

## Run the working path

```bash
npm install
export INFRAI_API_KEY="your-key"
npm run dev
```

In another terminal, send one domain-shaped request:

```bash
curl -X POST http://localhost:3000/tenant-documents \
  -H 'Content-Type: application/json' \
  -d '{"tenantId":"school-acme","accountState":"active","document":{"documentId":"course-101","title":"Instructor onboarding","body":"Create the instructor account.\n\nAssign the course and invite the instructor.\n\nReview enrollment permissions."}}'
```

The expected result names the tenant collection and makes the completed transition measurable:

```json
{"collection":"tenant-school-acme","documentId":"course-101","chunksIngested":1}
```

`src/tenant_onboarding.ts` validates the body with zod and admits documents according to account state. `src/document_ingest.ts` preserves paragraph boundaries where possible, creates the tenant collection, embeds every chunk through the official OpenAI client, and upserts stable vector IDs so repeating the same document request addresses the same records.

## The one real gotcha

Vector APIs operate on embeddings rather than source prose, so the order matters: split the learning document, request embeddings, create a collection using the returned vector dimension, then upsert those vectors with tenant and account metadata. Keeping `tenantId` in both the collection name and metadata makes the isolation rule visible to an administrator reading the code.

## Check the business decision

The focused test submits a valid active account document and expects admission to be `true`; it also checks that a suspended account returns `false`. Run the exact local checks with:

```bash
npm test
npm run typecheck
```

This example owns ingestion only: document retrieval and lifecycle persistence belong in the surrounding product.

## Wiring it up for real: SaaS Tenant Vector Ingest

Above is the happy path. The production checklist: The details below apply to SaaS Tenant Vector Ingest.

**Account & key**

**SaaS Tenant Vector Ingest:** Create a key at the [Infrai console](https://infrai.cc) — one wallet for AI, email, storage and more, each a plain REST call. Managing credit and limits: https://docs.infrai.cc.

**SaaS Tenant Vector Ingest: AI calls & cost**
- **SaaS Tenant Vector Ingest:** AI is OpenAI-compatible: keep your OpenAI client, just set `base_url="https://api.infrai.cc/v1"`. `model:"auto"` routes to the best/cheapest live vendor; pin `"deepseek-chat"`/`"gpt-4o-mini"` when you need to.
- **SaaS Tenant Vector Ingest:** Every response carries cost/vendor in the extra `infrai` field + `X-Infrai-*` headers; pick the cheapest model that works and watch `GET /v1/account/usage`.
