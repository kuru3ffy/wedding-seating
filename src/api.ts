import type { AppData } from "./types";

/**
 * バックエンドAPIとの同期。
 * VITE_API_URL が設定されている場合のみ有効（未設定なら localStorage のみ）。
 */
const API_URL = import.meta.env.VITE_API_URL as string | undefined;
const PROJECT_ID = "default";

export const apiEnabled = Boolean(API_URL);

export async function fetchRemoteData(): Promise<AppData | null> {
  if (!API_URL) return null;
  const res = await fetch(`${API_URL}/api/projects/${PROJECT_ID}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
  const body = (await res.json()) as { data: AppData };
  return body.data;
}

export async function pushRemoteData(data: AppData): Promise<void> {
  if (!API_URL) return;
  const res = await fetch(`${API_URL}/api/projects/${PROJECT_ID}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data }),
  });
  if (!res.ok) throw new Error(`push failed: ${res.status}`);
}
