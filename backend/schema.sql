-- 席次シミュレーター DB スキーマ（PostgreSQL）
-- アプリデータ（ゲスト・卓・配置案・ルール）をプロジェクト単位で
-- JSONB ドキュメントとして保持する。起動時に自動作成される。

-- 合言葉認証（移行期間用）
CREATE TABLE IF NOT EXISTS projects (
    id         TEXT PRIMARY KEY,
    data       JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- v2: Google ログイン＋共同編集
CREATE TABLE IF NOT EXISTS users (
    email      TEXT PRIMARY KEY,
    name       TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS projects_v2 (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    owner_email TEXT NOT NULL,
    data        JSONB,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_members (
    project_id TEXT NOT NULL REFERENCES projects_v2(id) ON DELETE CASCADE,
    email      TEXT NOT NULL,
    role       TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
    PRIMARY KEY (project_id, email)
);

CREATE INDEX IF NOT EXISTS project_members_email_idx
    ON project_members (email);
