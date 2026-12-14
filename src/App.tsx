import { useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  Container,
  Flex,
  Heading,
  Select,
  Tabs,
  Text,
} from "@radix-ui/themes";
import type { AppData, Guest, Plan, PrintMode, TableDef } from "./types";
import { ATTENDANCE_LABEL, PRINT_MODE_LABEL, ZONE_LABEL } from "./types";
import {
  STORAGE_KEY,
  autoAssign,
  currentWarnings,
  loadData,
  saveData,
  seedData,
  uid,
} from "./lib";
import GuestPanel from "./components/GuestPanel";
import Board from "./components/Board";
import RulesPanel from "./components/RulesPanel";

export default function App() {
  const [data, setData] = useState<AppData>(() => loadData() ?? seedData());
  const [autoWarnings, setAutoWarnings] = useState<string[]>([]);
  const [saveError, setSaveError] = useState(false);
  const [tabNotice, setTabNotice] = useState(false);
  const [printMode, setPrintMode] = useState<PrintMode>("prep");

  useEffect(() => {
    setSaveError(!saveData(data));
  }, [data]);

  // 別のタブで変更されたら読み直す（後勝ち上書きの防止）
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      const loaded = loadData();
      if (loaded) {
        setData(loaded);
        setAutoWarnings([]);
        setTabNotice(true);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const plan =
    data.plans.find((p) => p.id === data.activePlanId) ?? data.plans[0];

  const assignedIds = useMemo(
    () => new Set(Object.values(plan.assignments)),
    [plan],
  );

  const warnings = useMemo(() => {
    const w = currentWarnings(data.guests, data.tables, data.rules, plan);
    return [...autoWarnings, ...w.filter((x) => !autoWarnings.includes(x))];
  }, [data, plan, autoWarnings]);

  const updatePlan = (p: Plan) => {
    setData((d) => ({
      ...d,
      plans: d.plans.map((x) => (x.id === p.id ? p : x)),
    }));
  };

  /** ゲスト変更時、削除されたゲストの配置・理由・ルールを掃除する */
  const handleGuestsChange = (guests: Guest[]) => {
    setData((d) => {
      const alive = new Set(guests.map((g) => g.id));
      const plans = d.plans.map((p) => ({
        ...p,
        assignments: Object.fromEntries(
          Object.entries(p.assignments).filter(([, gid]) => alive.has(gid)),
        ),
        reasons: Object.fromEntries(
          Object.entries(p.reasons).filter(([gid]) => alive.has(gid)),
        ),
      }));
      const rules = d.rules.filter((r) => alive.has(r.a) && alive.has(r.b));
      return { ...d, guests, plans, rules };
    });
  };

  /** 卓変更時、消えた卓・範囲外の席への割当を全配置案から掃除する */
  const handleTablesChange = (tables: TableDef[]) => {
    setData((d) => {
      const seatsOf = new Map(tables.map((t) => [t.id, t.seats]));
      const validSeat = (sid: string) => {
        const [tid, idx] = sid.split(":");
        const seats = seatsOf.get(tid);
        return seats !== undefined && Number(idx) < seats;
      };
      const plans = d.plans.map((p) => {
        const assignments = Object.fromEntries(
          Object.entries(p.assignments).filter(([sid]) => validSeat(sid)),
        );
        const seated = new Set(Object.values(assignments));
        return {
          ...p,
          assignments,
          fixed: Object.fromEntries(
            Object.entries(p.fixed).filter(([sid]) => validSeat(sid)),
          ),
          reasons: Object.fromEntries(
            Object.entries(p.reasons).filter(([gid]) => seated.has(gid)),
          ),
        };
      });
      return { ...d, tables, plans };
    });
  };

  const handleAutoAssign = () => {
    const hasManual = Object.entries(plan.assignments).some(
      ([sid]) => !plan.fixed[sid],
    );
    if (
      hasManual &&
      !window.confirm(
        "固定していない席はすべて再配置されます。手直しした配置も上書きされますが、よろしいですか？",
      )
    ) {
      return;
    }
    const result = autoAssign(data.guests, data.tables, data.rules, plan);
    updatePlan({
      ...plan,
      assignments: result.assignments,
      reasons: result.reasons,
    });
    setAutoWarnings(result.warnings);
  };

  const addPlan = () => {
    const p: Plan = {
      id: uid(),
      name: `配置案 ${data.plans.length + 1}`,
      assignments: {},
      fixed: {},
      reasons: {},
    };
    setData((d) => ({ ...d, plans: [...d.plans, p], activePlanId: p.id }));
  };
  const duplicatePlan = () => {
    const p: Plan = {
      ...plan,
      id: uid(),
      name: `${plan.name} のコピー`,
      assignments: { ...plan.assignments },
      fixed: { ...plan.fixed },
      reasons: { ...plan.reasons },
    };
    setData((d) => ({ ...d, plans: [...d.plans, p], activePlanId: p.id }));
  };
  const deletePlan = () => {
    if (data.plans.length <= 1) return;
    const rest = data.plans.filter((p) => p.id !== plan.id);
    setData((d) => ({ ...d, plans: rest, activePlanId: rest[0].id }));
  };

  const guestById = new Map(data.guests.map((g) => [g.id, g]));

  return (
    <Box className="app-shell">
      <Container size="4" p="4">
        <header className="app-header no-print">
          <Heading className="app-title">席次シミュレーター</Heading>
          <Text size="2" color="gray" as="div" mt="1">
            タグと人間関係で自動配置。あとはドラッグで手直し。
          </Text>
        </header>

        {saveError && (
          <Box className="no-print warning-card" p="3" mb="3">
            <Text size="2" color="red">
              ブラウザに保存できていません（容量超過やプライベートモードの可能性があります）。このまま閉じると変更が消えます。
            </Text>
          </Box>
        )}
        {tabNotice && (
          <Flex
            className="no-print warning-card"
            p="3"
            mb="3"
            justify="between"
            align="center"
            gap="2"
          >
            <Text size="2">
              別のタブで変更されたため、最新の内容を読み直しました。
            </Text>
            <Button size="1" variant="soft" onClick={() => setTabNotice(false)}>
              閉じる
            </Button>
          </Flex>
        )}

        <Flex
          gap="2"
          align="center"
          wrap="wrap"
          mb="4"
          className="no-print plans-bar"
        >
          <Text size="2" weight="bold">
            配置案:
          </Text>
          <Select.Root
            value={plan.id}
            onValueChange={(v) =>
              setData((d) => ({ ...d, activePlanId: v }))
            }
          >
            <Select.Trigger />
            <Select.Content>
              {data.plans.map((p) => (
                <Select.Item key={p.id} value={p.id}>
                  {p.name}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
          <Button size="2" variant="soft" color="gray" onClick={addPlan}>
            ＋ 新しい案
          </Button>
          <Button size="2" variant="soft" color="gray" onClick={duplicatePlan}>
            この案を複製
          </Button>
          <Button
            size="2"
            variant="soft"
            color="red"
            onClick={deletePlan}
            disabled={data.plans.length <= 1}
          >
            この案を削除
          </Button>
          <Button
            size="2"
            variant="ghost"
            color="red"
            onClick={() => {
              if (
                window.confirm(
                  "ゲスト・卓・ルール・配置案をすべて消して、サンプルデータの初期状態に戻します。よろしいですか？",
                )
              ) {
                setData(seedData());
                setAutoWarnings([]);
              }
            }}
          >
            初期状態に戻す
          </Button>
          <Text size="2" color="gray">
            配置済み {assignedIds.size} / 出席予定{" "}
            {data.guests.filter((g) => g.attendance !== "no").length} 人
          </Text>
        </Flex>

        <Box className="no-print">
          <Tabs.Root defaultValue="board">
            <Tabs.List mb="4">
              <Tabs.Trigger value="board">配置ボード</Tabs.Trigger>
              <Tabs.Trigger value="guests">ゲスト管理</Tabs.Trigger>
              <Tabs.Trigger value="rules">ルール</Tabs.Trigger>
            </Tabs.List>
            <Tabs.Content value="board">
              <Board
                guests={data.guests}
                tables={data.tables}
                plan={plan}
                warnings={warnings}
                printMode={printMode}
                onPrintModeChange={setPrintMode}
                onPlanChange={(p) => {
                  setAutoWarnings([]);
                  updatePlan(p);
                }}
                onTablesChange={handleTablesChange}
                onAutoAssign={handleAutoAssign}
              />
            </Tabs.Content>
            <Tabs.Content value="guests">
              <GuestPanel
                guests={data.guests}
                assignedIds={assignedIds}
                onChange={handleGuestsChange}
              />
            </Tabs.Content>
            <Tabs.Content value="rules">
              <RulesPanel
                guests={data.guests}
                rules={data.rules}
                onChange={(rules) => setData((d) => ({ ...d, rules }))}
              />
            </Tabs.Content>
          </Tabs.Root>
        </Box>

        {/* 印刷用レイアウト（準備用／スタッフ用／ゲスト用） */}
        <Box className="print-only">
          <Heading size="6" mb="2">
            席次表
            {printMode !== "guest"
              ? `（${plan.name}・${PRINT_MODE_LABEL[printMode]}）`
              : ""}
          </Heading>
          {data.tables.map((table) => {
            const seated = Array.from({ length: table.seats }, (_, i) => {
              const gid = plan.assignments[`${table.id}:${i}`];
              return gid ? guestById.get(gid) : undefined;
            });
            return (
              <Box key={table.id} mb="4" className="print-table">
                <Text weight="bold" as="div">
                  {table.name}
                  {printMode !== "guest"
                    ? `（${table.shape === "round" ? "円卓" : "長卓"}・${ZONE_LABEL[table.zone]}）`
                    : ""}
                </Text>
                <ol>
                  {seated.map((g, i) => {
                    if (!g) {
                      return printMode === "guest" ? null : (
                        <li key={i}>（空席）</li>
                      );
                    }
                    if (printMode === "guest") {
                      return <li key={i}>{g.name}</li>;
                    }
                    if (printMode === "staff") {
                      return (
                        <li key={i}>
                          {g.name}
                          {g.allergy ? (
                            <strong>（アレルギー: {g.allergy}）</strong>
                          ) : (
                            ""
                          )}
                          {g.speech ? "（スピーチ）" : ""}
                          {g.attendance !== "yes"
                            ? `（${ATTENDANCE_LABEL[g.attendance]}）`
                            : ""}
                        </li>
                      );
                    }
                    return (
                      <li key={i}>
                        {g.name}
                        {g.tags.length > 0
                          ? `（${g.tags.map((t) => `#${t}`).join(" ")}）`
                          : ""}
                        {g.allergy ? `（アレルギー: ${g.allergy}）` : ""}
                        {g.speech ? "（スピーチ）" : ""}
                        {g.memo ? `（${g.memo}）` : ""}
                      </li>
                    );
                  })}
                </ol>
              </Box>
            );
          })}
          {printMode !== "guest" &&
            (() => {
              const seatedIds = new Set(Object.values(plan.assignments));
              const unseated = data.guests.filter(
                (g) => !seatedIds.has(g.id) && g.attendance !== "no",
              );
              return unseated.length > 0 ? (
                <Box mb="4" className="print-table">
                  <Text weight="bold" as="div">
                    未配置のゲスト（{unseated.length}人）
                  </Text>
                  <ol>
                    {unseated.map((g) => (
                      <li key={g.id}>
                        {g.name}
                        {g.allergy ? `（アレルギー: ${g.allergy}）` : ""}
                      </li>
                    ))}
                  </ol>
                </Box>
              ) : null;
            })()}
        </Box>
      </Container>
    </Box>
  );
}
