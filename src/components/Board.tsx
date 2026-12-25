import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode, RefObject } from "react";
import {
  Badge,
  Box,
  Button,
  Card,
  Flex,
  Select,
  Text,
} from "@radix-ui/themes";
import type {
  Guest,
  Plan,
  PrintFormat,
  PrintMode,
  Settings,
  TableDef,
  TableShape,
} from "../types";
import {
  PRINT_FORMAT_LABEL,
  PRINT_MODE_LABEL,
  SHAPE_LABEL,
  TAKASAGO_LABEL,
  ZONE_LABEL,
  seatId,
} from "../types";
import type { LayoutPattern } from "../lib";
import {
  LAYOUT_PATTERN_LABEL,
  generateTables,
  seatsToCsv,
  uid,
} from "../lib";

interface Props {
  guests: Guest[];
  tables: TableDef[];
  plan: Plan;
  warnings: string[];
  printMode: PrintMode;
  onPrintModeChange: (mode: PrintMode) => void;
  printFormat: PrintFormat;
  onPrintFormatChange: (format: PrintFormat) => void;
  onPlanChange: (plan: Plan) => void;
  onTablesChange: (tables: TableDef[]) => void;
  onAutoAssign: () => void;
  settings: Settings;
  /** 式場提出CSV用に全データが必要なため親から受け取る */
  onVenueCsv: () => void;
}

function GuestChip({
  guest,
  small = false,
}: {
  guest: Guest;
  small?: boolean;
}) {
  return (
    <Box
      className="guest-chip"
      style={{
        padding: small ? "2px 6px" : "6px 10px",
        fontSize: small ? 11 : 13,
      }}
    >
      <span>{guest.name}</span>
      {guest.speech && <span className="chip-note">スピーチ</span>}
      {guest.allergy && (
        <span className="chip-note">アレルギー: {guest.allergy}</span>
      )}
    </Box>
  );
}

function DraggableGuest({
  guest,
  disabled = false,
  children,
}: {
  guest: Guest;
  disabled?: boolean;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `guest:${guest.id}`,
    disabled,
  });
  return (
    <div
      ref={setNodeRef}
      {...(disabled ? {} : listeners)}
      {...attributes}
      style={{
        opacity: isDragging ? 0.4 : 1,
        // キャンバス内ではブラウザのスクロールに取られず、
        // 長押しで席ドラッグ、スワイプでキャンバスのパンに使う
        touchAction: "none",
        cursor: disabled ? "default" : "grab",
      }}
    >
      {children}
    </div>
  );
}

function Seat({
  table,
  index,
  guest,
  fixed,
  reason,
  width,
  onToggleFixed,
  onRemove,
}: {
  table: TableDef;
  index: number;
  guest: Guest | undefined;
  fixed: boolean;
  reason?: string;
  width?: number;
  onToggleFixed: () => void;
  onRemove: () => void;
}) {
  const sid = seatId(table.id, index);
  // 固定席（着席中）にはドロップできない
  const { setNodeRef, isOver } = useDroppable({
    id: `seat:${sid}`,
    disabled: fixed && !!guest,
  });
  return (
    <div
      ref={setNodeRef}
      className={`seat ${isOver ? "seat-over" : ""} ${guest ? "seat-filled" : ""} ${fixed && guest ? "seat-fixed" : ""}`}
      style={width ? { width } : undefined}
      title={reason ? `配置理由: ${reason}` : undefined}
    >
      {guest ? (
        <DraggableGuest guest={guest} disabled={fixed}>
          <Text size="2" weight="bold" className="seat-name" as="div">
            {guest.name}
          </Text>
          <Flex align="center" gap="2" justify="center">
            <button
              className="seat-btn"
              title={fixed ? "固定を解除" : "この席に固定"}
              onClick={(e) => {
                e.stopPropagation();
                onToggleFixed();
              }}
            >
              {fixed ? "解除" : "固定"}
            </button>
            {!fixed && (
              <button
                className="seat-btn"
                title="未配置に戻す"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove();
                }}
              >
                外す
              </button>
            )}
          </Flex>
          {guest.allergy && (
            <Text size="1" color="red" align="center" as="div">
              アレルギー: {guest.allergy}
            </Text>
          )}
        </DraggableGuest>
      ) : (
        <Text size="1" color="gray">
          空席
        </Text>
      )}
    </div>
  );
}

interface TableViewProps {
  plan: Plan;
  guestById: Map<string, Guest>;
  onToggleFixed: (sid: string) => void;
  onRemove: (sid: string) => void;
}

function RoundTable({
  table,
  ...rest
}: { table: TableDef } & TableViewProps) {
  const size = 316;
  // 席ボックスが枠からはみ出さず、隣同士も重ならない半径と幅
  const radius = table.seats <= 8 ? 116 : table.seats <= 10 ? 123 : 128;
  const seatWidth = table.seats <= 8 ? 80 : table.seats <= 10 ? 70 : 60;
  const pos = (i: number): { x: number; y: number } => {
    if (table.shape === "square") {
      // 正方形の周囲に等間隔で並べる
      const half = 118;
      const per = table.seats / 4;
      const side = Math.floor(i / per) % 4;
      const t = per === 0 ? 0 : (i % per) / per;
      const c = -half + 2 * half * t;
      if (side === 0) return { x: size / 2 + c, y: size / 2 - half };
      if (side === 1) return { x: size / 2 + half, y: size / 2 + c };
      if (side === 2) return { x: size / 2 - c, y: size / 2 + half };
      return { x: size / 2 - half, y: size / 2 - c };
    }
    const angle = (2 * Math.PI * i) / table.seats - Math.PI / 2;
    const rx = table.shape === "oval" ? radius * 1.18 : radius;
    const ry = table.shape === "oval" ? radius * 0.82 : radius;
    return { x: size / 2 + rx * Math.cos(angle), y: size / 2 + ry * Math.sin(angle) };
  };
  return (
    <div className="round-table-wrap" style={{ width: size, height: size }}>
      <div
        className="round-table-center"
        style={
          table.shape === "oval"
            ? { width: 150, borderRadius: "50%" }
            : table.shape === "square"
              ? { borderRadius: 4 }
              : undefined
        }
      >
        <span className="table-name">{table.name}</span>
        <Text size="1" color="gray">
          {SHAPE_LABEL[table.shape]}・{table.seats}名・{ZONE_LABEL[table.zone]}
        </Text>
      </div>
      {Array.from({ length: table.seats }, (_, i) => {
        const { x, y } = pos(i);
        const sid = seatId(table.id, i);
        const gid = rest.plan.assignments[sid];
        return (
          <div
            key={sid}
            className="seat-pos"
            style={{ left: x, top: y }}
          >
            <Seat
              table={table}
              index={i}
              guest={gid ? rest.guestById.get(gid) : undefined}
              fixed={!!rest.plan.fixed[sid]}
              width={seatWidth}
              reason={gid ? rest.plan.reasons[gid] : undefined}
              onToggleFixed={() => rest.onToggleFixed(sid)}
              onRemove={() => rest.onRemove(sid)}
            />
          </div>
        );
      })}
    </div>
  );
}

/** 高砂の表示（形式・新郎新婦の左右・同席者） */
function TakasagoBar({
  guests,
  settings,
}: {
  guests: Guest[];
  settings: Settings;
}) {
  const groom = guests.find((g) => g.coupleRole === "groom");
  const bride = guests.find((g) => g.coupleRole === "bride");
  const leftName = settings.coupleSwap ? (bride?.name ?? "新婦") : (groom?.name ?? "新郎");
  const rightName = settings.coupleSwap ? (groom?.name ?? "新郎") : (bride?.name ?? "新婦");
  const leftSide = settings.sideSwap ? "新婦側" : "新郎側";
  const rightSide = settings.sideSwap ? "新郎側" : "新婦側";
  return (
    <Box mb="4">
      <Flex justify="between" mb="1">
        <Text size="1" color="gray">{leftSide}</Text>
        <Text size="1" color="gray">{rightSide}</Text>
      </Flex>
      <Box className="takasago-bar">
        {settings.takasago === "none" ? (
          <Text size="2" color="gray">
            高砂なし（新郎新婦はゲスト卓に配置）
          </Text>
        ) : (
          <Flex gap="3" align="center" justify="center" wrap="wrap">
            <Text size="1" color="gray">{TAKASAGO_LABEL[settings.takasago]}</Text>
            <span className="takasago-name">{leftName}</span>
            <span className="takasago-name">{rightName}</span>
            {settings.takasagoMembers.map((m) => (
              <Text key={m} size="2">{m}</Text>
            ))}
          </Flex>
        )}
      </Box>
    </Box>
  );
}

interface CanvasTransform {
  x: number;
  y: number;
  k: number;
}

const MIN_ZOOM = 0.15;
const MAX_ZOOM = 2.5;
// パン開始を妨げる要素（操作系と席まわりは従来の操作を優先する）
const NO_PAN_SELECTOR =
  "button, input, select, textarea, summary, a, [role='combobox']";
const GUEST_SELECTOR = ".seat, .guest-chip";

/**
 * Excelのように縦横自由に移動・拡大縮小できるキャンバス。
 * 背景ドラッグでパン、ピンチ／Ctrl+ホイール／ボタンでズーム。
 * 席の名札はマウスでは従来どおりドラッグ、スマホでは長押しで席移動、
 * スワイプでパン（長押し成立前に動かすとパンになる）。
 */
function BoardCanvas({
  children,
  contentWidth,
  draggingGuestRef,
}: {
  children: ReactNode;
  contentWidth: number;
  draggingGuestRef: RefObject<boolean>;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const transformRef = useRef<CanvasTransform>({ x: 0, y: 0, k: 1 });
  // ユーザーが手で動かした後は自動フィットで位置を奪わない
  const dirtyRef = useRef(false);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const gestureRef = useRef<{
    mode: "maybe" | "pan" | "pinch";
    startX: number;
    startY: number;
    orig: CanvasTransform;
    onGuest: boolean;
    pinchDist: number;
    pinchCenter: { x: number; y: number };
  } | null>(null);
  const [zoomPct, setZoomPct] = useState(100);
  const [panning, setPanning] = useState(false);

  const clampTransform = useCallback((t: CanvasTransform): CanvasTransform => {
    const vp = viewportRef.current;
    const inner = innerRef.current;
    const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, t.k));
    if (!vp || !inner) return { ...t, k };
    // 内容が完全に見失われないよう、最低80pxは画面内に残す
    const keep = 80;
    const w = inner.offsetWidth * k;
    const h = inner.offsetHeight * k;
    return {
      k,
      x: Math.min(vp.clientWidth - keep, Math.max(keep - w, t.x)),
      y: Math.min(vp.clientHeight - keep, Math.max(keep - h, t.y)),
    };
  }, []);

  const applyTransform = useCallback(
    (t: CanvasTransform, dirty: boolean) => {
      const next = clampTransform(t);
      transformRef.current = next;
      if (dirty) dirtyRef.current = true;
      const inner = innerRef.current;
      if (inner) {
        inner.style.transform = `translate(${next.x}px, ${next.y}px) scale(${next.k})`;
      }
      const pct = Math.round(next.k * 100);
      setZoomPct((prev) => (prev === pct ? prev : pct));
    },
    [clampTransform],
  );

  const fit = useCallback(() => {
    const vp = viewportRef.current;
    const inner = innerRef.current;
    if (!vp || !inner || inner.offsetWidth === 0) return;
    const k = Math.min(
      1,
      vp.clientWidth / inner.offsetWidth,
      vp.clientHeight / inner.offsetHeight,
    );
    dirtyRef.current = false;
    applyTransform(
      {
        k,
        x: (vp.clientWidth - inner.offsetWidth * k) / 2,
        y: (vp.clientHeight - inner.offsetHeight * k) / 2,
      },
      false,
    );
  }, [applyTransform]);

  // 初期表示は全体が見える倍率。手で動かすまでは内容の増減にも追随する
  useLayoutEffect(() => {
    fit();
  }, [fit]);
  useEffect(() => {
    const vp = viewportRef.current;
    const inner = innerRef.current;
    if (!vp || !inner || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (!dirtyRef.current) fit();
    });
    ro.observe(vp);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [fit]);

  const zoomAt = useCallback(
    (px: number, py: number, factor: number) => {
      const t = transformRef.current;
      const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, t.k * factor));
      if (k === t.k) return;
      // カーソル／指の中心の下にある内容がずれないよう合わせる
      const cx = (px - t.x) / t.k;
      const cy = (py - t.y) / t.k;
      applyTransform({ k, x: px - cx * k, y: py - cy * k }, true);
    },
    [applyTransform],
  );

  const zoomByButton = (factor: number) => {
    const vp = viewportRef.current;
    if (!vp) return;
    zoomAt(vp.clientWidth / 2, vp.clientHeight / 2, factor);
  };

  // Ctrl+ホイール（トラックパッドのピンチもこれ）でズーム
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = vp.getBoundingClientRect();
      zoomAt(
        e.clientX - rect.left,
        e.clientY - rect.top,
        Math.exp(-e.deltaY * 0.0015),
      );
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const localPoint = (e: ReactPointerEvent) => {
    const rect = viewportRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 1) return;
    const target = e.target as HTMLElement;
    if (e.button === 0 && target.closest(NO_PAN_SELECTOR)) return;
    const p = localPoint(e);
    pointersRef.current.set(e.pointerId, p);
    if (pointersRef.current.size === 2) {
      // ピンチ開始。席ドラッグが始まっていたら取り消す
      if (draggingGuestRef.current) {
        document.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            code: "Escape",
            bubbles: true,
          }),
        );
      }
      const [a, b] = [...pointersRef.current.values()];
      gestureRef.current = {
        mode: "pinch",
        startX: p.x,
        startY: p.y,
        orig: { ...transformRef.current },
        onGuest: false,
        pinchDist: Math.hypot(a.x - b.x, a.y - b.y),
        pinchCenter: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      };
      setPanning(true);
      return;
    }
    gestureRef.current = {
      mode: "maybe",
      startX: p.x,
      startY: p.y,
      orig: { ...transformRef.current },
      onGuest: !!target.closest(GUEST_SELECTOR),
      pinchDist: 0,
      pinchCenter: p,
    };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const pointers = pointersRef.current;
    if (!pointers.has(e.pointerId)) return;
    const p = localPoint(e);
    pointers.set(e.pointerId, p);
    const g = gestureRef.current;
    if (!g) return;

    if (g.mode === "pinch" && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (g.pinchDist > 0) {
        // 開始時点の変換を基準に、中心の移動と指の開きを反映する
        const k = Math.min(
          MAX_ZOOM,
          Math.max(MIN_ZOOM, g.orig.k * (dist / g.pinchDist)),
        );
        const cx = (g.pinchCenter.x - g.orig.x) / g.orig.k;
        const cy = (g.pinchCenter.y - g.orig.y) / g.orig.k;
        applyTransform(
          { k, x: center.x - cx * k, y: center.y - cy * k },
          true,
        );
      }
      return;
    }

    if (g.mode === "maybe") {
      const moved = Math.hypot(p.x - g.startX, p.y - g.startY);
      if (moved < 8) return;
      // 名札の上では、マウスは席ドラッグ優先。
      // スマホは長押し成立前に動かした場合だけパンになる
      if (g.onGuest && e.pointerType === "mouse") return;
      if (draggingGuestRef.current) return;
      g.mode = "pan";
      setPanning(true);
      viewportRef.current?.setPointerCapture(e.pointerId);
    }
    if (g.mode === "pan") {
      applyTransform(
        {
          k: g.orig.k,
          x: g.orig.x + (p.x - g.startX),
          y: g.orig.y + (p.y - g.startY),
        },
        true,
      );
    }
  };

  const endPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    const g = gestureRef.current;
    if (pointersRef.current.size === 1 && g?.mode === "pinch") {
      // 片指が残ったら、その指を基準にパンへ引き継いで跳ねを防ぐ
      const [rest] = [...pointersRef.current.values()];
      gestureRef.current = {
        mode: "pan",
        startX: rest.x,
        startY: rest.y,
        orig: { ...transformRef.current },
        onGuest: false,
        pinchDist: 0,
        pinchCenter: rest,
      };
      return;
    }
    if (pointersRef.current.size === 0) {
      gestureRef.current = null;
      setPanning(false);
    }
  };

  return (
    <div
      ref={viewportRef}
      className={`board-viewport${panning ? " board-panning" : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
    >
      <div
        ref={innerRef}
        className="board-canvas-inner"
        style={{ width: contentWidth }}
      >
        {children}
      </div>
      <div className="board-canvas-controls">
        <button
          type="button"
          className="board-canvas-btn"
          aria-label="拡大"
          onClick={() => zoomByButton(1.25)}
        >
          ＋
        </button>
        <span className="board-canvas-zoom">{zoomPct}%</span>
        <button
          type="button"
          className="board-canvas-btn"
          aria-label="縮小"
          onClick={() => zoomByButton(0.8)}
        >
          －
        </button>
        <button
          type="button"
          className="board-canvas-btn board-canvas-fit"
          onClick={fit}
        >
          全体表示
        </button>
      </div>
    </div>
  );
}

export default function Board({
  guests,
  tables,
  plan,
  warnings,
  printMode,
  onPrintModeChange,
  printFormat,
  onPrintFormatChange,
  onPlanChange,
  onTablesChange,
  onAutoAssign,
  settings,
  onVenueCsv,
}: Props) {
  const [pattern, setPattern] = useState<LayoutPattern>("scatter");
  const [patternCount, setPatternCount] = useState(6);
  const [activeGuest, setActiveGuest] = useState<Guest | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    // スマホは長押しでドラッグ開始（通常のスワイプはスクロールに使う）
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 6 },
    }),
  );
  const guestById = new Map(guests.map((g) => [g.id, g]));
  const assignedIds = new Set(Object.values(plan.assignments));
  const pool = guests.filter(
    (g) => g.attendance !== "no" && !assignedIds.has(g.id),
  );
  const { setNodeRef: poolRef, isOver: poolOver } = useDroppable({ id: "pool" });
  const draggingGuestRef = useRef(false);

  // キャンバス内の卓の並び。行列位置がある卓はその位置どおりに置き、
  // ない卓は下に流し込む。内容の幅を固定して全体表示の倍率を決める
  const sortedTables = [...tables].sort(
    (a, b) => (a.row ?? 99) - (b.row ?? 99) || (a.col ?? 99) - (b.col ?? 99),
  );
  const cardWidth = (t: TableDef) =>
    t.shape === "long"
      ? Math.max(356, (t.perSide ?? Math.ceil(t.seats / 2)) * 96 + 32)
      : 356;
  const maxCardWidth = Math.max(356, ...tables.map(cardWidth));
  const positioned = tables.filter((t) => t.row != null && t.col != null);
  const cols =
    positioned.length > 0
      ? Math.max(...positioned.map((t) => t.col!)) + 1
      : Math.max(
          1,
          Math.min(tables.length, Math.round(Math.sqrt(tables.length * 1.6))),
        );
  const maxRow =
    positioned.length > 0 ? Math.max(...positioned.map((t) => t.row!)) : -1;
  let flowIndex = 0;
  const placement = new Map<string, { row: number; col: number }>();
  for (const t of sortedTables) {
    if (t.row != null && t.col != null) {
      placement.set(t.id, { row: t.row, col: t.col });
    } else {
      placement.set(t.id, {
        row: maxRow + 1 + Math.floor(flowIndex / cols),
        col: flowIndex % cols,
      });
      flowIndex++;
    }
  }
  const contentWidth = cols * maxCardWidth + (cols - 1) * 16 + 32;

  const handleDragEnd = (e: DragEndEvent) => {
    setActiveGuest(null);
    const guestId = String(e.active.id).replace("guest:", "");
    const overId = e.over ? String(e.over.id) : null;
    if (!overId) return;

    const assignments = { ...plan.assignments };
    const reasons = { ...plan.reasons };
    const fromSeat = Object.keys(assignments).find(
      (sid) => assignments[sid] === guestId,
    );

    if (overId === "pool") {
      if (fromSeat) {
        delete assignments[fromSeat];
        delete reasons[guestId];
        onPlanChange({ ...plan, assignments, reasons });
      }
      return;
    }
    if (!overId.startsWith("seat:")) return;
    const toSeat = overId.replace("seat:", "");
    if (fromSeat === toSeat) return;
    // 固定席のゲストは動かせず、固定席（着席中）への入れ替えもしない
    if (fromSeat && plan.fixed[fromSeat]) return;
    if (plan.fixed[toSeat] && assignments[toSeat]) return;
    const occupant = assignments[toSeat];
    if (fromSeat) delete assignments[fromSeat];
    if (occupant && occupant !== guestId) {
      if (fromSeat) {
        assignments[fromSeat] = occupant;
      }
      delete reasons[occupant];
    }
    assignments[toSeat] = guestId;
    delete reasons[guestId];
    onPlanChange({ ...plan, assignments, reasons });
  };

  const toggleFixed = (sid: string) => {
    onPlanChange({
      ...plan,
      fixed: { ...plan.fixed, [sid]: !plan.fixed[sid] },
    });
  };
  const removeFromSeat = (sid: string) => {
    const assignments = { ...plan.assignments };
    const gid = assignments[sid];
    delete assignments[sid];
    const reasons = { ...plan.reasons };
    if (gid) delete reasons[gid];
    onPlanChange({ ...plan, assignments, reasons });
  };

  const addTable = () => {
    if (tables.length >= settings.maxTables) {
      window.alert(`卓は最大${settings.maxTables}卓までです（式場設定で変更できます）。`);
      return;
    }
    // 既存の卓名と重ならない名前を付ける（A卓、B卓、…、Z卓、AA卓、…）
    const used = new Set(tables.map((t) => t.name));
    let name = "";
    for (let n = 0; ; n++) {
      let label = "";
      let x = n;
      do {
        label = String.fromCharCode(65 + (x % 26)) + label;
        x = Math.floor(x / 26) - 1;
      } while (x >= 0);
      name = `${label}卓`;
      if (!used.has(name)) break;
    }
    const t: TableDef = {
      id: uid(),
      name,
      shape: "round",
      seats: 8,
      zone: "middle",
    };
    onTablesChange([...tables, t]);
  };
  // 卓の削除・席数減少で溢れた割当の掃除は App 側（全配置案）で行う
  const updateTable = (t: TableDef) => {
    const before = tables.find((x) => x.id === t.id);
    if (before && t.seats < before.seats) {
      const overflow = Object.entries(plan.assignments)
        .filter(([sid]) => {
          const [tid, idx] = sid.split(":");
          return tid === t.id && Number(idx) >= t.seats;
        })
        .map(([, gid]) => guestById.get(gid))
        .filter((g) => g && !g.noCount);
      if (overflow.length > 0) {
        const names = overflow.map((g) => g!.name).join("、");
        if (
          !window.confirm(
            `定員を${t.seats}名に減らすと、${names} さんが未配置に戻ります。よろしいですか？`,
          )
        ) {
          return;
        }
      }
    }
    onTablesChange(tables.map((x) => (x.id === t.id ? t : x)));
  };
  const applyPattern = () => {
    const generated = generateTables(pattern, patternCount);
    if (generated.length > settings.maxTables) {
      window.alert(
        `生成される卓数（${generated.length}卓）が上限${settings.maxTables}卓を超えています。`,
      );
      return;
    }
    if (
      !window.confirm(
        `「${LAYOUT_PATTERN_LABEL[pattern]}」で卓を作り直します（${generated.length}卓）。現在の卓と配置はすべて置き換わります。よろしいですか？`,
      )
    ) {
      return;
    }
    onTablesChange(generated);
  };
  const deleteTable = (id: string) => {
    onTablesChange(tables.filter((t) => t.id !== id));
  };
  const resetTable = (table: TableDef) => {
    if (
      !window.confirm(
        `${table.name}の座席をすべて空に戻します。よろしいですか？`,
      )
    ) {
      return;
    }
    const assignments = { ...plan.assignments };
    const fixed = { ...plan.fixed };
    const reasons = { ...plan.reasons };
    for (const sid of Object.keys(assignments)) {
      if (sid.startsWith(table.id + ":")) {
        delete reasons[assignments[sid]];
        delete assignments[sid];
      }
    }
    for (const sid of Object.keys(fixed)) {
      if (sid.startsWith(table.id + ":")) delete fixed[sid];
    }
    onPlanChange({ ...plan, assignments, fixed, reasons });
  };

  return (
    <Box>
      <Flex justify="between" align="center" mb="3" wrap="wrap" gap="2">
        <span className="section-title">配置ボード（{plan.name}）</span>
        <Flex gap="2" wrap="wrap">
          <Button size="2" className="btn-ink" onClick={onAutoAssign}>
            自動配置
          </Button>
          <Button size="2" variant="soft" color="gray" onClick={addTable}>
            ＋ 卓を追加
          </Button>
          <Button
            size="2"
            variant="soft"
            color="gray"
            onClick={() => window.print()}
          >
            印刷 / PDF
          </Button>
        </Flex>
      </Flex>
      <details className="fold" style={{ marginTop: 0, marginBottom: 12 }}>
        <summary>印刷の種類・形式、CSV出力、配置のリセット</summary>
        <Flex className="fold-body" gap="2" align="center" wrap="wrap">
          <Select.Root
            size="2"
            value={printMode}
            onValueChange={(v) => onPrintModeChange(v as PrintMode)}
          >
            <Select.Trigger aria-label="印刷の種類" />
            <Select.Content>
              {(Object.keys(PRINT_MODE_LABEL) as PrintMode[]).map((m) => (
                <Select.Item key={m} value={m}>
                  {PRINT_MODE_LABEL[m]}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
          <Select.Root
            size="2"
            value={printFormat}
            onValueChange={(v) => onPrintFormatChange(v as PrintFormat)}
          >
            <Select.Trigger aria-label="印刷の形式" />
            <Select.Content>
              {(Object.keys(PRINT_FORMAT_LABEL) as PrintFormat[]).map((f) => (
                <Select.Item key={f} value={f}>
                  {PRINT_FORMAT_LABEL[f]}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
          <Button
            size="2"
            variant="soft"
            color="gray"
            onClick={() => {
              const csv = seatsToCsv(
                { guests, tables, plans: [plan], activePlanId: plan.id, rules: [] },
                plan,
              );
              const blob = new Blob(["\uFEFF" + csv], {
                type: "text/csv;charset=utf-8",
              });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = "seating.csv";
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            座席CSV
          </Button>
          <Button size="2" variant="soft" color="gray" onClick={onVenueCsv}>
            式場提出CSV
          </Button>
          <Button
            size="2"
            variant="soft"
            color="gray"
            onClick={() => {
              if (
                window.confirm(
                  "この配置案の座席をすべて空に戻します。ゲスト・卓・ルールは残ります。よろしいですか？",
                )
              ) {
                onPlanChange({
                  ...plan,
                  assignments: {},
                  fixed: {},
                  reasons: {},
                });
              }
            }}
          >
            配置をリセット
          </Button>
        </Flex>
      </details>

      <details className="fold" style={{ marginTop: 0, marginBottom: 12 }}>
        <summary>配置パターンで卓を作り直す</summary>
        <Flex className="fold-body" gap="2" align="center" wrap="wrap">
        <Text size="2" weight="bold">配置パターン:</Text>
        <Select.Root
          size="2"
          value={pattern}
          onValueChange={(v) => setPattern(v as LayoutPattern)}
        >
          <Select.Trigger aria-label="配置パターン" />
          <Select.Content>
            {(Object.keys(LAYOUT_PATTERN_LABEL) as LayoutPattern[]).map((k) => (
              <Select.Item key={k} value={k}>
                {LAYOUT_PATTERN_LABEL[k]}
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
        {(pattern === "scatter" || pattern === "comb") && (
          <Flex gap="1" align="center">
            <input
              type="number"
              min={1}
              max={settings.maxTables}
              value={patternCount}
              onChange={(e) =>
                setPatternCount(Math.max(1, Math.floor(Number(e.target.value)) || 1))
              }
              style={{ width: 64 }}
              aria-label={pattern === "comb" ? "長卓の本数" : "卓数"}
            />
            <Text size="2" color="gray">
              {pattern === "comb" ? "本" : "卓"}
            </Text>
          </Flex>
        )}
        <Button size="2" variant="soft" color="gray" onClick={applyPattern}>
          パターンで卓を生成
        </Button>
        <Text size="1" color="gray">
          上座は高砂に近い前方です。生成した卓は行列位置を保持します。
        </Text>
        </Flex>
      </details>

      {warnings.length > 0 && (
        <Card mb="3" className="warning-card">
          <Flex direction="column" gap="1">
            {warnings.map((w, i) => (
              <Text key={i} size="2" color="red">
                {w}
              </Text>
            ))}
          </Flex>
        </Card>
      )}

      <DndContext
        sensors={sensors}
        onDragStart={(e: DragStartEvent) => {
          draggingGuestRef.current = true;
          const gid = String(e.active.id).replace("guest:", "");
          setActiveGuest(guestById.get(gid) ?? null);
        }}
        onDragEnd={(e) => {
          draggingGuestRef.current = false;
          handleDragEnd(e);
        }}
        onDragCancel={() => {
          draggingGuestRef.current = false;
          setActiveGuest(null);
        }}
      >
        <Card mb="4" ref={poolRef} className={poolOver ? "pool-over" : ""}>
          <Text size="2" weight="bold" mb="2" as="div">
            未配置のゲスト（{pool.length}人）― 席へドラッグ
          </Text>
          <Flex gap="2" wrap="wrap">
            {pool.map((g) => (
              <DraggableGuest key={g.id} guest={g}>
                <GuestChip guest={g} />
              </DraggableGuest>
            ))}
            {pool.length === 0 && (
              <Text size="2" color="gray">
                全員配置済みです
              </Text>
            )}
          </Flex>
        </Card>

        <BoardCanvas
          contentWidth={contentWidth}
          draggingGuestRef={draggingGuestRef}
        >
          <TakasagoBar guests={guests} settings={settings} />
          <div
            className="board-tables-grid"
            style={{
              gridTemplateColumns: `repeat(${cols}, ${maxCardWidth}px)`,
            }}
          >
          {sortedTables.map((table) => (
            <Card
              key={table.id}
              className="table-card"
              style={{
                width: cardWidth(table),
                gridRow: placement.get(table.id)!.row + 1,
                gridColumn: placement.get(table.id)!.col + 1,
              }}
            >
              <details className="fold fold-plain">
                <summary>{table.name}の設定</summary>
              <Flex justify="between" align="center" mb="2" gap="2" wrap="wrap" className="fold-body">
                <Flex gap="2" align="center">
                  <Select.Root
                    size="1"
                    value={table.shape}
                    onValueChange={(v) =>
                      updateTable({ ...table, shape: v as TableDef["shape"] })
                    }
                  >
                    <Select.Trigger />
                    <Select.Content>
                      {(Object.keys(SHAPE_LABEL) as TableShape[]).map((k) => (
                        <Select.Item key={k} value={k}>
                          {SHAPE_LABEL[k]}
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select.Root>
                  <Select.Root
                    size="1"
                    value={table.zone}
                    onValueChange={(v) =>
                      updateTable({ ...table, zone: v as TableDef["zone"] })
                    }
                  >
                    <Select.Trigger />
                    <Select.Content>
                      <Select.Item value="front">前方</Select.Item>
                      <Select.Item value="middle">中央</Select.Item>
                      <Select.Item value="back">後方</Select.Item>
                    </Select.Content>
                  </Select.Root>
                  {table.shape === "long" ? (
                    <Flex gap="1" align="center">
                      <Text size="1" color="gray">片側</Text>
                      <input
                        type="number"
                        min={1}
                        max={15}
                        value={table.perSide ?? Math.ceil(table.seats / 2)}
                        aria-label="長卓の片側人数"
                        style={{ width: 52 }}
                        onChange={(e) => {
                          const perSide = Math.min(
                            15,
                            Math.max(1, Math.floor(Number(e.target.value)) || 1),
                          );
                          updateTable({
                            ...table,
                            perSide,
                            seats: table.oneSide ? perSide : perSide * 2,
                          });
                        }}
                      />
                      <Text size="1" color="gray">人</Text>
                      <Select.Root
                        size="1"
                        value={table.oneSide ? "one" : "both"}
                        onValueChange={(v) => {
                          const perSide =
                            table.perSide ?? Math.ceil(table.seats / 2);
                          const oneSide = v === "one";
                          updateTable({
                            ...table,
                            perSide,
                            oneSide,
                            seats: oneSide ? perSide : perSide * 2,
                          });
                        }}
                      >
                        <Select.Trigger aria-label="長卓の着席側" />
                        <Select.Content>
                          <Select.Item value="both">両側</Select.Item>
                          <Select.Item value="one">片側のみ</Select.Item>
                        </Select.Content>
                      </Select.Root>
                    </Flex>
                  ) : (
                    <Flex gap="1" align="center">
                      <Select.Root
                        size="1"
                        value={
                          [6, 8, 10, 12].includes(table.seats)
                            ? String(table.seats)
                            : "custom"
                        }
                        onValueChange={(v) => {
                          if (v !== "custom") {
                            updateTable({ ...table, seats: Number(v) });
                          }
                        }}
                      >
                        <Select.Trigger aria-label="定員プリセット" />
                        <Select.Content>
                          {[6, 8, 10, 12].map((n) => (
                            <Select.Item key={n} value={String(n)}>
                              {n}名掛け
                            </Select.Item>
                          ))}
                          <Select.Item value="custom">自由入力</Select.Item>
                        </Select.Content>
                      </Select.Root>
                      <input
                        type="number"
                        min={2}
                        max={30}
                        value={table.seats}
                        aria-label="定員"
                        style={{ width: 52 }}
                        onChange={(e) => {
                          const seats = Math.min(
                            30,
                            Math.max(2, Math.floor(Number(e.target.value)) || 2),
                          );
                          updateTable({ ...table, seats });
                        }}
                      />
                      <Text size="1" color="gray">名</Text>
                    </Flex>
                  )}
                </Flex>
                <Flex gap="1">
                  <Button
                    size="1"
                    variant="ghost"
                    color="gray"
                    onClick={() => resetTable(table)}
                  >
                    この卓をリセット
                  </Button>
                  <Button
                    size="1"
                    variant="ghost"
                    color="red"
                    onClick={() => deleteTable(table.id)}
                  >
                    卓を削除
                  </Button>
                </Flex>
              </Flex>
              </details>

              {table.shape !== "long" ? (
                <RoundTable
                  table={table}
                  plan={plan}
                  guestById={guestById}
                  onToggleFixed={toggleFixed}
                  onRemove={removeFromSeat}
                />
              ) : (
                <Box>
                  <Flex gap="1" wrap="wrap" justify="center" mb="1">
                    {Array.from(
                      {
                        length: table.oneSide
                          ? table.seats
                          : (table.perSide ?? Math.ceil(table.seats / 2)),
                      },
                      (_, i) => i,
                    ).map((i) => {
                      const sid = seatId(table.id, i);
                      const gid = plan.assignments[sid];
                      return (
                        <Seat
                          key={sid}
                          table={table}
                          index={i}
                          guest={gid ? guestById.get(gid) : undefined}
                          fixed={!!plan.fixed[sid]}
                          reason={gid ? plan.reasons[gid] : undefined}
                          onToggleFixed={() => toggleFixed(sid)}
                          onRemove={() => removeFromSeat(sid)}
                        />
                      );
                    })}
                  </Flex>
                  <Box className="long-table-bar">
                    <Text size="1" align="center" as="div">
                      <span className="table-name">{table.name}</span>（
                      {ZONE_LABEL[table.zone]}）
                    </Text>
                  </Box>
                  {!table.oneSide && (
                  <Flex gap="1" wrap="wrap" justify="center" mt="1">
                    {Array.from(
                      {
                        length:
                          table.seats -
                          (table.perSide ?? Math.ceil(table.seats / 2)),
                      },
                      (_, i) =>
                        (table.perSide ?? Math.ceil(table.seats / 2)) + i,
                    ).map((i) => {
                      const sid = seatId(table.id, i);
                      const gid = plan.assignments[sid];
                      return (
                        <Seat
                          key={sid}
                          table={table}
                          index={i}
                          guest={gid ? guestById.get(gid) : undefined}
                          fixed={!!plan.fixed[sid]}
                          reason={gid ? plan.reasons[gid] : undefined}
                          onToggleFixed={() => toggleFixed(sid)}
                          onRemove={() => removeFromSeat(sid)}
                        />
                      );
                    })}
                  </Flex>
                  )}
                </Box>
              )}

              {(() => {
                const extra = Object.keys(plan.assignments)
                  .filter((sid) => {
                    const [tid, idx] = sid.split(":");
                    return tid === table.id && Number(idx) >= table.seats;
                  })
                  .sort(
                    (a, b) =>
                      Number(a.split(":")[1]) - Number(b.split(":")[1]),
                  );
                if (extra.length === 0) return null;
                return (
                  <Flex gap="1" wrap="wrap" justify="center" mt="2" align="center">
                    <Text size="1" color="gray">定員外:</Text>
                    {extra.map((sid) => {
                      const gid = plan.assignments[sid];
                      return (
                        <Seat
                          key={sid}
                          table={table}
                          index={Number(sid.split(":")[1])}
                          guest={gid ? guestById.get(gid) : undefined}
                          fixed={!!plan.fixed[sid]}
                          reason={gid ? plan.reasons[gid] : undefined}
                          onToggleFixed={() => toggleFixed(sid)}
                          onRemove={() => removeFromSeat(sid)}
                        />
                      );
                    })}
                  </Flex>
                );
              })()}

              <Flex gap="1" mt="2" wrap="wrap">
                {Object.entries(plan.assignments)
                  .filter(([sid]) => sid.startsWith(table.id + ":"))
                  .map(([, gid]) => {
                    const g = guestById.get(gid);
                    if (!g) return null;
                    return (
                      <Badge key={gid} variant="soft" color="gray">
                        {g.name}
                        {g.tags.map((t) => ` #${t}`).join("")}
                      </Badge>
                    );
                  })}
              </Flex>
            </Card>
          ))}
          </div>
        </BoardCanvas>

        <DragOverlay>
          {activeGuest ? <GuestChip guest={activeGuest} /> : null}
        </DragOverlay>
      </DndContext>

      <Text size="1" color="gray" mt="3" as="div">
        背景をドラッグすると縦横に移動、ピンチやCtrl+ホイール、右上のボタンで拡大縮小できます。名札はドラッグ（スマホは長押し）で席を移動します。席の「固定」を押すと、自動配置でもドラッグでも動かせなくなります。
      </Text>
    </Box>
  );
}
