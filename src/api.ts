import type { AppData } from "./types";

/**
 * バックエンドAPIとの同期。
 * VITE_API_URL が設定されている場合のみ有効（未設定なら localStorage のみ）。
 * 合言葉（アクセストークン）はブラウザ内に保存して Authorization ヘッダーで送る。
 */
const API_URL = import.meta.env.VITE_API_URL as string | undefined;
const PROJECT_ID = "default";
const TOKEN_KEY = "wedding-seating-token";

export const apiEnabled = Boolean(API_URL);

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) ?? "";
}

export function setToken(token: string): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

function authHeaders(): Record<string, string> {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export class UnauthorizedError extends Error {}

export async function fetchRemoteData(): Promise<AppData | null> {
  if (!API_URL) return null;
  const res = await fetch(`${API_URL}/api/projects/${PROJECT_ID}`, {
    headers: authHeaders(),
  });
  if (res.status === 404) return null;
  if (res.status === 401) throw new UnauthorizedError("unauthorized");
  if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
  const body = (await res.json()) as { data: AppData };
  return body.data;
}

export async function pushRemoteData(data: AppData): Promise<void> {
  if (!API_URL) return;
  const res = await fetch(`${API_URL}/api/projects/${PROJECT_ID}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ data }),
  });
  if (res.status === 401) throw new UnauthorizedError("unauthorized");
  if (!res.ok) throw new Error(`push failed: ${res.status}`);
}
