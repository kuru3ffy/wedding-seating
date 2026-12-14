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
import { useState } from "react";
import type { ReactNode } from "react";
import {
  Badge,
  Box,
  Button,
  Card,
  Flex,
  Select,
  Text,
} from "@radix-ui/themes";
import type { Guest, Plan, PrintFormat, PrintMode, TableDef } from "../types";
import { MAX_TABLES, PRINT_FORMAT_LABEL, PRINT_MODE_LABEL, ZONE_LABEL, seatId } from "../types";
import { seatsToCsv, uid } from "../lib";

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
        touchAction: "pan-y",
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
  return (
    <div className="round-table-wrap" style={{ width: size, height: size }}>
      <div className="round-table-center">
        <span className="table-name">{table.name}</span>
        <Text size="1" color="gray">
          {table.seats}名・{ZONE_LABEL[table.zone]}
        </Text>
      </div>
      {Array.from({ length: table.seats }, (_, i) => {
        const angle = (2 * Math.PI * i) / table.seats - Math.PI / 2;
        const x = size / 2 + radius * Math.cos(angle);
        const y = size / 2 + radius * Math.sin(angle);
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
}: Props) {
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
    if (tables.length >= MAX_TABLES) {
      window.alert(`卓は最大${MAX_TABLES}卓までです。`);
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
    onTablesChange(tables.map((x) => (x.id === t.id ? t : x)));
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
            onClick={() => window.print()}
          >
            印刷 / PDF
          </Button>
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
        </Flex>
      </Flex>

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
          const gid = String(e.active.id).replace("guest:", "");
          setActiveGuest(guestById.get(gid) ?? null);
        }}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveGuest(null)}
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

        <Flex gap="4" wrap="wrap">
          {tables.map((table) => (
            <Card key={table.id} className="table-card">
              <Flex justify="between" align="center" mb="2" gap="2">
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
                      <Select.Item value="round">円卓</Select.Item>
                      <Select.Item value="long">長卓</Select.Item>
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
                  <Select.Root
                    size="1"
                    value={String(table.seats)}
                    onValueChange={(v) =>
                      updateTable({ ...table, seats: Number(v) })
                    }
                  >
                    <Select.Trigger />
                    <Select.Content>
                      {[4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
                        <Select.Item key={n} value={String(n)}>
                          {n}席
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select.Root>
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

              {table.shape === "round" ? (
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
                      { length: Math.ceil(table.seats / 2) },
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
                  <Flex gap="1" wrap="wrap" justify="center" mt="1">
                    {Array.from(
                      { length: Math.floor(table.seats / 2) },
                      (_, i) => Math.ceil(table.seats / 2) + i,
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
                </Box>
              )}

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
        </Flex>

        <DragOverlay>
          {activeGuest ? <GuestChip guest={activeGuest} /> : null}
        </DragOverlay>
      </DndContext>

      <Text size="1" color="gray" mt="3" as="div">
        席の「固定」を押すと、自動配置でもドラッグでも動かせなくなります。席にカーソルを合わせると自動配置の理由が見られます。
      </Text>
    </Box>
  );
}
