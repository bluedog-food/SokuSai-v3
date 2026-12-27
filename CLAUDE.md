# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

SokuSai は、ファンが1日1機の紙飛行機を飛ばし、推し（YouTubeチャンネル）の公開ページ「夜空」に星として残していくサービス。推し側はログイン不要。画面の文言、コメント、ログ、テスト名、ドキュメントはすべて日本語で書く。

## コマンド

Node.js 24以上と pnpm を使う。リンターは導入していない。

```bash
pnpm db:dev                     # 開発用PostgreSQL（embedded-postgres、ポート54329、.pgdata/）を起動し、マイグレーションも適用
pnpm dev                        # 開発サーバー（http://localhost:5173）。.env が必要（.env.example を参照）
pnpm start:worker               # 定期処理とキャッシュ消去のworker。pnpm dev では起動しない
pnpm build && pnpm start        # 本番ビルドを Express で起動（ポート3000）
pnpm typecheck                  # ルートの型生成（react-router typegen）と tsc
pnpm db:generate                # server/db/schema.ts の変更からマイグレーションを生成
pnpm db:migrate                 # DATABASE_URL のDBへ適用（pg-boss のキューも用意する）
pnpm operator grant <メール>    # 運営者の権限を付与（revoke で解除）。対象者は先に一度ログインしておく

pnpm test                                             # 単体とDBのテスト
pnpm exec vitest run --project unit                   # 単体だけ（DB不要）
pnpm exec vitest run tests/db/planes.test.ts -t 午前3時  # ファイルとテスト名で絞る
pnpm build && pnpm test:e2e                           # E2Eは本番ビルドを検査するため、変更のたびに build が必要
pnpm exec playwright test tests/e2e/fold.spec.ts
```

`SOKUSAI_LAB=1` を付けると、DBやAPIキーなしで `pnpm start` でき、`/lab/sky` で夜空の描画を試せる（開発サーバーでは常に開ける）。

## ドキュメント

仕様の正はリポジトリ直下の文書。コード中の「仕様書 6.2」や「F-1」「Q4」は、これらの節番号、機能番号、論点番号を指す。

- `仕様書.md`: 実装粒度の仕様（API、エラーコード、データモデル、処理の手順、上限値）。まずここを見る
- `機能定義.md`: 業務ルールと機能番号（A-1〜F-4）
- `企画書-2nd.md`: 体験の意図（`企画書.md` は初版）
- `技術スタック.md`: 技術の選定理由と見送った候補。新しいSaaS、Redis、オブジェクトストレージには依存しない方針

挙動を変えるときは、該当する節も合わせて直す。

## 構成

TypeScriptの単一アプリとPostgreSQL 1台。web（`server/index.ts`）と worker（`worker/index.ts`）は同じDockerイメージを別のコマンドで起動する。

- `domain/`: ブラウザとサーバーで共有する純粋な処理（URLの正規化、星のキーと配置、天の川の濃さ、夜空のパス）
- `server/`: DB、認証、YouTube、ジョブ。業務処理は `server/services/`
- `app/`: React Router（Framework mode）。ルートは `app/routes.ts` に明示する。loader/action は入力の確認と回数制限をして `server/services/` を呼ぶだけの薄い層
- `worker/`: pg-boss の起動と間隔の指定だけ。中身は `server/jobs/periodic.ts`

`server/`、`worker/`、`scripts/`、`domain/` はビルドせず、Node.js の型の除去でそのまま実行する。そのため相対importには `.ts` / `.tsx` を付け、enum やパラメータプロパティなど消去できない構文は使わない。`app/` のルートだけが Vite でビルドされる。

### 失敗の扱い

利用者に伝える失敗は `AppError`（`server/errors.ts`）を投げる。APIでは `app/api.server.ts` の `api()`、画面では `app/http.server.ts` の `failure()` が応答に変換し、想定外の例外はそのまま投げる。コードを増やすときは `app/messages.ts` に文言も足す。

## 守るべき不変条件

複数のファイルにまたがり、破っても気づきにくいもの。

### 日付と飛行

- 「今日」は日本時間の午前3時で区切り、DB関数 `sokusai_date(now())` だけで計算する。アプリや端末の時計で判定しない。記念日の判定も `is_anniversary` で行う。テストでは `fly` や `getPaper` の `now` 引数を差し替える
- 1日1機は `planes` の一意制約で守る。`requestId` による再送は最初の結果を返す。`planes` の追加と `plane_count` / `special_count` の加算は同じトランザクションで行う
- 星の総数、`planes.id`、飛ばした日、利用者の情報は画面にもAPIにも出さない。星は `planes.id` 由来の8文字のキーで示し、位置はブラウザ側でキーから計算する

### 夜空の状態（`channels.status`: open / hidden / closed / detached）

- 状態の切り替えは `server/services/sky-state.ts` に集約する。ロックは必ず `lockClosures`、夜空の行、申請の行の順に取る
- YouTubeへの照会結果は、登録、検索、申請、定期更新のどれでも `applyCheckResult`（`check-result.ts`）を通して反映し、`withRetry` で包む
- 照会結果は `found` / `not_found` / `unavailable` を区別する。`not_found` が3日続くと夜空が閉じて元に戻せないため、API障害、枠切れ、想定外の応答は必ず `unavailable` にする。夜空の `missing_count` を増やすのは、チャンネルIDで照会したときだけ
- YouTube APIは `server/youtube/client.ts` だけから、`reserveUnit` で枠を確保したうえで呼ぶ。DBのトランザクション中には呼ばない
- `hidden`、`closed`、存在しない夜空は、閲覧者から区別できないようにする

### YouTube由来のデータとログ

- 保存してよいのは `youtube_channel_id` と `handle` だけで、最終更新から30日以内に消す（29日で `detached` か `closed` にする）
- この2つとニックネームは、ログ、ジョブの引数、運営者の操作記録に書かない。夜空はUUIDで示す。例外は `cache-purge` の引数だけ
- 例外を記録するときは `describeError`、URLは `redactPath` を通す。Drizzleの例外はSQLの引数を含むため、そのまま出力しない

### キャッシュ

- 公開する夜空の応答だけがCDNにキャッシュされる（`sharedCache`）。それ以外は `no-store` が既定で、`app/entry.server.tsx` と `server/index.ts` が補う
- キャッシュする応答には、ログイン状態や `Set-Cookie` を含めない。自分の星は `/api/skies/:id/mine` で別に取得する
- 夜空のURLは `domain/sky-path.ts` で組み立てる。キャッシュされるURLを増やしたら `allCachePaths` にも足す。漏れると、非公開にした夜空がCDNに残る
- キャッシュの消去は `enqueuePurge` で、状態の変更と同じトランザクションに登録する

### CSP

本番ビルドでだけ、`app/entry.server.tsx` がHTMLを作り終えてからインラインスクリプトのハッシュを計算して付ける。`style-src 'self'` のためHTMLにインラインの `style` 属性は書けず、`data:` のフォントも読み込めない。開発サーバーでは違反に気づけないため、E2Eで確認する。

## テスト

- DBテストは embedded-postgres を使い、Dockerは不要。`TEST_PG_URL` を指定すると既存のPostgreSQLを使う。ファイルごとに `useDatabase()`（`tests/db/helpers.ts`）でマイグレーション済みの独立したDBを作り、YouTube APIは `useFakeYoutube()` で模擬する
- E2Eは `tests/e2e/server.ts` が、使い捨てのDB、偽のYouTube API、本番ビルドのサーバーをまとめて起動する。Googleの画面は通れないため、`login()`（`tests/e2e/database.ts`）でセッションを直接作る

## 画面のデザイン

デジタル庁デザインシステム（DADS）のTailwindテーマに従う（仕様書 3.3）。色と文字はその値から選び、ボタンは原則として無効にせず、押せない理由を文で示す。夜空に重ねる文字と操作部品は白い面の上に置く。
