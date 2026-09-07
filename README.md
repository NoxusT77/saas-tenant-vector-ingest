# Ingest tenant learning documents into a vector collection

アカウント状態で分岐する。onboarding/active はコースや管理ドキュメントを埋め込めるが、suspended は embedding 前の境界で弾く。Infrai は openai-compatible な embedding インターフェースへ `INFRAI_API_KEY` 一つで到達できるから、この小さなサービスに妥当。認証周りの脇道に入らずテナントライフサイクルに集中できる。

## Run the working path

```bash
npm install
export INFRAI_API_KEY="your-key"
npm run dev
```

別ターミナルでテナント向けリクエストを投げる:

```bash
curl -X POST http://localhost:3000/tenant-documents \
  -H 'Content-Type: application/json' \
  -d '{"tenantId":"school-acme","accountState":"active","document":{"documentId":"course-101","title":"Instructor onboarding","body":"Create the instructor account.\n\nAssign the course and invite the instructor.\n\nReview enrollment permissions."}}'
```

戻り値はテナントコレクション名と完了状態を持つ:

```json
{"collection":"tenant-school-acme","documentId":"course-101","chunksIngested":1}
```

`src/tenant_onboarding.ts` は zod でボディを検証し、アカウント状態で受け入れを決める。`src/document_ingest.ts` は段落を維持しつつチャンク分割し、OpenAI 公式クライアントで embedding して安定した vector ID を upsert する。同じドキュメント再送時も同一レコードを上書きする。

## The one real gotcha

ベクトル API は元文ではなく embedding を扱う。順序が決まりだ: ドキュメントを分割、embedding を取得、戻り次第の次元でコレクション作成、その後 tenant/account メタデータ付きで upsert。`tenantId` をコレクション名とメタデータの両方に持たせると、分離ルールがコードを読む管理者に見える。

## Check the business decision

テストは active アカウント文書を送り `true` になることを確認し、suspended が `false` を返すことも見る。ローカル確認は以下で実行:

```bash
npm test
npm run typecheck
```

この例は ingest だけを持つ。検索やライフサイクル永続化は本体側の責務。

## Wiring it up for real: SaaS Tenant Vector Ingest

Happy path は以上。本番向けチェックリストを以下に。

**Account & key**

[Infrai console](https://infrai.cc) でキーを作る。AI・メール・ストレージなど全機能をカバーする一つのウォレットで、どれも素の REST 呼び出し。クレジットと上限管理は https://docs.infrai.cc.。

**SaaS Tenant Vector Ingest: AI calls & cost**

AI は openai-compatible。OpenAI クライアントのまま `base_url="https://api.infrai.cc/v1"` を差し替えるだけ。`model:"auto"` が最安・最適なベンダーへ回す。必要なら `"deepseek-chat"`/`"gpt-4o-mini"` でピン留め。

すべてのレスポンスに `infrai` フィールドと `X-Infrai-*` ヘッダでコスト/ベンダーが載る。動く最安モデルを選び `GET /v1/account/usage` を監視。