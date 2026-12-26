# 席次シミュレーター バックエンド

Go 製の API サーバー。アプリデータ（ゲスト・卓・配置案・ルール）を
プロジェクト単位で JSON ドキュメントとして PostgreSQL に保存する。
認証は Google ログイン（`Authorization: Bearer <Google ID token>`）。
`GOOGLE_CLIENT_ID` と PostgreSQL が必要で、未設定時は 503 を返す。

## API

| メソッド | パス | 内容 |
| --- | --- | --- |
| GET | `/health` | ヘルスチェック |
| GET | `/api/v2/me` | ログイン中のユーザー |
| GET | `/api/v2/projects` | 自分がメンバーのプロジェクト一覧 |
| POST | `/api/v2/projects` | プロジェクト作成（`{"name": "..."}`） |
| GET | `/api/v2/projects/{id}` | プロジェクト取得（メンバーのみ） |
| PUT | `/api/v2/projects/{id}` | データ保存（owner/editor のみ） |
| GET | `/api/v2/projects/{id}/members` | メンバー一覧（owner のみ） |
| POST | `/api/v2/projects/{id}/members` | 招待・ロール変更（owner のみ） |
| DELETE | `/api/v2/projects/{id}/members/{email}` | メンバー削除（owner のみ） |

## ローカル実行

PostgreSQL 付き（docker compose）:

```sh
docker compose up --build
```

環境変数:

- `DATABASE_URL`: PostgreSQL 接続文字列（例: `postgres://user:pass@host/db?sslmode=require`）
- `PORT`: 待受ポート（既定 `8080`）
- `GOOGLE_CLIENT_ID`: Google ログインの OAuth クライアントID。設定すると
  `/api/v2/*` が有効になる（PostgreSQL 必須）

## デプロイ（Cloud Run + Neon 想定）

1. Neon で PostgreSQL を作成し、接続文字列を取得する
2. Cloud Run にこのディレクトリの Dockerfile でデプロイし、
   環境変数 `DATABASE_URL` に接続文字列（Secret Manager 経由が望ましい）、
   `GOOGLE_CLIENT_ID` に OAuth クライアントIDを設定する
3. フロントエンドのビルド時に `VITE_API_URL` へ Cloud Run の URL を設定する

テーブルは起動時に自動作成される（`schema.sql` 参照）。
