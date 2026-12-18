package main

// v2 API: Google ログイン＋共同編集。
// 認証は Google ID token を tokeninfo エンドポイントで検証する。
// GOOGLE_CLIENT_ID 未設定、またはファイル保存モードでは 503 を返す。
// 既存の合言葉エンドポイント（/api/projects/{id}）とは独立している。

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

type googleUser struct {
	Email string
	Name  string
}

type projectSummary struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	Role       string    `json:"role"`
	OwnerEmail string    `json:"owner_email"`
	UpdatedAt  time.Time `json:"updated_at"`
}

type projectDetail struct {
	ID         string
	Name       string
	OwnerEmail string
	Role       string
	Data       json.RawMessage
	UpdatedAt  time.Time
}

type projectMember struct {
	Email string `json:"email"`
	Role  string `json:"role"`
}

// v2Store は v2 API 用の保存層。PostgreSQL 実装のみ（ファイル保存モードでは nil）。
type v2Store interface {
	upsertUser(ctx context.Context, email, name string) error
	listProjects(ctx context.Context, email string) ([]projectSummary, error)
	createProject(ctx context.Context, id, name, ownerEmail string) (time.Time, error)
	// getProjectForMember はメンバーでなければ errNotFound を返す。
	getProjectForMember(ctx context.Context, id, email string) (*projectDetail, error)
	putProjectData(ctx context.Context, id string, data json.RawMessage) (time.Time, error)
	listMembers(ctx context.Context, projectID string) ([]projectMember, error)
	upsertMember(ctx context.Context, projectID, email, role string) error
	deleteMember(ctx context.Context, projectID, email string) (bool, error)
}

type ctxKey int

const userCtxKey ctxKey = iota

func userFromContext(ctx context.Context) googleUser {
	u, _ := ctx.Value(userCtxKey).(googleUser)
	return u
}

var emailPattern = regexp.MustCompile(`^[^@\s]+@[^@\s]+\.[^@\s]+$`)

func normalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

// --- Google ID token 検証 ---

type tokenCacheEntry struct {
	user    googleUser
	expires time.Time
}

type tokenVerifier struct {
	clientID string
	client   *http.Client
	mu       sync.Mutex
	cache    map[string]tokenCacheEntry
}

func newTokenVerifier(clientID string) *tokenVerifier {
	return &tokenVerifier{
		clientID: clientID,
		client:   &http.Client{Timeout: 10 * time.Second},
		cache:    map[string]tokenCacheEntry{},
	}
}

func (v *tokenVerifier) verify(ctx context.Context, idToken string) (googleUser, error) {
	sum := sha256.Sum256([]byte(idToken))
	key := hex.EncodeToString(sum[:])
	now := time.Now()

	v.mu.Lock()
	if ent, ok := v.cache[key]; ok && now.Before(ent.expires) {
		v.mu.Unlock()
		return ent.user, nil
	}
	v.mu.Unlock()

	endpoint := "https://oauth2.googleapis.com/tokeninfo?id_token=" + url.QueryEscape(idToken)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return googleUser{}, err
	}
	res, err := v.client.Do(req)
	if err != nil {
		return googleUser{}, fmt.Errorf("tokeninfo request: %w", err)
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if err != nil {
		return googleUser{}, err
	}
	if res.StatusCode != http.StatusOK {
		return googleUser{}, errors.New("tokeninfo rejected the token")
	}
	var info struct {
		Aud           string          `json:"aud"`
		Email         string          `json:"email"`
		EmailVerified json.RawMessage `json:"email_verified"`
		Name          string          `json:"name"`
		Exp           string          `json:"exp"`
	}
	if err := json.Unmarshal(body, &info); err != nil {
		return googleUser{}, err
	}
	// email_verified は文字列 "true" の場合と真偽値の場合がある。
	verified := string(info.EmailVerified) == `"true"` || string(info.EmailVerified) == "true"
	if info.Aud != v.clientID || !verified || info.Email == "" {
		return googleUser{}, errors.New("token audience or email verification mismatch")
	}
	user := googleUser{Email: normalizeEmail(info.Email), Name: info.Name}

	expires := now.Add(5 * time.Minute)
	if expUnix, err := strconv.ParseInt(info.Exp, 10, 64); err == nil {
		if exp := time.Unix(expUnix, 0); exp.Before(expires) {
			expires = exp
		}
	}
	if expires.After(now) {
		v.mu.Lock()
		if len(v.cache) > 1000 {
			v.cache = map[string]tokenCacheEntry{}
		}
		v.cache[key] = tokenCacheEntry{user: user, expires: expires}
		v.mu.Unlock()
	}
	return user, nil
}

// requireGoogle は v2 API の認証ミドルウェア。
func (s *server) requireGoogle(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s.verifier == nil || s.v2 == nil {
			writeError(w, http.StatusServiceUnavailable, "google login is not configured")
			return
		}
		auth := r.Header.Get("Authorization")
		idToken, ok := strings.CutPrefix(auth, "Bearer ")
		if !ok || strings.TrimSpace(idToken) == "" {
			writeError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		user, err := s.verifier.verify(r.Context(), strings.TrimSpace(idToken))
		if err != nil {
			writeError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		ctx := context.WithValue(r.Context(), userCtxKey, user)
		next(w, r.WithContext(ctx))
	}
}

// --- ハンドラ ---

func (s *server) v2Me(w http.ResponseWriter, r *http.Request) {
	user := userFromContext(r.Context())
	if err := s.v2.upsertUser(r.Context(), user.Email, user.Name); err != nil {
		log.Printf("v2 upsert user: %v", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"email": user.Email,
		"name":  user.Name,
	})
}

func (s *server) v2ListProjects(w http.ResponseWriter, r *http.Request) {
	user := userFromContext(r.Context())
	projects, err := s.v2.listProjects(r.Context(), user.Email)
	if err != nil {
		log.Printf("v2 list projects: %v", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if projects == nil {
		projects = []projectSummary{}
	}
	writeJSON(w, http.StatusOK, projects)
}

func (s *server) v2CreateProject(w http.ResponseWriter, r *http.Request) {
	user := userFromContext(r.Context())
	var payload struct {
		Name string `json:"name"`
	}
	if err := decodeJSONBody(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, `expected {"name": "..."}`)
		return
	}
	name := strings.TrimSpace(payload.Name)
	if name == "" || len([]rune(name)) > 100 {
		writeError(w, http.StatusBadRequest, "invalid project name")
		return
	}
	if err := s.v2.upsertUser(r.Context(), user.Email, user.Name); err != nil {
		log.Printf("v2 upsert user: %v", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	id, err := randomProjectID()
	if err != nil {
		log.Printf("v2 random id: %v", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	updatedAt, err := s.v2.createProject(r.Context(), id, name, user.Email)
	if err != nil {
		log.Printf("v2 create project: %v", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	writeJSON(w, http.StatusCreated, projectSummary{
		ID:         id,
		Name:       name,
		Role:       "owner",
		OwnerEmail: user.Email,
		UpdatedAt:  updatedAt,
	})
}

func (s *server) v2GetProject(w http.ResponseWriter, r *http.Request) {
	user := userFromContext(r.Context())
	id := r.PathValue("id")
	if !projectIDPattern.MatchString(id) {
		writeError(w, http.StatusBadRequest, "invalid project id")
		return
	}
	proj, err := s.v2.getProjectForMember(r.Context(), id, user.Email)
	if errors.Is(err, errNotFound) {
		writeError(w, http.StatusNotFound, "project not found")
		return
	}
	if err != nil {
		log.Printf("v2 get project %s: %v", id, err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	var data json.RawMessage
	if len(proj.Data) > 0 {
		data = proj.Data
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":          proj.ID,
		"name":        proj.Name,
		"role":        proj.Role,
		"owner_email": proj.OwnerEmail,
		"data":        data,
		"updated_at":  proj.UpdatedAt.Format(time.RFC3339),
	})
}

func (s *server) v2PutProject(w http.ResponseWriter, r *http.Request) {
	user := userFromContext(r.Context())
	id := r.PathValue("id")
	if !projectIDPattern.MatchString(id) {
		writeError(w, http.StatusBadRequest, "invalid project id")
		return
	}
	proj, err := s.v2.getProjectForMember(r.Context(), id, user.Email)
	if errors.Is(err, errNotFound) {
		writeError(w, http.StatusNotFound, "project not found")
		return
	}
	if err != nil {
		log.Printf("v2 get project %s: %v", id, err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if proj.Role == "viewer" {
		writeError(w, http.StatusForbidden, "viewers cannot edit")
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
	updatedAt, err := s.v2.putProjectData(r.Context(), id, payload.Data)
	if err != nil {
		log.Printf("v2 put project %s: %v", id, err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":         id,
		"updated_at": updatedAt.Format(time.RFC3339),
	})
}

// v2OwnerProject は owner 権限を確認してプロジェクトを返す。
// 失敗時はレスポンスを書いて nil を返す。
func (s *server) v2OwnerProject(w http.ResponseWriter, r *http.Request) *projectDetail {
	user := userFromContext(r.Context())
	id := r.PathValue("id")
	if !projectIDPattern.MatchString(id) {
		writeError(w, http.StatusBadRequest, "invalid project id")
		return nil
	}
	proj, err := s.v2.getProjectForMember(r.Context(), id, user.Email)
	if errors.Is(err, errNotFound) {
		writeError(w, http.StatusNotFound, "project not found")
		return nil
	}
	if err != nil {
		log.Printf("v2 get project %s: %v", id, err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return nil
	}
	if proj.Role != "owner" {
		writeError(w, http.StatusForbidden, "only the owner can manage members")
		return nil
	}
	return proj
}

func (s *server) v2ListMembers(w http.ResponseWriter, r *http.Request) {
	proj := s.v2OwnerProject(w, r)
	if proj == nil {
		return
	}
	members, err := s.v2.listMembers(r.Context(), proj.ID)
	if err != nil {
		log.Printf("v2 list members %s: %v", proj.ID, err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if members == nil {
		members = []projectMember{}
	}
	writeJSON(w, http.StatusOK, members)
}

func (s *server) v2UpsertMember(w http.ResponseWriter, r *http.Request) {
	proj := s.v2OwnerProject(w, r)
	if proj == nil {
		return
	}
	var payload struct {
		Email string `json:"email"`
		Role  string `json:"role"`
	}
	if err := decodeJSONBody(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, `expected {"email": "...", "role": "editor|viewer"}`)
		return
	}
	email := normalizeEmail(payload.Email)
	if !emailPattern.MatchString(email) {
		writeError(w, http.StatusBadRequest, "invalid email")
		return
	}
	if payload.Role != "editor" && payload.Role != "viewer" {
		writeError(w, http.StatusBadRequest, "role must be editor or viewer")
		return
	}
	if email == proj.OwnerEmail {
		writeError(w, http.StatusBadRequest, "cannot change the owner's role")
		return
	}
	if err := s.v2.upsertMember(r.Context(), proj.ID, email, payload.Role); err != nil {
		log.Printf("v2 upsert member %s: %v", proj.ID, err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"project_id": proj.ID,
		"email":      email,
		"role":       payload.Role,
	})
}

func (s *server) v2DeleteMember(w http.ResponseWriter, r *http.Request) {
	proj := s.v2OwnerProject(w, r)
	if proj == nil {
		return
	}
	email := normalizeEmail(r.PathValue("email"))
	if email == proj.OwnerEmail {
		writeError(w, http.StatusBadRequest, "cannot remove the owner")
		return
	}
	deleted, err := s.v2.deleteMember(r.Context(), proj.ID, email)
	if err != nil {
		log.Printf("v2 delete member %s: %v", proj.ID, err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	if !deleted {
		writeError(w, http.StatusNotFound, "member not found")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func decodeJSONBody(w http.ResponseWriter, r *http.Request, v any) error {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBodyBytes))
	if err != nil {
		return err
	}
	return json.Unmarshal(body, v)
}

func randomProjectID() (string, error) {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}
