package main

// v2 API（Google ログイン＋共同編集）の PostgreSQL 実装。

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

const v2Schema = `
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
		ON project_members (email);`

func (s *postgresStore) upsertUser(ctx context.Context, email, name string) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO users (email, name) VALUES ($1, $2)
		ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name`,
		email, name)
	return err
}

func (s *postgresStore) listProjects(ctx context.Context, email string) ([]projectSummary, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT p.id, p.name, m.role, p.owner_email, p.updated_at
		FROM projects_v2 p
		JOIN project_members m ON m.project_id = p.id
		WHERE m.email = $1
		ORDER BY p.updated_at DESC`, email)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []projectSummary
	for rows.Next() {
		var p projectSummary
		if err := rows.Scan(&p.ID, &p.Name, &p.Role, &p.OwnerEmail, &p.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *postgresStore) createProject(ctx context.Context, id, name, ownerEmail string) (time.Time, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return time.Time{}, err
	}
	defer tx.Rollback(ctx)
	var updatedAt time.Time
	if err := tx.QueryRow(ctx, `
		INSERT INTO projects_v2 (id, name, owner_email)
		VALUES ($1, $2, $3)
		RETURNING updated_at`, id, name, ownerEmail,
	).Scan(&updatedAt); err != nil {
		return time.Time{}, err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO project_members (project_id, email, role)
		VALUES ($1, $2, 'owner')`, id, ownerEmail); err != nil {
		return time.Time{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return time.Time{}, err
	}
	return updatedAt, nil
}

func (s *postgresStore) getProjectForMember(ctx context.Context, id, email string) (*projectDetail, error) {
	var p projectDetail
	err := s.pool.QueryRow(ctx, `
		SELECT p.id, p.name, p.owner_email, m.role, p.data, p.updated_at
		FROM projects_v2 p
		JOIN project_members m ON m.project_id = p.id
		WHERE p.id = $1 AND m.email = $2`, id, email,
	).Scan(&p.ID, &p.Name, &p.OwnerEmail, &p.Role, &p.Data, &p.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	return &p, nil
}

func (s *postgresStore) putProjectData(ctx context.Context, id string, data json.RawMessage) (time.Time, error) {
	var updatedAt time.Time
	err := s.pool.QueryRow(ctx, `
		UPDATE projects_v2 SET data = $2, updated_at = now()
		WHERE id = $1
		RETURNING updated_at`, id, data,
	).Scan(&updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return time.Time{}, errNotFound
	}
	if err != nil {
		return time.Time{}, err
	}
	return updatedAt, nil
}

func (s *postgresStore) listMembers(ctx context.Context, projectID string) ([]projectMember, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT email, role FROM project_members
		WHERE project_id = $1
		ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END, email`,
		projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []projectMember
	for rows.Next() {
		var m projectMember
		if err := rows.Scan(&m.Email, &m.Role); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (s *postgresStore) upsertMember(ctx context.Context, projectID, email, role string) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO project_members (project_id, email, role)
		VALUES ($1, $2, $3)
		ON CONFLICT (project_id, email) DO UPDATE SET role = EXCLUDED.role`,
		projectID, email, role)
	return err
}

func (s *postgresStore) deleteMember(ctx context.Context, projectID, email string) (bool, error) {
	tag, err := s.pool.Exec(ctx, `
		DELETE FROM project_members WHERE project_id = $1 AND email = $2`,
		projectID, email)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() > 0, nil
}
