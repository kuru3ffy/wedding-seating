-- 席次シミュレーター DB スキーマ（PostgreSQL）
-- アプリデータ（ゲスト・卓・配置案・ルール）をプロジェクト単位で
-- JSONB ドキュメントとして保持する。
CREATE TABLE IF NOT EXISTS projects (
    id         TEXT PRIMARY KEY,
    data       JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
