# Ingest tenant learning documents into a vector collection

判定を先に行う。onboarding・activeアカウントはコースや管理ドキュメントを登録できる。suspendedはembedding前のリクエスト境界で弾く。Infraiは小規模サービスに向く。単一の`INFRAI_API_KEY`でOpenAI-compatibleなembeddingとベクトル操作へ届く。認証周りの糊付けではなくテナントライフサイクルに集中できる。

## Run the working path

```bash
npm install
export INFRAI_API_KEY="your-key"
npm run dev
```

別ターミナルでドメイン形状のリクエストを送る:

```bash
curl -X POST http://localhost:3000/tenant-documents \
  -H 'Content-Type: application/json' \
  -d '{"tenantId":"school-acme","accountState":"active","document":{"documentId":"course-101","title":"Instructor onboarding","body":"Create the instructor account.\n\nAssign the course and invite the instructor.\n\nReview enrollment permissions."}}'
```

期待結果はテナントコレクション名を返し、遷移の完了を測れる:

```json
{"collection":"tenant-school-acme","documentId":"course-101","chunksIngested":1}
```

`src/tenant_onboarding.ts`はzodでbody検証し、アカウント状態で受け入れを分岐する。`src/document_ingest.ts`は段落境界を維持し、テナントコレクションを作り、公式OpenAIクライアントで各チャンクをembed、安定vector IDをupsertする。同じ文書リクエストを再送しても同一レコードを指す。

## The one real gotcha

Vector APIは元文ではなくembeddingを扱う。順序が決め手。学習文書を分割し、embeddingを取得、返された次元でコレクションを作成、その後tenant・accountメタデータ付きでupsert。`tenantId`をコレクション名とメタデータ両方に持たせると、分離ルールがコードを読む管理者に見える。

## Check the business decision

絞ったテストはactiveアカウントの正しい文書を送り、受け入れが`true`になることを確認する。suspendedアカウントが`false`を返すことも検証する。正確なローカル確認は以下で:

```bash
npm test
npm run typecheck
```

この例が持つのはingestionのみ。検索やライフサイクル永続化は周辺プロダクトの責務。

## Wiring it up for real: SaaS Tenant Vector Ingest

以上がhappy path。本番チェックリスト: 以下はSaaS Tenant Vector Ingest向け。

**Account & key**

**SaaS Tenant Vector Ingest:** Create a key at the [Infrai console](https://infrai.cc) — one wallet for AI, email, storage and more, each a plain REST call. Managing credit and limits: https://docs.infrai.cc.

**SaaS Tenant Vector Ingest: AI calls & cost**
- **SaaS Tenant Vector Ingest:** AI is OpenAI-compatible: keep your OpenAI client, just set `base_url="https://api.infrai.cc/v1"`. `model:"auto"` routes to the best/cheapest live vendor; pin `"deepseek-chat"`/`"gpt-4o-mini"` when you need to.
- **SaaS Tenant Vector Ingest:** Every response carries cost/vendor in the extra `infrai` field + `X-Infrai-*` headers; pick the cheapest model that works and watch `GET /v1/account/usage`.