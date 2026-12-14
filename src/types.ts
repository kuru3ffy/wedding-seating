export type Side = "groom" | "bride" | "common";
export type Attendance = "yes" | "maybe" | "no";
export type TableShape = "round" | "long";
export type Zone = "front" | "middle" | "back";
export type RuleKind = "recommend" | "ng";

export interface Guest {
  id: string;
  name: string;
  kana: string;
  side: Side;
  tags: string[];
  attendance: Attendance;
  allergy: string;
  speech: boolean;
  memo: string;
}

export interface TableDef {
  id: string;
  name: string;
  shape: TableShape;
  seats: number;
  zone: Zone;
}

export interface Plan {
  id: string;
  name: string;
  /** seatId -> guestId */
  assignments: Record<string, string>;
  /** seatId -> fixed */
  fixed: Record<string, boolean>;
  /** guestId -> 配置理由 */
  reasons: Record<string, string>;
}

export interface PairRule {
  id: string;
  a: string;
  b: string;
  kind: RuleKind;
}

export interface AppData {
  guests: Guest[];
  tables: TableDef[];
  plans: Plan[];
  activePlanId: string;
  rules: PairRule[];
}

export const seatId = (tableId: string, index: number) => `${tableId}:${index}`;

export const SIDE_LABEL: Record<Side, string> = {
  groom: "新郎側",
  bride: "新婦側",
  common: "共通",
};

export const ATTENDANCE_LABEL: Record<Attendance, string> = {
  yes: "出席",
  maybe: "仮出席",
  no: "欠席",
};

export const ZONE_LABEL: Record<Zone, string> = {
  front: "前方",
  middle: "中央",
  back: "後方",
};

/** 基本仕様の上限 */
export const MAX_GUESTS = 200;
export const MAX_TABLES = 30;

/** 印刷・PDF出力の種類 */
export type PrintMode = "prep" | "staff" | "guest";
export const PRINT_MODE_LABEL: Record<PrintMode, string> = {
  prep: "準備用",
  staff: "スタッフ用",
  guest: "ゲスト用",
};

/** 印刷の形式（配置図＝席の並びのまま／一覧） */
export type PrintFormat = "layout" | "list";
export const PRINT_FORMAT_LABEL: Record<PrintFormat, string> = {
  layout: "配置図",
  list: "一覧",
};
