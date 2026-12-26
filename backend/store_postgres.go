package main

import (
	"context"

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
	if _, err := pool.Exec(ctx, v2Schema); err != nil {
		pool.Close()
		return nil, err
	}
	return &postgresStore{pool: pool}, nil
}

func (s *postgresStore) close() { s.pool.Close() }
