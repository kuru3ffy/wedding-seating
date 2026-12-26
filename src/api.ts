import type { AppData } from "./types";
import { normalizeData } from "./lib";

/**
 * バックエンドAPIとの同期。
 * VITE_API_URL が設定されている場合のみ有効（未設定なら localStorage のみ）。
 * 認証は Google ログイン（ID token）で行う。
 */
const API_URL = import.meta.env.VITE_API_URL as string | undefined;

export const apiEnabled = Boolean(API_URL);

export class UnauthorizedError extends Error {}

// --- Google ログイン＋共同編集 ---
// VITE_GOOGLE_CLIENT_ID が設定されている場合のみ有効。
// ID token はブラウザ内に保存し、401（期限切れ等）で破棄して再ログインを促す。

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as
  | string
  | undefined;
const ID_TOKEN_KEY = "wedding-seating-google-token";

export const googleLoginEnabled = Boolean(API_URL && GOOGLE_CLIENT_ID);
export const googleClientId = GOOGLE_CLIENT_ID ?? "";

export type ProjectRole = "owner" | "editor" | "viewer";

export interface Me {
  email: string;
  name: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  role: ProjectRole;
  owner_email: string;
  updated_at: string;
}

export interface ProjectDetail {
  id: string;
  name: string;
  role: ProjectRole;
  owner_email: string;
  data: AppData | null;
  updated_at: string;
}

export interface ProjectMember {
  email: string;
  role: ProjectRole;
}

export function getIdToken(): string {
  return localStorage.getItem(ID_TOKEN_KEY) ?? "";
}

export function setIdToken(token: string): void {
  if (token) {
    localStorage.setItem(ID_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(ID_TOKEN_KEY);
  }
}

async function v2Fetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!API_URL) throw new Error("API URL is not configured");
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getIdToken()}`,
      ...(init.headers ?? {}),
    },
  });
  if (res.status === 401) throw new UnauthorizedError("unauthorized");
  if (!res.ok) throw new Error(`request failed: ${res.status}`);
  return (await res.json()) as T;
}

export function fetchMe(): Promise<Me> {
  return v2Fetch<Me>("/api/v2/me");
}

export function fetchProjects(): Promise<ProjectSummary[]> {
  return v2Fetch<ProjectSummary[]>("/api/v2/projects");
}

export function createProject(name: string): Promise<ProjectSummary> {
  return v2Fetch<ProjectSummary>("/api/v2/projects", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export async function fetchProject(id: string): Promise<ProjectDetail> {
  const proj = await v2Fetch<ProjectDetail>(
    `/api/v2/projects/${encodeURIComponent(id)}`,
  );
  return { ...proj, data: proj.data ? normalizeData(proj.data) : null };
}

export async function pushProjectData(
  id: string,
  data: AppData,
): Promise<void> {
  await v2Fetch(`/api/v2/projects/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify({ data }),
  });
}

export function fetchMembers(id: string): Promise<ProjectMember[]> {
  return v2Fetch<ProjectMember[]>(
    `/api/v2/projects/${encodeURIComponent(id)}/members`,
  );
}

export function inviteMember(
  id: string,
  email: string,
  role: "editor" | "viewer",
): Promise<ProjectMember & { project_id: string }> {
  return v2Fetch(`/api/v2/projects/${encodeURIComponent(id)}/members`, {
    method: "POST",
    body: JSON.stringify({ email, role }),
  });
}

export async function removeMember(id: string, email: string): Promise<void> {
  await v2Fetch(
    `/api/v2/projects/${encodeURIComponent(id)}/members/${encodeURIComponent(email)}`,
    { method: "DELETE" },
  );
}
