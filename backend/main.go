// 席次シミュレーター バックエンド API
//
// プロジェクト単位でアプリデータ（ゲスト・卓・配置案・ルール）を
// JSON ドキュメントとして保存する。DATABASE_URL があれば PostgreSQL、
// なければローカルファイルに保存する（開発用）。
package main

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"regexp"
	"time"
)

const maxBodyBytes = 2 << 20 // 2MB

var projectIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

type store interface {
	get(ctx context.Context, id string) (json.RawMessage, time.Time, error)
	put(ctx context.Context, id string, data json.RawMessage) (time.Time, error)
}

var errNotFound = errors.New("not found")

type server struct {
	store store
	token string
	// v2（Google ログイン＋共同編集）。ファイル保存モードでは v2 が nil、
	// GOOGLE_CLIENT_ID 未設定では verifier が nil で、どちらも 503 になる。
	v2       v2Store
	verifier *tokenVerifier
}

func main() {
	ctx := context.Background()
	var st store
	var v2 v2Store
	if url := os.Getenv("DATABASE_URL"); url != "" {
		pg, err := newPostgresStore(ctx, url)
		if err != nil {
			log.Fatalf("postgres: %v", err)
		}
		defer pg.close()
		st = pg
		v2 = pg
		log.Println("storage: postgres")
	} else {
		path := os.Getenv("DATA_FILE")
		if path == "" {
			path = "data.json"
		}
		st = newFileStore(path)
		log.Printf("storage: file (%s)", path)
	}

	token := os.Getenv("ACCESS_TOKEN")
	if token == "" {
		log.Println("passphrase API: ACCESS_TOKEN is not set; /api/projects returns 503")
	}
	s := &server{store: st, token: token, v2: v2}
	if clientID := os.Getenv("GOOGLE_CLIENT_ID"); clientID != "" {
		s.verifier = newTokenVerifier(clientID)
		log.Println("google login: enabled")
	} else {
		log.Println("google login: GOOGLE_CLIENT_ID is not set; /api/v2 returns 503")
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", s.health)
	mux.HandleFunc("GET /api/projects/{id}", s.requireToken(s.getProject))
	mux.HandleFunc("PUT /api/projects/{id}", s.requireToken(s.putProject))
	mux.HandleFunc("GET /api/v2/me", s.requireGoogle(s.v2Me))
	mux.HandleFunc("GET /api/v2/projects", s.requireGoogle(s.v2ListProjects))
	mux.HandleFunc("POST /api/v2/projects", s.requireGoogle(s.v2CreateProject))
	mux.HandleFunc("GET /api/v2/projects/{id}", s.requireGoogle(s.v2GetProject))
	mux.HandleFunc("PUT /api/v2/projects/{id}", s.requireGoogle(s.v2PutProject))
	mux.HandleFunc("GET /api/v2/projects/{id}/members", s.requireGoogle(s.v2ListMembers))
	mux.HandleFunc("POST /api/v2/projects/{id}/members", s.requireGoogle(s.v2UpsertMember))
	mux.HandleFunc("DELETE /api/v2/projects/{id}/members/{email}", s.requireGoogle(s.v2DeleteMember))

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	log.Printf("listening on :%s", port)
	log.Fatal(http.ListenAndServe(":"+port, cors(mux)))
}

// requireToken は合言葉（アクセストークン）認証。
// ACCESS_TOKEN が設定されている場合、Authorization: Bearer <token> を要求する。
// ACCESS_TOKEN が空の場合は合言葉API自体を無効化し、503 を返す
// （認証なしで開いてしまう事故を防ぐ。Googleログイン移行後の停止にも使う）。
func (s *server) requireToken(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s.token == "" {
			writeError(w, http.StatusServiceUnavailable, "passphrase API is disabled")
			return
		}
		got := r.Header.Get("Authorization")
		want := "Bearer " + s.token
		if subtle.ConstantTimeCompare([]byte(got), []byte(want)) != 1 {
			writeError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		next(w, r)
	}
}

func cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin == "https://kuru3ffy.github.io" ||
			origin == "http://localhost:5173" ||
			origin == "http://127.0.0.1:5173" {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *server) health(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (s *server) getProject(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !projectIDPattern.MatchString(id) {
		writeError(w, http.StatusBadRequest, "invalid project id")
		return
	}
	data, updatedAt, err := s.store.get(r.Context(), id)
	if errors.Is(err, errNotFound) {
		writeError(w, http.StatusNotFound, "project not found")
		return
	}
	if err != nil {
		log.Printf("get %s: %v", id, err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":         id,
		"data":       data,
		"updated_at": updatedAt.Format(time.RFC3339),
	})
}

func (s *server) putProject(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !projectIDPattern.MatchString(id) {
		writeError(w, http.StatusBadRequest, "invalid project id")
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBodyBytes))
	if err != nil {
		writeError(w, http.StatusRequestEntityTooLarge, "body too large")
		return
	}
	var payload struct {
		Data json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(body, &payload); err != nil || len(payload.Data) == 0 {
		writeError(w, http.StatusBadRequest, `expected {"data": {...}}`)
		return
	}
	if !json.Valid(payload.Data) {
		writeError(w, http.StatusBadRequest, "data is not valid JSON")
		return
	}
	updatedAt, err := s.store.put(r.Context(), id, payload.Data)
	if err != nil {
		log.Printf("put %s: %v", id, err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":         id,
		"updated_at": updatedAt.Format(time.RFC3339),
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}
