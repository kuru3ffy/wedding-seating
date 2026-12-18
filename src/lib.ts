import type { AppData, Guest, PairRule, Plan, TableDef } from "./types";
import { MAX_GUESTS, MAX_TABLES, seatId } from "./types";

export const uid = () =>
  Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

export const STORAGE_KEY = "wedding-seating-v1";

export function loadData(): AppData | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AppData;
    if (!parsed.guests || !parsed.tables || !parsed.plans) return null;
    return parsed;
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
  };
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
  if (d.guests.length > MAX_GUESTS || d.tables.length > MAX_TABLES) {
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
    });
  }
  const tables: TableDef[] = [];
  for (const t of d.tables) {
    if (!isRecord(t) || !isStr(t.id) || !isStr(t.name)) return null;
    const seats =
      typeof t.seats === "number" && Number.isFinite(t.seats)
        ? Math.min(20, Math.max(1, Math.floor(t.seats)))
        : 8;
    tables.push({
      id: t.id,
      name: t.name,
      shape: t.shape === "long" ? "long" : "round",
      seats,
      zone: t.zone === "front" || t.zone === "back" ? t.zone : "middle",
    });
  }
  const guestIds = new Set(guests.map((g) => g.id));
  const validSeats = new Set(allSeatIds(tables));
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
  return { guests, tables, plans, activePlanId, rules };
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

/** 隣・対面になる席のインデックス一覧 */
function adjacentSeatIndexes(table: TableDef, index: number): number[] {
  const n = table.seats;
  if (table.shape === "round") {
    return [(index + 1) % n, (index - 1 + n) % n];
  }
  const topCount = Math.ceil(n / 2);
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
): AutoAssignResult {
  const guestById = new Map(guests.map((g) => [g.id, g]));
  const assignments: Record<string, string> = {};
  const reasons: Record<string, string> = { ...plan.reasons };

  // 固定席を先に確定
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
  // 制約の多い順（ルール関与数→タグ数）に処理すると安定する
  const ruleCount = (id: string) =>
    rules.filter((r) => r.a === id || r.b === id).length;
  targets.sort(
    (x, y) =>
      ruleCount(y.id) - ruleCount(x.id) || y.tags.length - x.tags.length,
  );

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

  const unseated: string[] = [];

  for (const guest of targets) {
    let bestSeat: string | null = null;
    let bestScore = -Infinity;
    let bestWhy: string[] = [];

    for (const table of tables) {
      const mates = tablemates(table.id);
      for (let i = 0; i < table.seats; i++) {
        const sid = seatId(table.id, i);
        if (occupied.has(sid)) continue;

        let score = 0;
        const why: string[] = [];
        const shared = new Map<string, number>();
        for (const mate of mates) {
          for (const tag of guest.tags) {
            if (mate.tags.includes(tag)) {
              score += 2;
              shared.set(tag, (shared.get(tag) ?? 0) + 1);
            }
          }
          for (const rule of rules) {
            const isPair =
              (rule.a === guest.id && rule.b === mate.id) ||
              (rule.b === guest.id && rule.a === mate.id);
            if (!isPair) continue;
            if (rule.kind === "recommend") {
              score += 6;
              why.push(`${mate.name}さんと推奨ペア`);
            } else {
              score -= 100;
            }
          }
        }
        for (const [tag, n] of shared) {
          why.push(`タグ #${tag} が同卓${n}人と一致`);
        }
        if (guest.tags.includes("親族") && table.zone === "back") {
          score += 3;
          why.push("親族のため後方の卓を優先");
        }
        if (guest.speech && table.zone === "front") {
          score += 3;
          why.push("スピーチのため前方の卓を優先");
        }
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
            score += 3;
            const mate = guestById.get(nid);
            if (mate) why.push(`${mate.name}さんの隣・対面の席`);
          }
        }
        // ばらけすぎ防止の微加点（同卓に人がいる席を優先）
        score += mates.length * 0.1;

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

  // NG違反の警告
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
  for (const gid of unseated) {
    const g = guestById.get(gid);
    if (g) warnings.push(`席が足りず未配置: ${g.name}さん`);
  }

  return { assignments, reasons, warnings, unseated };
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
