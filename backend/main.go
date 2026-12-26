// 席次シミュレーター バックエンド API
//
// プロジェクト単位でアプリデータ（ゲスト・卓・配置案・ルール）を
// JSON ドキュメントとして PostgreSQL に保存する。
// 認証は Google ログイン（v2 API）で行う。
package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"regexp"
)

const maxBodyBytes = 2 << 20 // 2MB

var projectIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

var errNotFound = errors.New("not found")

type server struct {
	// v2（Google ログイン＋共同編集）。DATABASE_URL 未設定では v2 が nil、
	// GOOGLE_CLIENT_ID 未設定では verifier が nil で、どちらも 503 になる。
	v2       v2Store
	verifier *tokenVerifier
}

func main() {
	ctx := context.Background()
	var v2 v2Store
	if url := os.Getenv("DATABASE_URL"); url != "" {
		pg, err := newPostgresStore(ctx, url)
		if err != nil {
			log.Fatalf("postgres: %v", err)
		}
		defer pg.close()
		v2 = pg
		log.Println("storage: postgres")
	} else {
		log.Println("storage: DATABASE_URL is not set; /api/v2 returns 503")
	}
	s := &server{v2: v2}
	if clientID := os.Getenv("GOOGLE_CLIENT_ID"); clientID != "" {
		s.verifier = newTokenVerifier(clientID)
		log.Println("google login: enabled")
	} else {
		log.Println("google login: GOOGLE_CLIENT_ID is not set; /api/v2 returns 503")
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", s.health)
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

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}
