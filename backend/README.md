# 席次シミュレーター バックエンド

Go 製の API サーバー。アプリデータ（ゲスト・卓・配置案・ルール）を
プロジェクト単位で JSON ドキュメントとして保存する。

## API

| メソッド | パス | 内容 |
| --- | --- | --- |
| GET | `/health` | ヘルスチェック |
| GET | `/api/projects/{id}` | プロジェクトデータ取得（なければ404） |
| PUT | `/api/projects/{id}` | プロジェクトデータ保存（`{"data": {...}}`） |

上記は合言葉認証（移行期間用）。Google ログイン＋共同編集は v2 API
（`Authorization: Bearer <Google ID token>`、`GOOGLE_CLIENT_ID` と
PostgreSQL が必要。未設定時は 503）:

| メソッド | パス | 内容 |
| --- | --- | --- |
| GET | `/api/v2/me` | ログイン中のユーザー |
| GET | `/api/v2/projects` | 自分がメンバーのプロジェクト一覧 |
| POST | `/api/v2/projects` | プロジェクト作成（`{"name": "..."}`） |
| GET | `/api/v2/projects/{id}` | プロジェクト取得（メンバーのみ） |
| PUT | `/api/v2/projects/{id}` | データ保存（owner/editor のみ） |
| GET | `/api/v2/projects/{id}/members` | メンバー一覧（owner のみ） |
| POST | `/api/v2/projects/{id}/members` | 招待・ロール変更（owner のみ） |
| DELETE | `/api/v2/projects/{id}/members/{email}` | メンバー削除（owner のみ） |

## ローカル実行

ファイル保存（DB不要）:

```sh
go run .
```

PostgreSQL 付き（docker compose）:

```sh
docker compose up --build
```

環境変数:

- `DATABASE_URL`: PostgreSQL 接続文字列（例: `postgres://user:pass@host/db?sslmode=require`）。未設定ならファイル保存
- `DATA_FILE`: ファイル保存のパス（既定 `data.json`）
- `PORT`: 待受ポート（既定 `8080`）
- `ACCESS_TOKEN`: 合言葉（アクセストークン）。設定すると `/api/projects/*` に
  `Authorization: Bearer <token>` が必要になる。本番では必ず設定すること
- `GOOGLE_CLIENT_ID`: Google ログインの OAuth クライアントID。設定すると
  `/api/v2/*` が有効になる（PostgreSQL 必須。ファイル保存モードでは 503）

## デプロイ（Cloud Run + Neon 想定）

1. Neon で PostgreSQL を作成し、接続文字列を取得する
2. Cloud Run にこのディレクトリの Dockerfile でデプロイし、
   環境変数 `DATABASE_URL` に接続文字列、`ACCESS_TOKEN` に合言葉を設定する
   （どちらも Secret Manager 経由が望ましい）
3. フロントエンドのビルド時に `VITE_API_URL` へ Cloud Run の URL を設定する

テーブルは起動時に自動作成される（`schema.sql` 参照）。
