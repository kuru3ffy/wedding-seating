export type Side = "groom" | "bride" | "common";
export type Attendance = "yes" | "maybe" | "no";
export type TableShape = "round" | "long" | "oval" | "square";
export type Gender = "male" | "female" | "";
export type CareFlag = "child" | "wheelchair" | "pregnant" | "elderly";
export type Honorific = "auto" | "on" | "off";
export type TakasagoKind = "table" | "sofa" | "chair" | "none";
export type KinStrength = "weak" | "normal" | "strong";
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
  /** 肩書き（例: 新郎父）。敬称判定にも使う */
  title?: string;
  gender?: Gender;
  /** 夫婦ペアの相手ゲストID */
  partnerId?: string;
  /** 配慮フラグ（子連れ・車椅子・妊婦・高齢者） */
  careFlags?: CareFlag[];
  /** ベビーチェア等、卓の定員に数えない */
  noCount?: boolean;
  /** 敬称「様」: auto=肩書きで判定 / on=付ける / off=付けない */
  honorific?: Honorific;
  /** 高砂なし形式でゲストとして配置する新郎・新婦 */
  coupleRole?: "groom" | "bride";
}

export interface TableDef {
  id: string;
  name: string;
  shape: TableShape;
  seats: number;
  zone: Zone;
  /** 配置パターン生成時の行列位置（row=0が高砂側の最前列） */
  row?: number;
  col?: number;
  /** 長卓の片側人数 */
  perSide?: number;
  /** 長卓で片側のみ着席 */
  oneSide?: boolean;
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

/** 式場・プロジェクト設定（旧データには無いため optional、読み込み時に補完） */
export interface Settings {
  maxGuests: number;
  maxTables: number;
  takasago: TakasagoKind;
  /** 高砂の同席者名（媒酌人など） */
  takasagoMembers: string[];
  /** 新郎新婦の左右入替（通常は向かって左が新郎） */
  coupleSwap: boolean;
  /** 新郎側／新婦側の左右入替（通常は向かって左が新郎側） */
  sideSwap: boolean;
  /** 親族後方ルール */
  kinBackEnabled: boolean;
  kinBackStrength: KinStrength;
  /** 主賓・上司の最前列ルール */
  vipFrontEnabled: boolean;
  /** 配慮フラグのゲストを出入口側へ寄せる */
  careBackEnabled: boolean;
  /** 両家混在卓を許可する */
  mixSidesAllowed: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  maxGuests: 200,
  maxTables: 30,
  takasago: "table",
  takasagoMembers: [],
  coupleSwap: false,
  sideSwap: false,
  kinBackEnabled: true,
  kinBackStrength: "normal",
  vipFrontEnabled: true,
  careBackEnabled: true,
  mixSidesAllowed: true,
};

/** 変更履歴の1件（プロジェクトデータ内に持ち、サーバー同期で共有される） */
export interface HistoryEntry {
  id: string;
  /** ISO日時 */
  at: string;
  /** 変更者（ログイン中は名前またはメール、未ログイン時は「自分」） */
  actor: string;
  message: string;
  /**
   * 連続変更を1件にまとめるためのキー（式場設定の入力途中など）。
   * 同じキー・同じ変更者の直近の履歴は上書きされる。
   */
  key?: string;
}

/** 変更履歴の保持上限（古いものから捨てる） */
export const MAX_HISTORY = 200;

/** コメントの1件（プロジェクトデータ内に持ち、サーバー同期で共有される） */
export interface CommentEntry {
  id: string;
  /** ISO日時 */
  at: string;
  /** 投稿者（ログイン中は名前またはメール、未ログイン時は「自分」） */
  author: string;
  /** ログイン中の投稿者メール。自分のコメントだけ削除できる判定に使う */
  authorEmail?: string;
  /** 対象の卓ID。未指定ならプロジェクト全体へのコメント */
  tableId?: string;
  text: string;
}

/** コメントの保持上限（古いものから捨てる） */
export const MAX_COMMENTS = 500;

export interface AppData {
  guests: Guest[];
  tables: TableDef[];
  plans: Plan[];
  activePlanId: string;
  rules: PairRule[];
  settings?: Settings;
  /** 変更履歴（旧データには無いため optional） */
  history?: HistoryEntry[];
  /** コメント（旧データには無いため optional） */
  comments?: CommentEntry[];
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

export const SHAPE_LABEL: Record<TableShape, string> = {
  round: "円卓",
  long: "長卓",
  oval: "オーバル卓",
  square: "正方形卓",
};

export const TAKASAGO_LABEL: Record<TakasagoKind, string> = {
  table: "メインテーブル",
  sofa: "高砂ソファ",
  chair: "高砂チェア",
  none: "高砂なし",
};

export const CARE_LABEL: Record<CareFlag, string> = {
  child: "子連れ",
  wheelchair: "車椅子",
  pregnant: "妊婦",
  elderly: "高齢者",
};
