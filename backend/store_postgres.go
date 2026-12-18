package main

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// postgresStore は PostgreSQL（Neon 等）への保存。
// スキーマは schema.sql を参照。起動時にテーブルがなければ作成する。
type postgresStore struct {
	pool *pgxpool.Pool
}

func newPostgresStore(ctx context.Context, url string) (*postgresStore, error) {
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		return nil, err
	}
	if _, err := pool.Exec(ctx, `
		CREATE TABLE IF NOT EXISTS projects (
			id         TEXT PRIMARY KEY,
			data       JSONB NOT NULL,
			updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
		)`); err != nil {
		pool.Close()
		return nil, err
	}
	if _, err := pool.Exec(ctx, v2Schema); err != nil {
		pool.Close()
		return nil, err
	}
	return &postgresStore{pool: pool}, nil
}

func (s *postgresStore) close() { s.pool.Close() }

func (s *postgresStore) get(ctx context.Context, id string) (json.RawMessage, time.Time, error) {
	var data json.RawMessage
	var updatedAt time.Time
	err := s.pool.QueryRow(ctx,
		`SELECT data, updated_at FROM projects WHERE id = $1`, id,
	).Scan(&data, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, time.Time{}, errNotFound
	}
	if err != nil {
		return nil, time.Time{}, err
	}
	return data, updatedAt, nil
}

func (s *postgresStore) put(ctx context.Context, id string, data json.RawMessage) (time.Time, error) {
	var updatedAt time.Time
	err := s.pool.QueryRow(ctx, `
		INSERT INTO projects (id, data, updated_at)
		VALUES ($1, $2, now())
		ON CONFLICT (id) DO UPDATE
		SET data = EXCLUDED.data, updated_at = now()
		RETURNING updated_at`, id, data,
	).Scan(&updatedAt)
	if err != nil {
		return time.Time{}, err
	}
	return updatedAt, nil
}
