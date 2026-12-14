import { useState } from "react";
import {
  Badge,
  Box,
  Button,
  Card,
  Flex,
  Select,
  Text,
} from "@radix-ui/themes";
import type { Guest, PairRule } from "../types";
import { uid } from "../lib";

interface Props {
  guests: Guest[];
  rules: PairRule[];
  onChange: (rules: PairRule[]) => void;
}

export default function RulesPanel({ guests, rules, onChange }: Props) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [kind, setKind] = useState<PairRule["kind"]>("recommend");
  const [error, setError] = useState("");
  const guestById = new Map(guests.map((g) => [g.id, g]));

  const add = () => {
    if (!a || !b || a === b) return;
    const samePair = rules.find(
      (r) => (r.a === a && r.b === b) || (r.a === b && r.b === a),
    );
    if (samePair) {
      setError(
        samePair.kind === kind
          ? "このペアのルールはすでに登録されています。"
          : `このペアにはすでに${samePair.kind === "recommend" ? "推奨" : "NG"}ルールがあります。先にそちらを削除してください。`,
      );
      return;
    }
    setError("");
    onChange([...rules, { id: uid(), a, b, kind }]);
  };

  return (
    <Box>
      <Text size="4" weight="bold" as="div" mb="2">
        人間関係ルール
      </Text>
      <Text size="2" color="gray" as="div" mb="3">
        推奨ペアは自動配置で同じ卓に寄せ、NGペアは離します。タグ「親族」のゲストは自動配置で後方の卓を優先します。
      </Text>

      <Card mb="3">
        <Flex gap="2" wrap="wrap" align="end">
          <label>
            <Text size="2" weight="bold">ゲスト1</Text>
            <br />
            <Select.Root value={a} onValueChange={setA}>
              <Select.Trigger placeholder="選択" />
              <Select.Content>
                {guests.map((g) => (
                  <Select.Item key={g.id} value={g.id}>
                    {g.name}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </label>
          <label>
            <Text size="2" weight="bold">ゲスト2</Text>
            <br />
            <Select.Root value={b} onValueChange={setB}>
              <Select.Trigger placeholder="選択" />
              <Select.Content>
                {guests.map((g) => (
                  <Select.Item key={g.id} value={g.id}>
                    {g.name}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </label>
          <label>
            <Text size="2" weight="bold">種類</Text>
            <br />
            <Select.Root
              value={kind}
              onValueChange={(v) => setKind(v as PairRule["kind"])}
            >
              <Select.Trigger />
              <Select.Content>
                <Select.Item value="recommend">推奨（近づける）</Select.Item>
                <Select.Item value="ng">NG（離す）</Select.Item>
              </Select.Content>
            </Select.Root>
          </label>
          <Button onClick={add} disabled={!a || !b || a === b}>
            ルール追加
          </Button>
        </Flex>
        {error && (
          <Text size="2" color="red" as="div" mt="2">
            ⚠ {error}
          </Text>
        )}
      </Card>

      <Flex direction="column" gap="2">
        {rules.map((r) => (
          <Card key={r.id} size="1">
            <Flex justify="between" align="center">
              <Flex gap="2" align="center" wrap="wrap">
                <Badge color={r.kind === "recommend" ? "green" : "red"}>
                  {r.kind === "recommend" ? "推奨" : "NG"}
                </Badge>
                <Text>
                  {guestById.get(r.a)?.name ?? "?"} さん と{" "}
                  {guestById.get(r.b)?.name ?? "?"} さん
                </Text>
              </Flex>
              <Button
                size="1"
                variant="soft"
                color="red"
                onClick={() => onChange(rules.filter((x) => x.id !== r.id))}
              >
                削除
              </Button>
            </Flex>
          </Card>
        ))}
        {rules.length === 0 && (
          <Text color="gray">ルールはまだありません。</Text>
        )}
      </Flex>
    </Box>
  );
}
