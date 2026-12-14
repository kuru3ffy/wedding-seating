package main

import (
	"context"
	"encoding/json"
	"os"
	"sync"
	"time"
)

// fileStore は開発用のファイル保存。プロジェクトIDごとにJSONを保持する。
type fileStore struct {
	path string
	mu   sync.Mutex
}

type fileRecord struct {
	Data      json.RawMessage `json:"data"`
	UpdatedAt time.Time       `json:"updated_at"`
}

func newFileStore(path string) *fileStore {
	return &fileStore{path: path}
}

func (s *fileStore) load() (map[string]fileRecord, error) {
	raw, err := os.ReadFile(s.path)
	if os.IsNotExist(err) {
		return map[string]fileRecord{}, nil
	}
	if err != nil {
		return nil, err
	}
	records := map[string]fileRecord{}
	if err := json.Unmarshal(raw, &records); err != nil {
		return nil, err
	}
	return records, nil
}

func (s *fileStore) get(_ context.Context, id string) (json.RawMessage, time.Time, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	records, err := s.load()
	if err != nil {
		return nil, time.Time{}, err
	}
	rec, ok := records[id]
	if !ok {
		return nil, time.Time{}, errNotFound
	}
	return rec.Data, rec.UpdatedAt, nil
}

func (s *fileStore) put(_ context.Context, id string, data json.RawMessage) (time.Time, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	records, err := s.load()
	if err != nil {
		return time.Time{}, err
	}
	now := time.Now().UTC()
	records[id] = fileRecord{Data: data, UpdatedAt: now}
	raw, err := json.Marshal(records)
	if err != nil {
		return time.Time{}, err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o644); err != nil {
		return time.Time{}, err
	}
	if err := os.Rename(tmp, s.path); err != nil {
		return time.Time{}, err
	}
	return now, nil
}
