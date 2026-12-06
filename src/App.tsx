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
import type { AppData, Plan } from "./types";
import { ZONE_LABEL } from "./types";
import {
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

  useEffect(() => {
    saveData(data);
  }, [data]);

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

  const handleAutoAssign = () => {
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
          <Heading size="7" className="app-title">
            Wedding Seating
          </Heading>
          <Text size="2" color="gray">
            結婚式席次表シミュレーター ― タグと人間関係で自動配置、ドラッグで手直し
          </Text>
        </header>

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
          <Button size="2" variant="soft" onClick={addPlan}>
            ＋ 新しい案
          </Button>
          <Button size="2" variant="soft" onClick={duplicatePlan}>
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
                onPlanChange={(p) => {
                  setAutoWarnings([]);
                  updatePlan(p);
                }}
                onTablesChange={(tables) => setData((d) => ({ ...d, tables }))}
                onAutoAssign={handleAutoAssign}
              />
            </Tabs.Content>
            <Tabs.Content value="guests">
              <GuestPanel
                guests={data.guests}
                assignedIds={assignedIds}
                onChange={(guests) => setData((d) => ({ ...d, guests }))}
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

        {/* 印刷用レイアウト */}
        <Box className="print-only">
          <Heading size="6" mb="2">
            席次表（{plan.name}）
          </Heading>
          {data.tables.map((table) => (
            <Box key={table.id} mb="4" className="print-table">
              <Text weight="bold" as="div">
                {table.name}（{table.shape === "round" ? "円卓" : "長卓"}・
                {ZONE_LABEL[table.zone]}）
              </Text>
              <ol>
                {Array.from({ length: table.seats }, (_, i) => {
                  const gid = plan.assignments[`${table.id}:${i}`];
                  const g = gid ? guestById.get(gid) : undefined;
                  return (
                    <li key={i}>
                      {g
                        ? `${g.name}${g.allergy ? `（アレルギー: ${g.allergy}）` : ""}${g.speech ? "（スピーチ）" : ""}`
                        : "（空席）"}
                    </li>
                  );
                })}
              </ol>
            </Box>
          ))}
        </Box>
      </Container>
    </Box>
  );
}
