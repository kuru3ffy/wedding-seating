# 席次シミュレーター バックエンド

Go 製の API サーバー。アプリデータ（ゲスト・卓・配置案・ルール）を
プロジェクト単位で JSON ドキュメントとして保存する。

## API

| メソッド | パス | 内容 |
| --- | --- | --- |
| GET | `/health` | ヘルスチェック |
| GET | `/api/projects/{id}` | プロジェクトデータ取得（なければ404） |
| PUT | `/api/projects/{id}` | プロジェクトデータ保存（`{"data": {...}}`） |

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

## デプロイ（Cloud Run + Neon 想定）

1. Neon で PostgreSQL を作成し、接続文字列を取得する
2. Cloud Run にこのディレクトリの Dockerfile でデプロイし、
   環境変数 `DATABASE_URL` に接続文字列、`ACCESS_TOKEN` に合言葉を設定する
   （どちらも Secret Manager 経由が望ましい）
3. フロントエンドのビルド時に `VITE_API_URL` へ Cloud Run の URL を設定する

テーブルは起動時に自動作成される（`schema.sql` 参照）。
