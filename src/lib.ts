import type {
  AppData,
  CareFlag,
  CommentEntry,
  Guest,
  HistoryEntry,
  PairRule,
  Plan,
  Settings,
  TableDef,
  TableShape,
} from "./types";
import {
  DEFAULT_SETTINGS,
  MAX_COMMENTS,
  MAX_GUESTS,
  MAX_HISTORY,
  MAX_TABLES,
  SHAPE_LABEL,
  ZONE_LABEL,
  seatId,
} from "./types";

export const uid = () =>
  Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

export const STORAGE_KEY = "wedding-seating-v1";

export function loadData(): AppData | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AppData;
    if (!parsed.guests || !parsed.tables || !parsed.plans) return null;
    return normalizeData(parsed);
  } catch {
    return null;
  }
}

/** 保存できたら true。容量超過・プライベートモード等では false */
export function saveData(data: AppData): boolean {
  try {
    const raw = JSON.stringify(data);
    if (localStorage.getItem(STORAGE_KEY) !== raw) {
      localStorage.setItem(STORAGE_KEY, raw);
    }
    return true;
  } catch {
    return false;
  }
}

export function seedData(): AppData {
  const mkGuest = (
    name: string,
    kana: string,
    side: Guest["side"],
    tags: string[],
    extra: Partial<Guest> = {},
  ): Guest => ({
    id: uid(),
    name,
    kana,
    side,
    tags,
    attendance: "yes",
    allergy: "",
    speech: false,
    memo: "",
    ...extra,
  });
  const guests: Guest[] = [
    mkGuest("サンプル 太郎", "さんぷる たろう", "groom", ["会社"]),
    mkGuest("サンプル 花子", "さんぷる はなこ", "bride", ["中学校"]),
    mkGuest("サンプル 一郎", "さんぷる いちろう", "groom", ["会社", "英語"]),
    mkGuest("サンプル 美咲", "さんぷる みさき", "bride", ["中学校", "英語"]),
    mkGuest("サンプル 健", "さんぷる けん", "groom", ["大学"]),
    mkGuest("サンプル 葵", "さんぷる あおい", "bride", ["大学"]),
    mkGuest("サンプル 父", "さんぷる ちち", "groom", ["親族"]),
    mkGuest("サンプル 母", "さんぷる はは", "bride", ["親族"], {
      allergy: "えび",
    }),
    mkGuest("サンプル 翔", "さんぷる しょう", "common", ["会社"], {
      speech: true,
    }),
    mkGuest("サンプル 凛", "さんぷる りん", "bride", ["会社", "日本語"]),
  ];
  const tables: TableDef[] = [
    { id: uid(), name: "A卓", shape: "round", seats: 8, zone: "front" },
    { id: uid(), name: "B卓", shape: "round", seats: 8, zone: "middle" },
    { id: uid(), name: "C卓", shape: "round", seats: 8, zone: "back" },
  ];
  const plan: Plan = {
    id: uid(),
    name: "配置案 1",
    assignments: {},
    fixed: {},
    reasons: {},
  };
  return {
    guests,
    tables,
    plans: [plan],
    activePlanId: plan.id,
    rules: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

/** 設定をデフォルト補完して返す */
export function getSettings(data: AppData): Settings {
  return { ...DEFAULT_SETTINGS, ...(data.settings ?? {}) };
}

const CARE_FLAGS: CareFlag[] = ["child", "wheelchair", "pregnant", "elderly"];
const SHAPES: TableShape[] = ["round", "long", "oval", "square"];

/**
 * 旧形式データ（新フィールドなし）でも壊れないよう、読み込み時に補完する。
 * localStorage・サーバー・バックアップの全経路で使う。
 */
export function normalizeData(d: AppData): AppData {
  const settings: Settings = { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) };
  settings.maxGuests = Math.min(2000, Math.max(1, Math.floor(settings.maxGuests) || MAX_GUESTS));
  settings.maxTables = Math.min(200, Math.max(1, Math.floor(settings.maxTables) || MAX_TABLES));
  if (!Array.isArray(settings.takasagoMembers)) settings.takasagoMembers = [];
  const guests = (d.guests ?? []).map((g) => ({
    ...g,
    tags: Array.isArray(g.tags) ? g.tags : [],
    careFlags: Array.isArray(g.careFlags)
      ? g.careFlags.filter((f) => CARE_FLAGS.includes(f))
      : undefined,
  }));
  const guestIds = new Set(guests.map((g) => g.id));
  for (const g of guests) {
    if (g.partnerId && !guestIds.has(g.partnerId)) g.partnerId = undefined;
  }
  const tables = (d.tables ?? []).map((t) => ({
    ...t,
    shape: SHAPES.includes(t.shape) ? t.shape : ("round" as TableShape),
    seats: Math.min(30, Math.max(1, Math.floor(t.seats) || 8)),
  }));
  const history = normalizeHistory(d.history);
  const comments = normalizeComments(d.comments);
  return { ...d, guests, tables, rules: d.rules ?? [], settings, history, comments };
}

/** コメントを検証し、直近 MAX_COMMENTS 件に切り詰める（旧データは空配列） */
export function normalizeComments(raw: unknown): CommentEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: CommentEntry[] = [];
  for (const e of raw) {
    if (
      e &&
      typeof e === "object" &&
      typeof (e as CommentEntry).at === "string" &&
      typeof (e as CommentEntry).text === "string" &&
      (e as CommentEntry).text.trim() !== ""
    ) {
      const entry = e as CommentEntry;
      out.push({
        id: typeof entry.id === "string" ? entry.id : uid(),
        at: entry.at,
        author: typeof entry.author === "string" ? entry.author : "自分",
        authorEmail:
          typeof entry.authorEmail === "string" ? entry.authorEmail : undefined,
        tableId: typeof entry.tableId === "string" ? entry.tableId : undefined,
        text: entry.text.slice(0, 1000),
      });
    }
  }
  return out.slice(-MAX_COMMENTS);
}

/** 変更履歴を検証し、直近 MAX_HISTORY 件に切り詰める（旧データは空配列） */
export function normalizeHistory(raw: unknown): HistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: HistoryEntry[] = [];
  for (const e of raw) {
    if (
      e &&
      typeof e === "object" &&
      typeof (e as HistoryEntry).at === "string" &&
      typeof (e as HistoryEntry).message === "string"
    ) {
      const entry = e as HistoryEntry;
      out.push({
        id: typeof entry.id === "string" ? entry.id : uid(),
        at: entry.at,
        actor: typeof entry.actor === "string" ? entry.actor : "自分",
        message: entry.message.slice(0, 200),
        key: typeof entry.key === "string" ? entry.key : undefined,
      });
    }
  }
  return out.slice(-MAX_HISTORY);
}

/* ---------- 変更履歴 ---------- */

export interface HistoryMessage {
  message: string;
  /** 連続変更を1件にまとめるキー */
  key?: string;
}

/** 同じキーの連続変更をまとめる時間窓（ミリ秒） */
const COALESCE_WINDOW_MS = 90_000;

/**
 * 履歴メッセージをデータへ追記する。
 * 直近の履歴と同じキー・同じ変更者で時間窓内なら、その1件を上書きする
 * （数値入力やテキスト入力の途中経過で履歴が溢れないように）。
 */
export function appendHistory(
  data: AppData,
  messages: HistoryMessage[],
  actor: string,
  now: Date = new Date(),
): AppData {
  if (messages.length === 0) return data;
  const history = [...(data.history ?? [])];
  for (const m of messages) {
    const last = history[history.length - 1];
    if (
      m.key &&
      last &&
      last.key === m.key &&
      last.actor === actor &&
      now.getTime() - Date.parse(last.at) < COALESCE_WINDOW_MS
    ) {
      history[history.length - 1] = {
        ...last,
        at: now.toISOString(),
        message: m.message,
      };
    } else {
      history.push({
        id: uid(),
        at: now.toISOString(),
        actor,
        message: m.message,
        key: m.key,
      });
    }
  }
  return { ...data, history: history.slice(-MAX_HISTORY) };
}

const sameJson = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * 変更前後のデータ差分から履歴メッセージを作る。
 * ドラッグ確定・保存ボタン等の確定時のみ呼ばれる前提。
 * 大量変更（CSV取込・配置リセット等）は件数でまとめる。
 */
export function diffHistoryMessages(
  prev: AppData,
  next: AppData,
): HistoryMessage[] {
  const out: HistoryMessage[] = [];
  const prevGuests = new Map(prev.guests.map((g) => [g.id, g]));
  const nextGuests = new Map(next.guests.map((g) => [g.id, g]));
  const prevTables = new Map(prev.tables.map((t) => [t.id, t]));
  const nextTables = new Map(next.tables.map((t) => [t.id, t]));
  const tableNameOf = (tid: string) =>
    nextTables.get(tid)?.name ?? prevTables.get(tid)?.name ?? "卓";

  // ゲストの追加・削除・編集
  const addedGuests = next.guests.filter((g) => !prevGuests.has(g.id));
  const removedGuests = prev.guests.filter((g) => !nextGuests.has(g.id));
  if (addedGuests.length > 3) {
    out.push({ message: `ゲストを${addedGuests.length}人追加` });
  } else {
    for (const g of addedGuests) {
      out.push({ message: `ゲスト「${g.name}」を追加` });
    }
  }
  if (removedGuests.length > 3) {
    out.push({ message: `ゲストを${removedGuests.length}人削除` });
  } else {
    for (const g of removedGuests) {
      out.push({ message: `ゲスト「${g.name}」を削除` });
    }
  }
  for (const g of next.guests) {
    const before = prevGuests.get(g.id);
    if (!before || sameJson(before, g)) continue;
    out.push({
      message:
        before.name !== g.name
          ? `ゲスト「${before.name}」を「${g.name}」に編集`
          : `ゲスト「${g.name}」を編集`,
      key: `guest-edit:${g.id}`,
    });
  }

  // 卓の追加・削除・設定変更（パターン生成は作り直しとしてまとめる）
  const addedTables = next.tables.filter((t) => !prevTables.has(t.id));
  const removedTables = prev.tables.filter((t) => !nextTables.has(t.id));
  const rebuilt = addedTables.length >= 2 && removedTables.length >= 2;
  if (rebuilt) {
    out.push({
      message: `配置パターンで卓を作り直し（${next.tables.length}卓）`,
    });
  } else {
    for (const t of addedTables) {
      out.push({ message: `${t.name}を追加` });
    }
    for (const t of removedTables) {
      out.push({ message: `${t.name}を削除` });
    }
  }
  for (const t of next.tables) {
    const before = prevTables.get(t.id);
    if (!before || sameJson(before, t)) continue;
    out.push({
      message: `${t.name}の設定を変更（${SHAPE_LABEL[t.shape]}・${t.seats}名・${ZONE_LABEL[t.zone]}）`,
      key: `table:${t.id}`,
    });
  }

  // 配置案の作成・削除・切替
  const prevPlans = new Map(prev.plans.map((p) => [p.id, p]));
  const nextPlans = new Map(next.plans.map((p) => [p.id, p]));
  let planSetChanged = false;
  for (const p of next.plans) {
    if (!prevPlans.has(p.id)) {
      out.push({ message: `配置案「${p.name}」を作成` });
      planSetChanged = true;
    }
  }
  for (const p of prev.plans) {
    if (!nextPlans.has(p.id)) {
      out.push({ message: `配置案「${p.name}」を削除` });
      planSetChanged = true;
    }
  }
  if (!planSetChanged && prev.activePlanId !== next.activePlanId) {
    const p = nextPlans.get(next.activePlanId);
    if (p) out.push({ message: `配置案を「${p.name}」に切替` });
  }

  // 席の割当・移動・固定（両方に存在する配置案のみ。
  // ゲスト削除・卓削除に伴う割当の掃除は数えない）
  const removedGuestIds = new Set(removedGuests.map((g) => g.id));
  const removedTableIds = new Set(removedTables.map((t) => t.id));
  for (const plan of next.plans) {
    const before = prevPlans.get(plan.id);
    if (!before) continue;
    const seatOf = (assignments: Record<string, string>) => {
      const m = new Map<string, string>();
      for (const [sid, gid] of Object.entries(assignments)) m.set(gid, sid);
      return m;
    };
    const prevSeat = seatOf(before.assignments);
    const nextSeat = seatOf(plan.assignments);
    const moves: HistoryMessage[] = [];
    const guestIds = new Set([...prevSeat.keys(), ...nextSeat.keys()]);
    for (const gid of guestIds) {
      if (removedGuestIds.has(gid)) continue;
      const from = prevSeat.get(gid);
      const to = nextSeat.get(gid);
      if (from === to) continue;
      if (from && removedTableIds.has(from.split(":")[0])) continue;
      const name = nextGuests.get(gid)?.name ?? prevGuests.get(gid)?.name;
      if (!name) continue;
      if (!from && to) {
        moves.push({
          message: `${name}さんを${tableNameOf(to.split(":")[0])}に配置`,
        });
      } else if (from && !to) {
        moves.push({ message: `${name}さんを未配置に戻す` });
      } else if (from && to) {
        const fromTable = tableNameOf(from.split(":")[0]);
        const toTable = tableNameOf(to.split(":")[0]);
        moves.push({
          message:
            fromTable === toTable
              ? `${name}さんの席を${toTable}内で移動`
              : `${name}さんを${fromTable}から${toTable}へ移動`,
        });
      }
    }
    if (moves.length > 3) {
      out.push({
        message: `「${plan.name}」の座席配置を変更（${moves.length}人）`,
      });
    } else {
      out.push(...moves);
    }
    // 固定・固定解除
    const fixedSeats = new Set([
      ...Object.keys(before.fixed),
      ...Object.keys(plan.fixed),
    ]);
    for (const sid of fixedSeats) {
      const was = Boolean(before.fixed[sid]);
      const is = Boolean(plan.fixed[sid]);
      if (was === is) continue;
      const gid = plan.assignments[sid] ?? before.assignments[sid];
      const name = gid
        ? (nextGuests.get(gid)?.name ?? prevGuests.get(gid)?.name)
        : undefined;
      if (!name || (gid && removedGuestIds.has(gid))) continue;
      if (removedTableIds.has(sid.split(":")[0])) continue;
      out.push({
        message: is
          ? `${name}さんの席を固定`
          : `${name}さんの席の固定を解除`,
      });
    }
  }

  // ルールの追加・削除（ゲスト削除に伴う掃除は数えない）
  const prevRules = new Map(prev.rules.map((r) => [r.id, r]));
  const nextRules = new Map(next.rules.map((r) => [r.id, r]));
  const ruleLabel = (r: PairRule) => {
    const a = nextGuests.get(r.a)?.name ?? prevGuests.get(r.a)?.name ?? "?";
    const b = nextGuests.get(r.b)?.name ?? prevGuests.get(r.b)?.name ?? "?";
    return `${a}さんと${b}さん（${r.kind === "ng" ? "NG" : "推奨"}）`;
  };
  for (const r of next.rules) {
    if (!prevRules.has(r.id)) {
      out.push({ message: `ルールを追加: ${ruleLabel(r)}` });
    }
  }
  for (const r of prev.rules) {
    if (
      !nextRules.has(r.id) &&
      !removedGuestIds.has(r.a) &&
      !removedGuestIds.has(r.b)
    ) {
      out.push({ message: `ルールを削除: ${ruleLabel(r)}` });
    }
  }

  // 式場設定の変更（入力途中はキーでまとめる）
  if (!sameJson(getSettings(prev), getSettings(next))) {
    out.push({ message: "式場設定を変更", key: "settings" });
  }

  return out.slice(0, 10);
}

/** 敬称を付けるかどうか。両親・未婚兄弟姉妹の肩書きでは付けない */
export function useHonorific(g: Guest): boolean {
  if (g.honorific === "on") return true;
  if (g.honorific === "off") return false;
  const title = (g.title ?? "").trim();
  if (/^(新郎|新婦)(父|母)$/.test(title)) return false;
  if (/^(新郎|新婦).*(兄|弟|姉|妹)$/.test(title)) return false;
  return true;
}

/** 敬称付き表示名（席次表・提出用） */
export function displayName(g: Guest): string {
  return useHonorific(g) ? `${g.name} 様` : g.name;
}

/** バックアップJSONの形式識別子 */
export const BACKUP_FORMAT = "wedding-seating-backup-v1";

export function makeBackup(data: AppData): string {
  return JSON.stringify(
    { format: BACKUP_FORMAT, exportedAt: new Date().toISOString(), data },
    null,
    2,
  );
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";

/**
 * バックアップJSONを検証して AppData に変換する。
 * 形式が違う・上限超過・必須項目欠落なら null。
 * 存在しないゲスト・卓を指す割当やルールは読み込み時に取り除く。
 */
export function parseBackup(text: string): AppData | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || parsed.format !== BACKUP_FORMAT) return null;
  const d = parsed.data;
  if (!isRecord(d)) return null;
  if (
    !Array.isArray(d.guests) ||
    !Array.isArray(d.tables) ||
    !Array.isArray(d.plans) ||
    !Array.isArray(d.rules)
  ) {
    return null;
  }
  const rawSettings = isRecord(d.settings) ? d.settings : {};
  const capGuests =
    typeof rawSettings.maxGuests === "number" ? rawSettings.maxGuests : MAX_GUESTS;
  const capTables =
    typeof rawSettings.maxTables === "number" ? rawSettings.maxTables : MAX_TABLES;
  if (d.guests.length > Math.max(capGuests, MAX_GUESTS) || d.tables.length > Math.max(capTables, MAX_TABLES)) {
    return null;
  }
  const guests: Guest[] = [];
  for (const g of d.guests) {
    if (!isRecord(g) || !isStr(g.id) || !isStr(g.name)) return null;
    guests.push({
      id: g.id,
      name: g.name,
      kana: isStr(g.kana) ? g.kana : "",
      side: g.side === "groom" || g.side === "bride" ? g.side : "common",
      tags: Array.isArray(g.tags) ? g.tags.filter(isStr) : [],
      attendance:
        g.attendance === "maybe" || g.attendance === "no"
          ? g.attendance
          : "yes",
      allergy: isStr(g.allergy) ? g.allergy : "",
      speech: g.speech === true,
      memo: isStr(g.memo) ? g.memo : "",
      title: isStr(g.title) ? g.title : undefined,
      gender: g.gender === "male" || g.gender === "female" ? g.gender : undefined,
      partnerId: isStr(g.partnerId) ? g.partnerId : undefined,
      careFlags: Array.isArray(g.careFlags)
        ? (g.careFlags.filter((f) =>
            ["child", "wheelchair", "pregnant", "elderly"].includes(f as string),
          ) as Guest["careFlags"])
        : undefined,
      noCount: g.noCount === true ? true : undefined,
      honorific:
        g.honorific === "on" || g.honorific === "off" ? g.honorific : undefined,
      coupleRole:
        g.coupleRole === "groom" || g.coupleRole === "bride"
          ? g.coupleRole
          : undefined,
    });
  }
  const tables: TableDef[] = [];
  for (const t of d.tables) {
    if (!isRecord(t) || !isStr(t.id) || !isStr(t.name)) return null;
    const seats =
      typeof t.seats === "number" && Number.isFinite(t.seats)
        ? Math.min(30, Math.max(1, Math.floor(t.seats)))
        : 8;
    tables.push({
      id: t.id,
      name: t.name,
      shape:
        t.shape === "long" || t.shape === "oval" || t.shape === "square"
          ? t.shape
          : "round",
      seats,
      zone: t.zone === "front" || t.zone === "back" ? t.zone : "middle",
      row: typeof t.row === "number" ? t.row : undefined,
      col: typeof t.col === "number" ? t.col : undefined,
      perSide: typeof t.perSide === "number" ? t.perSide : undefined,
      oneSide: t.oneSide === true ? true : undefined,
    });
  }
  const guestIds = new Set(guests.map((g) => g.id));
  const validSeats = new Set(allSeatIds(tables));
  // 定員に数えないゲスト（ベビーチェア等）の追加席も許容する
  for (const t of tables) {
    for (let i = t.seats; i < t.seats + 20; i++) validSeats.add(seatId(t.id, i));
  }
  const plans: Plan[] = [];
  for (const p of d.plans) {
    if (!isRecord(p) || !isStr(p.id) || !isStr(p.name)) return null;
    const assignments: Record<string, string> = {};
    const fixed: Record<string, boolean> = {};
    const reasons: Record<string, string> = {};
    if (isRecord(p.assignments)) {
      for (const [sid, gid] of Object.entries(p.assignments)) {
        if (validSeats.has(sid) && isStr(gid) && guestIds.has(gid)) {
          assignments[sid] = gid;
        }
      }
    }
    if (isRecord(p.fixed)) {
      for (const [sid, v] of Object.entries(p.fixed)) {
        if (v === true && sid in assignments) fixed[sid] = true;
      }
    }
    if (isRecord(p.reasons)) {
      for (const [gid, v] of Object.entries(p.reasons)) {
        if (guestIds.has(gid) && isStr(v)) reasons[gid] = v;
      }
    }
    plans.push({ id: p.id, name: p.name, assignments, fixed, reasons });
  }
  if (plans.length === 0) return null;
  const rules: PairRule[] = [];
  for (const r of d.rules) {
    if (!isRecord(r) || !isStr(r.id) || !isStr(r.a) || !isStr(r.b)) {
      continue;
    }
    if (!guestIds.has(r.a) || !guestIds.has(r.b) || r.a === r.b) continue;
    rules.push({
      id: r.id,
      a: r.a,
      b: r.b,
      kind: r.kind === "ng" ? "ng" : "recommend",
    });
  }
  const activePlanId =
    isStr(d.activePlanId) && plans.some((p) => p.id === d.activePlanId)
      ? d.activePlanId
      : plans[0].id;
  return normalizeData({
    guests,
    tables,
    plans,
    activePlanId,
    rules,
    settings: isRecord(d.settings)
      ? (d.settings as unknown as Settings)
      : undefined,
    history: normalizeHistory(d.history),
    comments: normalizeComments(d.comments),
  });
}

/** 全テーブルの全席ID一覧 */
export function allSeatIds(tables: TableDef[]): string[] {
  const ids: string[] = [];
  for (const t of tables) {
    for (let i = 0; i < t.seats; i++) ids.push(seatId(t.id, i));
  }
  return ids;
}

export interface AutoAssignResult {
  assignments: Record<string, string>;
  reasons: Record<string, string>;
  warnings: string[];
  unseated: string[];
}

/** 自動配置の条件違い（複数案比較用）。重みは既定スコアへの倍率 */
export interface AutoAssignOptions {
  /** 共通タグ・推奨ペアの重み倍率 */
  relationWeight?: number;
  /** 親族後方・配慮後方の重み倍率 */
  kinWeight?: number;
  /** 主賓最前列・スピーチ前方の重み倍率 */
  vipWeight?: number;
  /** 同点付近の席選びを散らすシード（未指定なら決定的） */
  seed?: number;
}

/** 隣・対面になる席のインデックス一覧 */
function adjacentSeatIndexes(table: TableDef, index: number): number[] {
  const n = table.seats;
  if (table.shape !== "long") {
    return [(index + 1) % n, (index - 1 + n) % n];
  }
  if (table.oneSide) {
    const out: number[] = [];
    if (index > 0) out.push(index - 1);
    if (index < n - 1) out.push(index + 1);
    return out;
  }
  const topCount = table.perSide ?? Math.ceil(n / 2);
  const out: number[] = [];
  if (index < topCount) {
    if (index > 0) out.push(index - 1);
    if (index < topCount - 1) out.push(index + 1);
    if (index + topCount < n) out.push(index + topCount); // 対面
  } else {
    if (index > topCount) out.push(index - 1);
    if (index < n - 1) out.push(index + 1);
    out.push(index - topCount); // 対面
  }
  return out;
}

/**
 * 貪欲な自動配置。
 * - 対象は出席・仮出席のゲスト
 * - 固定席は動かさない
 * - スコア: 共通タグ×2、推奨ルール+6（隣・対面ならさらに+3）、
 *   親族タグは後方ゾーン+3、スピーチは前方ゾーン+3、NGルールは強く回避
 */
export function autoAssign(
  guests: Guest[],
  tables: TableDef[],
  rules: PairRule[],
  plan: Plan,
  settings: Settings = DEFAULT_SETTINGS,
  options: AutoAssignOptions = {},
): AutoAssignResult {
  const relationWeight = options.relationWeight ?? 1;
  const kinWeight = options.kinWeight ?? 1;
  const vipWeight = options.vipWeight ?? 1;
  // シード付き乱数（mulberry32）。同点付近の席選びだけを散らす
  let rngState = (options.seed ?? 0) >>> 0;
  const jitter = () => {
    if (options.seed === undefined) return 0;
    rngState = (rngState + 0x6d2b79f5) >>> 0;
    let t = rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 4;
  };
  const guestById = new Map(guests.map((g) => [g.id, g]));
  const assignments: Record<string, string> = {};
  const reasons: Record<string, string> = { ...plan.reasons };

  const fixedGuestIds = new Set<string>();
  for (const [sid, isFixed] of Object.entries(plan.fixed)) {
    if (isFixed && plan.assignments[sid]) {
      assignments[sid] = plan.assignments[sid];
      fixedGuestIds.add(plan.assignments[sid]);
    }
  }

  const targets = guests.filter(
    (g) => g.attendance !== "no" && !fixedGuestIds.has(g.id),
  );
  const ruleCount = (id: string) =>
    rules.filter((r) => r.a === id || r.b === id).length;
  targets.sort(
    (x, y) =>
      ruleCount(y.id) - ruleCount(x.id) || y.tags.length - x.tags.length,
  );
  // 夫婦ペアは連続して処理し、後から置く側が隣を選べるようにする
  const ordered: Guest[] = [];
  const seen = new Set<string>();
  for (const g of targets) {
    if (seen.has(g.id)) continue;
    ordered.push(g);
    seen.add(g.id);
    const partner = g.partnerId ? guestById.get(g.partnerId) : undefined;
    if (partner && !seen.has(partner.id) && targets.includes(partner)) {
      ordered.push(partner);
      seen.add(partner.id);
    }
  }

  const occupied = new Set(Object.keys(assignments));
  const tableOfGuest = new Map<string, string>();
  for (const [sid, gid] of Object.entries(assignments)) {
    tableOfGuest.set(gid, sid.split(":")[0]);
  }
  const tablemates = (tableId: string): Guest[] => {
    const list: Guest[] = [];
    for (const [sid, gid] of Object.entries(assignments)) {
      if (sid.split(":")[0] === tableId) {
        const g = guestById.get(gid);
        if (g) list.push(g);
      }
    }
    return list;
  };

  // 行列位置がある卓は row で前後を、無い卓は zone で判定する
  const rows = tables.map((t) => t.row).filter((r): r is number => r !== undefined);
  const cols = tables.map((t) => t.col).filter((c): c is number => c !== undefined);
  const minRow = rows.length ? Math.min(...rows) : 0;
  const maxRow = rows.length ? Math.max(...rows) : 0;
  const minCol = cols.length ? Math.min(...cols) : 0;
  const maxCol = cols.length ? Math.max(...cols) : 0;
  const midCol = (minCol + maxCol) / 2;
  const isFront = (t: TableDef) =>
    t.row !== undefined ? t.row === minRow : t.zone === "front";
  const isBack = (t: TableDef) =>
    t.row !== undefined ? t.row === maxRow && maxRow > minRow : t.zone === "back";
  const isEdge = (t: TableDef) =>
    t.col !== undefined && (t.col === minCol || t.col === maxCol);
  const kinScore =
    settings.kinBackStrength === "weak"
      ? 2
      : settings.kinBackStrength === "strong"
        ? 8
        : 3;

  const unseated: string[] = [];

  for (const guest of ordered) {
    let bestSeat: string | null = null;
    let bestScore = -Infinity;
    let bestWhy: string[] = [];

    for (const table of tables) {
      const mates = tablemates(table.id);
      // 定員に数えないゲストは、満席でも追加席（seats以降）に置ける
      const seatLimit = guest.noCount ? table.seats + 20 : table.seats;
      for (let i = 0; i < seatLimit; i++) {
        const sid = seatId(table.id, i);
        if (occupied.has(sid)) continue;
        const extraSeat = i >= table.seats;

        let score = extraSeat ? -50 : 0;
        const why: string[] = [];
        const shared = new Map<string, number>();
        for (const mate of mates) {
          for (const tag of guest.tags) {
            if (mate.tags.includes(tag)) {
              score += 2 * relationWeight;
              shared.set(tag, (shared.get(tag) ?? 0) + 1);
            }
          }
          for (const rule of rules) {
            const isPair =
              (rule.a === guest.id && rule.b === mate.id) ||
              (rule.b === guest.id && rule.a === mate.id);
            if (!isPair) continue;
            if (rule.kind === "recommend") {
              score += 6 * relationWeight;
              why.push(`${mate.name}さんと推奨ペア`);
            } else {
              score -= 100;
            }
          }
          if (
            !settings.mixSidesAllowed &&
            guest.partnerId !== mate.id &&
            ((guest.side === "groom" && mate.side === "bride") ||
              (guest.side === "bride" && mate.side === "groom"))
          ) {
            score -= 60;
          }
        }
        for (const [tag, n] of shared) {
          why.push(`タグ #${tag} が同卓${n}人と一致`);
        }
        if (guest.partnerId && tableOfGuest.get(guest.partnerId) === table.id) {
          score += 150;
          const partner = guestById.get(guest.partnerId);
          if (partner) why.push(`夫婦ペアの${partner.name}さんと同卓`);
        }
        if (
          settings.kinBackEnabled &&
          guest.tags.includes("親族") &&
          isBack(table)
        ) {
          score += kinScore * kinWeight;
          why.push("親族のため後方の卓を優先");
        }
        if (guest.speech && isFront(table)) {
          score += 3 * vipWeight;
          why.push("スピーチのため前方の卓を優先");
        }
        if (
          settings.vipFrontEnabled &&
          (guest.tags.includes("主賓") || guest.tags.includes("上司"))
        ) {
          if (isFront(table)) {
            score += 6 * vipWeight;
            why.push("主賓・上司のため最前列を優先");
          }
          if (table.col !== undefined) {
            score += Math.max(0, 2 - Math.abs(table.col - midCol));
          }
        }
        if (
          settings.careBackEnabled &&
          guest.careFlags &&
          guest.careFlags.length > 0
        ) {
          if (isBack(table)) {
            score += 5 * kinWeight;
            why.push("配慮のため出入口に近い後方を優先");
          }
          if (isEdge(table)) score += 2;
        }
        // 新郎側／新婦側の左右（向かって左が新郎側。入替設定で反転）
        if (table.col !== undefined && guest.side !== "common" && maxCol > minCol) {
          const groomLeft = !settings.sideSwap;
          const wantLeft =
            guest.side === "groom" ? groomLeft : !groomLeft;
          const isLeft = table.col < midCol;
          const isRight = table.col > midCol;
          if ((wantLeft && isLeft) || (!wantLeft && isRight)) score += 2;
        }
        if (!extraSeat) {
          for (const j of adjacentSeatIndexes(table, i)) {
            const nid = assignments[seatId(table.id, j)];
            if (!nid) continue;
            const isRecommend = rules.some(
              (r) =>
                r.kind === "recommend" &&
                ((r.a === guest.id && r.b === nid) ||
                  (r.b === guest.id && r.a === nid)),
            );
            if (isRecommend) {
              score += 3 * relationWeight;
              const mate = guestById.get(nid);
              if (mate) why.push(`${mate.name}さんの隣・対面の席`);
            }
            if (guest.partnerId && nid === guest.partnerId) {
              score += 30;
              why.push("夫婦ペアの隣の席");
            }
          }
        }
        score += mates.length * 0.1 + jitter();

        if (score > bestScore) {
          bestScore = score;
          bestSeat = sid;
          bestWhy = why;
        }
      }
    }

    if (bestSeat) {
      assignments[bestSeat] = guest.id;
      occupied.add(bestSeat);
      tableOfGuest.set(guest.id, bestSeat.split(":")[0]);
      reasons[guest.id] =
        bestWhy.length > 0 ? bestWhy.join("／") : "空き席へ配置";
    } else {
      unseated.push(guest.id);
      delete reasons[guest.id];
    }
  }

  // 夫婦ペアは男性が上座側（席番号の小さい側）になるよう、隣同士なら入れ替える
  const seatOf = new Map<string, string>();
  for (const [sid, gid] of Object.entries(assignments)) seatOf.set(gid, sid);
  for (const g of guests) {
    if (!g.partnerId || g.gender !== "female") continue;
    const partner = guestById.get(g.partnerId);
    if (!partner || partner.gender !== "male") continue;
    const sf = seatOf.get(g.id);
    const sm = seatOf.get(partner.id);
    if (!sf || !sm) continue;
    const [tf, idxF] = sf.split(":");
    const [tm, idxM] = sm.split(":");
    if (tf !== tm) continue;
    const table = tables.find((t) => t.id === tf);
    if (!table) continue;
    const adjacent = adjacentSeatIndexes(table, Number(idxF)).includes(
      Number(idxM),
    );
    if (adjacent && Number(idxF) < Number(idxM) && !plan.fixed[sf] && !plan.fixed[sm]) {
      assignments[sf] = partner.id;
      assignments[sm] = g.id;
      seatOf.set(g.id, sm);
      seatOf.set(partner.id, sf);
    }
  }

  const warnings: string[] = [];
  for (const rule of rules) {
    if (rule.kind !== "ng") continue;
    const ta = tableOfGuest.get(rule.a);
    const tb = tableOfGuest.get(rule.b);
    if (ta && tb && ta === tb) {
      const ga = guestById.get(rule.a);
      const gb = guestById.get(rule.b);
      const table = tables.find((t) => t.id === ta);
      if (ga && gb && table) {
        warnings.push(
          `NGルール違反: ${ga.name}さんと${gb.name}さんが同じ${table.name}になっています`,
        );
      }
    }
  }
  if (!settings.mixSidesAllowed) {
    for (const table of tables) {
      const mates = tablemates(table.id);
      const hasGroom = mates.some((m) => m.side === "groom");
      const hasBride = mates.some((m) => m.side === "bride");
      if (hasGroom && hasBride) {
        warnings.push(
          `両家混在: ${table.name}に新郎側と新婦側が同卓しています`,
        );
      }
    }
  }
  for (const gid of unseated) {
    const g = guestById.get(gid);
    if (g) warnings.push(`席が足りず未配置: ${g.name}さん`);
  }

  return { assignments, reasons, warnings, unseated };
}

/** 配置のスコア内訳（複数案比較用） */
export interface ScoreBreakdown {
  /** 合計スコア（高いほどよい） */
  total: number;
  /** NGルール違反の組数 */
  ngViolations: number;
  /** 同卓で一致した共通タグの延べ数 */
  tagMatches: number;
  /** 同卓になった推奨ペアの組数 */
  recommendPairs: number;
  /** 後方の卓に座れた親族の人数／親族の総数 */
  kinBack: number;
  kinTotal: number;
  /** 最前列に座れた主賓・上司の人数／主賓・上司の総数 */
  vipFront: number;
  vipTotal: number;
  /** 出席予定なのに未配置の人数 */
  unseated: number;
}

/**
 * 配置（assignments）を既存の自動配置スコアと同じ物差しで採点する。
 * 合計は自動配置の加点・減点と対応させ、内訳も数える。
 */
export function scoreAssignments(
  guests: Guest[],
  tables: TableDef[],
  rules: PairRule[],
  assignments: Record<string, string>,
  settings: Settings = DEFAULT_SETTINGS,
): ScoreBreakdown {
  const guestById = new Map(guests.map((g) => [g.id, g]));
  const tableById = new Map(tables.map((t) => [t.id, t]));
  const matesOf = new Map<string, Guest[]>();
  const tableOfGuest = new Map<string, string>();
  for (const [sid, gid] of Object.entries(assignments)) {
    const g = guestById.get(gid);
    if (!g) continue;
    const tid = sid.split(":")[0];
    tableOfGuest.set(gid, tid);
    const list = matesOf.get(tid) ?? [];
    list.push(g);
    matesOf.set(tid, list);
  }
  const rows = tables.map((t) => t.row).filter((r): r is number => r !== undefined);
  const minRow = rows.length ? Math.min(...rows) : 0;
  const maxRow = rows.length ? Math.max(...rows) : 0;
  const isFront = (t: TableDef) =>
    t.row !== undefined ? t.row === minRow : t.zone === "front";
  const isBack = (t: TableDef) =>
    t.row !== undefined ? t.row === maxRow && maxRow > minRow : t.zone === "back";
  const kinScore =
    settings.kinBackStrength === "weak"
      ? 2
      : settings.kinBackStrength === "strong"
        ? 8
        : 3;

  let total = 0;
  let tagMatches = 0;
  for (const mates of matesOf.values()) {
    for (let i = 0; i < mates.length; i++) {
      for (let j = i + 1; j < mates.length; j++) {
        const shared = mates[i].tags.filter((t) => mates[j].tags.includes(t));
        tagMatches += shared.length;
        total += shared.length * 2;
        if (
          !settings.mixSidesAllowed &&
          mates[i].partnerId !== mates[j].id &&
          ((mates[i].side === "groom" && mates[j].side === "bride") ||
            (mates[i].side === "bride" && mates[j].side === "groom"))
        ) {
          total -= 60;
        }
      }
    }
  }
  let ngViolations = 0;
  let recommendPairs = 0;
  for (const rule of rules) {
    const ta = tableOfGuest.get(rule.a);
    const tb = tableOfGuest.get(rule.b);
    if (!ta || !tb || ta !== tb) continue;
    if (rule.kind === "ng") {
      ngViolations++;
      total -= 100;
    } else {
      recommendPairs++;
      total += 6;
    }
  }
  let kinBack = 0;
  let kinTotal = 0;
  let vipFront = 0;
  let vipTotal = 0;
  let unseated = 0;
  for (const g of guests) {
    if (g.attendance === "no") continue;
    const tid = tableOfGuest.get(g.id);
    const table = tid ? tableById.get(tid) : undefined;
    if (!table) unseated++;
    if (g.tags.includes("親族")) {
      kinTotal++;
      if (table && isBack(table)) {
        kinBack++;
        if (settings.kinBackEnabled) total += kinScore;
      }
    }
    if (g.tags.includes("主賓") || g.tags.includes("上司")) {
      vipTotal++;
      if (table && isFront(table)) {
        vipFront++;
        if (settings.vipFrontEnabled) total += 6;
      }
    }
    if (g.speech && table && isFront(table)) total += 3;
    if (
      settings.careBackEnabled &&
      g.careFlags &&
      g.careFlags.length > 0 &&
      table &&
      isBack(table)
    ) {
      total += 5;
    }
    if (g.partnerId && tableOfGuest.get(g.partnerId) === tid && tid) {
      total += 75; // 夫婦同卓（自動配置の+150を2人分で割った換算）
    }
  }
  total -= unseated * 20;
  return {
    total: Math.round(total),
    ngViolations,
    tagMatches,
    recommendPairs,
    kinBack,
    kinTotal,
    vipFront,
    vipTotal,
    unseated,
  };
}

/** 自動配置の候補案1件 */
export interface AutoAssignCandidate {
  id: string;
  label: string;
  description: string;
  result: AutoAssignResult;
  score: ScoreBreakdown;
}

/**
 * 条件違いで自動配置の候補を3案作る。
 * 同じ配置になった案は除き、不足分はシード違いで補う。
 */
export function autoAssignCandidates(
  guests: Guest[],
  tables: TableDef[],
  rules: PairRule[],
  plan: Plan,
  settings: Settings = DEFAULT_SETTINGS,
): AutoAssignCandidate[] {
  const variants: {
    label: string;
    description: string;
    options: AutoAssignOptions;
  }[] = [
    { label: "バランス案", description: "標準の重みで配置", options: {} },
    {
      label: "タグ・関係重視案",
      description: "共通タグと推奨ペアを強く優先",
      options: { relationWeight: 2.5 },
    },
    {
      label: "親族・主賓重視案",
      description: "親族の後方と主賓の最前列を強く優先",
      options: { kinWeight: 3, vipWeight: 3, relationWeight: 0.5 },
    },
    { label: "別パターン案 A", description: "席選びを散らした案", options: { seed: 11 } },
    { label: "別パターン案 B", description: "席選びを散らした案", options: { seed: 97 } },
  ];
  const out: AutoAssignCandidate[] = [];
  const seen = new Set<string>();
  for (const v of variants) {
    if (out.length >= 3) break;
    const result = autoAssign(guests, tables, rules, plan, settings, v.options);
    const key = JSON.stringify(
      Object.entries(result.assignments).sort(([a], [b]) => a.localeCompare(b)),
    );
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: uid(),
      label: v.label,
      description: v.description,
      result,
      score: scoreAssignments(guests, tables, rules, result.assignments, settings),
    });
  }
  return out;
}

/** 配置済みゲストについて、現在の配置に対する警告（NG・欠席者の配置）を返す */
export function currentWarnings(
  guests: Guest[],
  tables: TableDef[],
  rules: PairRule[],
  plan: Plan,
): string[] {
  const guestById = new Map(guests.map((g) => [g.id, g]));
  const tableOfGuest = new Map<string, string>();
  for (const [sid, gid] of Object.entries(plan.assignments)) {
    tableOfGuest.set(gid, sid.split(":")[0]);
  }
  const warnings: string[] = [];
  for (const [sid, gid] of Object.entries(plan.assignments)) {
    const g = guestById.get(gid);
    if (g && g.attendance === "no") {
      const table = tables.find((t) => t.id === sid.split(":")[0]);
      warnings.push(
        `欠席の${g.name}さんが${table ? table.name : "席"}に配置されています`,
      );
    }
  }
  for (const rule of rules) {
    if (rule.kind !== "ng") continue;
    const ta = tableOfGuest.get(rule.a);
    const tb = tableOfGuest.get(rule.b);
    if (ta && tb && ta === tb) {
      const ga = guestById.get(rule.a);
      const gb = guestById.get(rule.b);
      const table = tables.find((t) => t.id === ta);
      if (ga && gb && table) {
        warnings.push(
          `NG: ${ga.name}さんと${gb.name}さんが同じ${table.name}です`,
        );
      }
    }
  }
  return warnings;
}

/* ---------- CSV ---------- */

/**
 * CSVファイルをテキストとして読む。
 * UTF-8 として読めない場合は Shift_JIS（Excelの既定保存形式）として読み直す。
 */
export async function readCsvText(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true })
      .decode(buf)
      .replace(/^\uFEFF/, "");
  } catch {
    return new TextDecoder("shift_jis").decode(buf).replace(/^\uFEFF/, "");
  }
}

function csvEscape(v: string): string {
  if (/[",\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

export function guestsToCsv(guests: Guest[]): string {
  const header = "名前,よみがな,側,タグ,出欠,アレルギー,スピーチ,メモ";
  const sideLabel = (s: Guest["side"]) =>
    s === "groom" ? "新郎" : s === "bride" ? "新婦" : "共通";
  const attLabel = (a: Guest["attendance"]) =>
    a === "yes" ? "出席" : a === "maybe" ? "仮出席" : "欠席";
  const rows = guests.map((g) =>
    [
      g.name,
      g.kana,
      sideLabel(g.side),
      g.tags.join(" "),
      attLabel(g.attendance),
      g.allergy,
      g.speech ? "○" : "",
      g.memo,
    ]
      .map(csvEscape)
      .join(","),
  );
  return [header, ...rows].join("\n");
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuote) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuote = false;
        }
      } else {
        cur += c;
      }
    } else if (c === '"') {
      inQuote = true;
    } else if (c === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out;
}

export function csvToGuests(text: string): Guest[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length === 0) return [];
  const first = parseCsvLine(lines[0]);
  const hasHeader = first[0].includes("名前");
  const body = hasHeader ? lines.slice(1) : lines;
  const guests: Guest[] = [];
  for (const line of body) {
    const cols = parseCsvLine(line);
    if (!cols[0]?.trim()) continue;
    const side: Guest["side"] = cols[2]?.includes("新婦")
      ? "bride"
      : cols[2]?.includes("共通")
        ? "common"
        : "groom";
    const attendance: Guest["attendance"] = cols[4]?.includes("欠席")
      ? "no"
      : cols[4]?.includes("仮")
        ? "maybe"
        : "yes";
    guests.push({
      id: uid(),
      name: cols[0].trim(),
      kana: (cols[1] ?? "").trim(),
      side,
      tags: (cols[3] ?? "")
        .split(/[\s、,]+/)
        .map((t) => t.replace(/^#/, "").trim())
        .filter(Boolean),
      attendance,
      allergy: (cols[5] ?? "").trim(),
      speech: (cols[6] ?? "").includes("○"),
      memo: (cols[7] ?? "").trim(),
    });
  }
  return guests;
}

/** 座席情報CSV（卓・席番号・ゲスト情報）。未配置ゲストも末尾に含める */
export function seatsToCsv(data: AppData, plan: Plan): string {
  const guestById = new Map(data.guests.map((g) => [g.id, g]));
  const header = "卓,席番号,名前,よみがな,側,タグ,出欠,アレルギー,スピーチ,メモ";
  const esc = (v: string) =>
    /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  const sideLabel = (side: Guest["side"]) =>
    side === "groom" ? "新郎" : side === "bride" ? "新婦" : "共通";
  const attLabel = (a: Guest["attendance"]) =>
    a === "yes" ? "出席" : a === "maybe" ? "仮出席" : "欠席";
  const row = (table: string, seat: string, g: Guest) =>
    [
      table,
      seat,
      g.name,
      g.kana,
      sideLabel(g.side),
      g.tags.join(" "),
      attLabel(g.attendance),
      g.allergy,
      g.speech ? "○" : "",
      g.memo,
    ]
      .map(esc)
      .join(",");
  const rows: string[] = [];
  const seated = new Set<string>();
  for (const table of data.tables) {
    for (let i = 0; i < table.seats; i++) {
      const gid = plan.assignments[seatId(table.id, i)];
      const g = gid ? guestById.get(gid) : undefined;
      if (g) {
        seated.add(g.id);
        rows.push(row(table.name, String(i + 1), g));
      }
    }
  }
  for (const g of data.guests) {
    if (!seated.has(g.id)) rows.push(row("未配置", "", g));
  }
  return [header, ...rows].join("\n");
}

/* ---------- 配置パターンのテンプレート ---------- */

export type LayoutPattern = "scatter" | "comb" | "u" | "ro" | "single";
export const LAYOUT_PATTERN_LABEL: Record<LayoutPattern, string> = {
  scatter: "散らし型（円卓）",
  comb: "くし型（長卓）",
  u: "コの字",
  ro: "ロの字",
  single: "1本流し",
};

const tableName = (n: number) => {
  let label = "";
  let x = n;
  do {
    label = String.fromCharCode(65 + (x % 26)) + label;
    x = Math.floor(x / 26) - 1;
  } while (x >= 0);
  return `${label}卓`;
};

const zoneOfRow = (row: number, maxRow: number): TableDef["zone"] =>
  maxRow <= 0 ? "middle" : row === 0 ? "front" : row === maxRow ? "back" : "middle";

/**
 * 配置パターンから卓一覧を生成する。row=0 が高砂側の最前列。
 * count は散らし型＝卓数、くし型＝長卓の本数（コの字・ロの字・1本流しでは無視）。
 */
export function generateTables(
  pattern: LayoutPattern,
  count: number,
  seatsPerTable = 8,
  perSide = 6,
): TableDef[] {
  const tables: TableDef[] = [];
  const push = (t: Partial<TableDef> & { row: number; col: number }) => {
    tables.push({
      id: uid(),
      name: tableName(tables.length),
      shape: "round",
      seats: seatsPerTable,
      zone: "middle",
      ...t,
    });
  };
  if (pattern === "scatter") {
    const n = Math.max(1, count);
    const cols = Math.ceil(Math.sqrt(n));
    const maxRow = Math.ceil(n / cols) - 1;
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / cols);
      push({ row, col: i % cols, zone: zoneOfRow(row, maxRow) });
    }
  } else if (pattern === "comb") {
    const n = Math.max(1, count);
    for (let i = 0; i < n; i++) {
      push({
        shape: "long",
        seats: perSide * 2,
        perSide,
        row: 0,
        col: i,
        zone: "middle",
      });
    }
  } else if (pattern === "single") {
    push({ shape: "long", seats: perSide * 2, perSide, row: 0, col: 0 });
  } else if (pattern === "u") {
    // コの字: 左右は片側着席の長卓、奥（後方）も片側着席
    push({ shape: "long", seats: perSide, perSide, oneSide: true, row: 0, col: 0, zone: "front" });
    push({ shape: "long", seats: perSide, perSide, oneSide: true, row: 0, col: 2, zone: "front" });
    push({ shape: "long", seats: perSide, perSide, oneSide: true, row: 1, col: 1, zone: "back" });
  } else {
    // ロの字: 四辺とも片側着席
    push({ shape: "long", seats: perSide, perSide, oneSide: true, row: 0, col: 1, zone: "front" });
    push({ shape: "long", seats: perSide, perSide, oneSide: true, row: 1, col: 0, zone: "middle" });
    push({ shape: "long", seats: perSide, perSide, oneSide: true, row: 1, col: 2, zone: "middle" });
    push({ shape: "long", seats: perSide, perSide, oneSide: true, row: 2, col: 1, zone: "back" });
  }
  return tables;
}

/** 式場提出用CSV: 肩書き・敬称付きの卓別名簿 */
export function venueCsv(data: AppData, plan: Plan): string {
  const guestById = new Map(data.guests.map((g) => [g.id, g]));
  const header = "卓,席番号,肩書き,名前,よみがな,側,アレルギー,配慮,メモ";
  const sideLabel = (side: Guest["side"]) =>
    side === "groom" ? "新郎側" : side === "bride" ? "新婦側" : "共通";
  const careLabel = (g: Guest) =>
    (g.careFlags ?? [])
      .map((f) =>
        f === "child"
          ? "子連れ"
          : f === "wheelchair"
            ? "車椅子"
            : f === "pregnant"
              ? "妊婦"
              : "高齢者",
      )
      .join(" ");
  const rows: string[] = [];
  const seated = new Set<string>();
  const sorted = [...data.tables].sort(
    (a, b) => (a.row ?? 99) - (b.row ?? 99) || (a.col ?? 99) - (b.col ?? 99),
  );
  for (const table of sorted) {
    const indexes = Object.keys(plan.assignments)
      .filter((sid) => sid.startsWith(table.id + ":"))
      .map((sid) => Number(sid.split(":")[1]))
      .sort((a, b) => a - b);
    for (const i of indexes) {
      const g = guestById.get(plan.assignments[seatId(table.id, i)]);
      if (!g) continue;
      seated.add(g.id);
      rows.push(
        [
          table.name,
          String(i + 1),
          g.title ?? "",
          displayName(g),
          g.kana,
          sideLabel(g.side),
          g.allergy,
          careLabel(g),
          g.memo,
        ]
          .map(csvEscape)
          .join(","),
      );
    }
  }
  for (const g of data.guests) {
    if (!seated.has(g.id) && g.attendance !== "no") {
      rows.push(
        ["未配置", "", g.title ?? "", displayName(g), g.kana, sideLabel(g.side), g.allergy, careLabel(g), g.memo]
          .map(csvEscape)
          .join(","),
      );
    }
  }
  return [header, ...rows].join("\n");
}
