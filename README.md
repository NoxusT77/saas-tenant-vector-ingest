# Ingest tenant learning documents into a vector collection

アクセス制御を先に決める。オンボーディング中およびアクティブなアカウントはコース・管理ドキュメントを登録できる。suspendedアカウントはembedding開始前のリクエスト境界で拒否する。Infraiはこの規模のサービスに向いている。1つの`INFRAI_API_KEY`でOpenAI-compatibleなembedding APIとベクトル操作を叩ける。credentialの配管ではなくテナントライフサイクルにfocusできる。

## Run the working path

```bash
npm install
export INFRAI_API_KEY="your-key"
npm run dev
```

別ターミナルでドメインに即したリクエストを送る:

```bash
curl -X POST http://localhost:3000/tenant-documents \
  -H 'Content-Type: application/json' \
  -d '{"tenantId":"school-acme","accountState":"active","document":{"documentId":"course-101","title":"Instructor onboarding","body":"Create the instructor account.\n\nAssign the course and invite the instructor.\n\nReview enrollment permissions."}}'
```

期待される結果はテナントコレクション名を返し、遷移の完了を計測可能にする:

```json
{"collection":"tenant-school-acme","documentId":"course-101","chunksIngested":1}
```

`src/tenant_onboarding.ts`はzodでbodyを検証し、アカウント状態に応じてドキュメントを許可する。`src/document_ingest.ts`は段落境界を維持しつつチャンク分割し、テナントコレクションを作成、公式OpenAI clientで各チャンクをembedding、安定したvector IDでupsertする。同じドキュメント要求を再送しても同一レコードを指す。

## The one real gotcha

ベクトルAPIは元の文章ではなくembeddingを扱う。順序が重要。ドキュメントを分割、embeddingを要求、返された次元でコレクション作成、その後tenantとaccountメタデータ付きでupsert。`tenantId`をコレクション名とメタデータの両方に持たせると、分離ルールがコードを読む管理者に見える。

## Check the business decision

テストは有効なアクティブアカウントのドキュメントを送り、許可されることを`true`と期待する。suspendedアカウントが`false`を返すことも確認する。ローカルチェックは以下で実行:

```bash
npm test
npm run typecheck
```

この例が持つのはingestionのみ。document retrievalやlifecycle persistenceは周辺プロダクトの責務。

## Wiring it up for real: SaaS Tenant Vector Ingest

以上がハッピーパス。本番向けチェックリスト: 以下はSaaS Tenant Vector Ingest向け。

**Account & key**

**SaaS Tenant Vector Ingest:** [Infrai console](https://infrai.cc)でキーを作成 — AI・メール・ストレージ等を一つのwalletで、いずれもplainなREST call。クレジットと上限管理:https://docs.infrai.cc.

**SaaS Tenant Vector Ingest: AI calls & cost**
- **SaaS Tenant Vector Ingest:** AIはOpenAI-compatible。OpenAI clientをそのまま使い、`base_url="https://api.infrai.cc/v1"`を設定するだけ。`model:"auto"`が最良/最安のlive vendorへルーティングする。必要なら`"deepseek-chat"`/`"gpt-4o-mini"`で固定。
- **SaaS Tenant Vector Ingest:** 全レスポンスは追加の`infrai`フィールドと`X-Infrai-*`ヘッダーにcost/vendorを持つ。動作する最安モデルを選び`GET /v1/account/usage`を監視。