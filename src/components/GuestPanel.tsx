import { useRef, useState } from "react";
import {
  Badge,
  Box,
  Button,
  Checkbox,
  Dialog,
  Flex,
  Select,
  Text,
  TextArea,
  TextField,
} from "@radix-ui/themes";
import type { Guest } from "../types";
import { ATTENDANCE_LABEL, MAX_GUESTS, SIDE_LABEL } from "../types";
import { csvToGuests, guestsToCsv, readCsvText, uid } from "../lib";

interface Props {
  guests: Guest[];
  onChange: (guests: Guest[]) => void;
  assignedIds: Set<string>;
}

const emptyGuest = (): Guest => ({
  id: uid(),
  name: "",
  kana: "",
  side: "bride",
  tags: [],
  attendance: "yes",
  allergy: "",
  speech: false,
  memo: "",
});

export default function GuestPanel({ guests, onChange, assignedIds }: Props) {
  const [editing, setEditing] = useState<Guest | null>(null);
  const [tagText, setTagText] = useState("");
  const [filter, setFilter] = useState("");
  const [importMsg, setImportMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const visible = guests.filter(
    (g) =>
      filter === "" ||
      g.name.includes(filter) ||
      g.kana.includes(filter) ||
      g.tags.some((t) => t.includes(filter)),
  );

  const openEdit = (g: Guest) => {
    setEditing({ ...g, tags: [...g.tags] });
    setTagText(g.tags.join(" "));
  };
  const openNew = () => {
    if (guests.length >= MAX_GUESTS) {
      window.alert(`ゲストは最大${MAX_GUESTS}人までです。`);
      return;
    }
    setEditing(emptyGuest());
    setTagText("");
  };
  const save = () => {
    if (!editing || editing.name.trim() === "") return;
    const g = {
      ...editing,
      name: editing.name.trim(),
      tags: tagText
        .split(/[\s、,]+/)
        .map((t) => t.replace(/^#/, "").trim())
        .filter(Boolean),
    };
    const exists = guests.some((x) => x.id === g.id);
    onChange(
      exists ? guests.map((x) => (x.id === g.id ? g : x)) : [...guests, g],
    );
    setEditing(null);
  };
  const remove = (id: string) => {
    onChange(guests.filter((g) => g.id !== id));
  };

  const exportCsv = () => {
    const blob = new Blob(["\uFEFF" + guestsToCsv(guests)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "guests.csv";
    a.click();
    URL.revokeObjectURL(url);
  };
  const importCsv = (file: File) => {
    readCsvText(file).then((text) => {
      const imported = csvToGuests(text);
      // 名前＋よみがなが既存（または取込内）と重なる人はスキップする
      const key = (g: Guest) => `${g.name}\n${g.kana}`;
      const seen = new Set(guests.map(key));
      const fresh: Guest[] = [];
      let skipped = 0;
      for (const g of imported) {
        if (seen.has(key(g))) {
          skipped++;
        } else {
          seen.add(key(g));
          fresh.push(g);
        }
      }
      const room = Math.max(0, MAX_GUESTS - guests.length);
      const accepted = fresh.slice(0, room);
      const over = fresh.length - accepted.length;
      if (accepted.length > 0) onChange([...guests, ...accepted]);
      setImportMsg(
        imported.length === 0
          ? "取り込める行がありませんでした。"
          : `${accepted.length}人を取り込みました${skipped > 0 ? `（重複 ${skipped}人をスキップ）` : ""}${over > 0 ? `（上限${MAX_GUESTS}人のため ${over}人を取り込めませんでした）` : ""}。`,
      );
    });
  };

  return (
    <Box>
      <Flex justify="between" align="center" mb="3" wrap="wrap" gap="2">
        <span className="section-title">ゲスト一覧（{guests.length}人）</span>
        <Flex gap="2" wrap="wrap">
          <Button size="2" onClick={openNew}>
            ＋ ゲスト追加
          </Button>
          <Button size="2" variant="soft" onClick={exportCsv}>
            CSV出力
          </Button>
          <Button
            size="2"
            variant="soft"
            onClick={() => fileRef.current?.click()}
          >
            CSV取込
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) importCsv(f);
              e.target.value = "";
            }}
          />
        </Flex>
      </Flex>

      {importMsg && (
        <Text size="2" color="gray" as="div" mb="2">
          {importMsg}
        </Text>
      )}

      <TextField.Root
        placeholder="名前・タグで検索"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        mb="3"
      />

      <Flex direction="column">
        {visible.map((g) => (
          <Box key={g.id} className="list-row">
            <Flex justify="between" align="center" gap="2" wrap="wrap">
              <Box>
                <Flex align="center" gap="2" wrap="wrap">
                  <Text weight="bold">{g.name}</Text>
                  <Badge color={g.side === "groom" ? "blue" : g.side === "bride" ? "ruby" : "gray"}>
                    {SIDE_LABEL[g.side]}
                  </Badge>
                  <Badge color={g.attendance === "no" ? "gray" : g.attendance === "maybe" ? "amber" : "green"}>
                    {ATTENDANCE_LABEL[g.attendance]}
                  </Badge>
                  {assignedIds.has(g.id) && <Badge color="teal">配置済み</Badge>}
                  {g.speech && <Badge color="violet">スピーチ</Badge>}
                </Flex>
                <Flex gap="1" mt="1" wrap="wrap">
                  {g.tags.map((t) => (
                    <Badge key={t} variant="soft" color="gray">
                      #{t}
                    </Badge>
                  ))}
                  {g.allergy && (
                    <Text size="1" color="red">
                      アレルギー: {g.allergy}
                    </Text>
                  )}
                </Flex>
              </Box>
              <Flex gap="2">
                <Button size="1" variant="soft" onClick={() => openEdit(g)}>
                  編集
                </Button>
                <Button
                  size="1"
                  variant="soft"
                  color="red"
                  onClick={() => remove(g.id)}
                >
                  削除
                </Button>
              </Flex>
            </Flex>
          </Box>
        ))}
        {visible.length === 0 && (
          <Text color="gray">ゲストがいません。「ゲスト追加」から登録してください。</Text>
        )}
      </Flex>

      <Dialog.Root
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        <Dialog.Content maxWidth="480px">
          <Dialog.Title>ゲスト編集</Dialog.Title>
          {editing && (
            <Flex direction="column" gap="3" mt="3">
              <label>
                <Text size="2" weight="bold">名前 *</Text>
                <TextField.Root
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="山田 太郎"
                />
              </label>
              <label>
                <Text size="2" weight="bold">よみがな</Text>
                <TextField.Root
                  value={editing.kana}
                  onChange={(e) => setEditing({ ...editing, kana: e.target.value })}
                  placeholder="やまだ たろう"
                />
              </label>
              <Flex gap="3" wrap="wrap">
                <label>
                  <Text size="2" weight="bold">側</Text>
                  <br />
                  <Select.Root
                    value={editing.side}
                    onValueChange={(v) =>
                      setEditing({ ...editing, side: v as Guest["side"] })
                    }
                  >
                    <Select.Trigger />
                    <Select.Content>
                      <Select.Item value="groom">新郎側</Select.Item>
                      <Select.Item value="bride">新婦側</Select.Item>
                      <Select.Item value="common">共通</Select.Item>
                    </Select.Content>
                  </Select.Root>
                </label>
                <label>
                  <Text size="2" weight="bold">出欠</Text>
                  <br />
                  <Select.Root
                    value={editing.attendance}
                    onValueChange={(v) =>
                      setEditing({ ...editing, attendance: v as Guest["attendance"] })
                    }
                  >
                    <Select.Trigger />
                    <Select.Content>
                      <Select.Item value="yes">出席</Select.Item>
                      <Select.Item value="maybe">仮出席</Select.Item>
                      <Select.Item value="no">欠席</Select.Item>
                    </Select.Content>
                  </Select.Root>
                </label>
              </Flex>
              <label>
                <Text size="2" weight="bold">タグ（空白区切り）</Text>
                <TextField.Root
                  value={tagText}
                  onChange={(e) => setTagText(e.target.value)}
                  placeholder="会社 英語 親族"
                />
              </label>
              <label>
                <Text size="2" weight="bold">アレルギー・食事制限</Text>
                <TextField.Root
                  value={editing.allergy}
                  onChange={(e) => setEditing({ ...editing, allergy: e.target.value })}
                  placeholder="えび、ナッツ など"
                />
              </label>
              <label>
                <Text size="2" weight="bold">メモ</Text>
                <TextArea
                  value={editing.memo}
                  onChange={(e) => setEditing({ ...editing, memo: e.target.value })}
                />
              </label>
              <Text as="label" size="2">
                <Flex gap="2" align="center">
                  <Checkbox
                    checked={editing.speech}
                    onCheckedChange={(c) =>
                      setEditing({ ...editing, speech: c === true })
                    }
                  />
                  スピーチ・挨拶を依頼する
                </Flex>
              </Text>
              <Flex gap="2" justify="end" mt="2">
                <Button variant="soft" color="gray" onClick={() => setEditing(null)}>
                  キャンセル
                </Button>
                <Button onClick={save} disabled={editing.name.trim() === ""}>
                  保存
                </Button>
              </Flex>
            </Flex>
          )}
        </Dialog.Content>
      </Dialog.Root>
    </Box>
  );
}
