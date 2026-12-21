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
import type { CareFlag, Guest } from "../types";
import { ATTENDANCE_LABEL, CARE_LABEL, SIDE_LABEL } from "../types";
import { csvToGuests, guestsToCsv, readCsvText, uid } from "../lib";

interface Props {
  guests: Guest[];
  onChange: (guests: Guest[]) => void;
  assignedIds: Set<string>;
  maxGuests: number;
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

export default function GuestPanel({ guests, onChange, assignedIds, maxGuests }: Props) {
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
    if (guests.length >= maxGuests) {
      window.alert(`ゲストは最大${maxGuests}人までです。`);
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
    let next = exists
      ? guests.map((x) => (x.id === g.id ? g : x))
      : [...guests, g];
    // 夫婦ペアは双方向にそろえる（旧ペアの相手からは外す）
    next = next.map((x) => {
      if (x.id === g.id) return x;
      if (g.partnerId && x.id === g.partnerId) return { ...x, partnerId: g.id };
      if (x.partnerId === g.id) return { ...x, partnerId: undefined };
      return x;
    });
    onChange(next);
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
      const room = Math.max(0, maxGuests - guests.length);
      const accepted = fresh.slice(0, room);
      const over = fresh.length - accepted.length;
      if (accepted.length > 0) onChange([...guests, ...accepted]);
      setImportMsg(
        imported.length === 0
          ? "取り込める行がありませんでした。"
          : `${accepted.length}人を取り込みました${skipped > 0 ? `（重複 ${skipped}人をスキップ）` : ""}${over > 0 ? `（上限${maxGuests}人のため ${over}人を取り込めませんでした）` : ""}。`,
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

      <details className="fold" style={{ marginTop: 0, marginBottom: 12 }}>
        <summary>CSVで入出力</summary>
        <Flex className="fold-body" gap="2" wrap="wrap">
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
        </Flex>
      </details>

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
                  {g.title && <Badge variant="soft" color="gray">{g.title}</Badge>}
                  {(g.careFlags ?? []).map((f) => (
                    <Badge key={f} variant="soft" color="amber">{CARE_LABEL[f]}</Badge>
                  ))}
                  {g.noCount && <Badge variant="soft" color="gray">定員外</Badge>}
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
                <Text size="2" weight="bold">肩書き（例: 新郎父、新婦叔母）</Text>
                <TextField.Root
                  value={editing.title ?? ""}
                  onChange={(e) =>
                    setEditing({ ...editing, title: e.target.value || undefined })
                  }
                  placeholder="新郎父"
                />
              </label>
              <Flex gap="3" wrap="wrap">
                <label>
                  <Text size="2" weight="bold">性別（任意）</Text>
                  <br />
                  <Select.Root
                    value={editing.gender || "none"}
                    onValueChange={(v) =>
                      setEditing({
                        ...editing,
                        gender: v === "none" ? undefined : (v as Guest["gender"]),
                      })
                    }
                  >
                    <Select.Trigger />
                    <Select.Content>
                      <Select.Item value="none">未設定</Select.Item>
                      <Select.Item value="male">男性</Select.Item>
                      <Select.Item value="female">女性</Select.Item>
                    </Select.Content>
                  </Select.Root>
                </label>
                <label>
                  <Text size="2" weight="bold">敬称「様」</Text>
                  <br />
                  <Select.Root
                    value={editing.honorific ?? "auto"}
                    onValueChange={(v) =>
                      setEditing({
                        ...editing,
                        honorific:
                          v === "auto" ? undefined : (v as Guest["honorific"]),
                      })
                    }
                  >
                    <Select.Trigger />
                    <Select.Content>
                      <Select.Item value="auto">自動（両親・兄弟姉妹は付けない）</Select.Item>
                      <Select.Item value="on">付ける</Select.Item>
                      <Select.Item value="off">付けない</Select.Item>
                    </Select.Content>
                  </Select.Root>
                </label>
                <label>
                  <Text size="2" weight="bold">夫婦ペアの相手</Text>
                  <br />
                  <Select.Root
                    value={editing.partnerId ?? "none"}
                    onValueChange={(v) =>
                      setEditing({
                        ...editing,
                        partnerId: v === "none" ? undefined : v,
                      })
                    }
                  >
                    <Select.Trigger />
                    <Select.Content>
                      <Select.Item value="none">なし</Select.Item>
                      {guests
                        .filter((x) => x.id !== editing.id)
                        .map((x) => (
                          <Select.Item key={x.id} value={x.id}>
                            {x.name}
                          </Select.Item>
                        ))}
                    </Select.Content>
                  </Select.Root>
                </label>
              </Flex>
              <Box>
                <Text size="2" weight="bold" as="div" mb="1">配慮フラグ</Text>
                <Flex gap="3" wrap="wrap">
                  {(Object.keys(CARE_LABEL) as CareFlag[]).map((f) => (
                    <Text as="label" size="2" key={f}>
                      <Flex gap="1" align="center">
                        <Checkbox
                          checked={(editing.careFlags ?? []).includes(f)}
                          onCheckedChange={(c) =>
                            setEditing({
                              ...editing,
                              careFlags:
                                c === true
                                  ? [...(editing.careFlags ?? []), f]
                                  : (editing.careFlags ?? []).filter((x) => x !== f),
                            })
                          }
                        />
                        {CARE_LABEL[f]}
                      </Flex>
                    </Text>
                  ))}
                </Flex>
              </Box>
              <Text as="label" size="2">
                <Flex gap="2" align="center">
                  <Checkbox
                    checked={editing.noCount === true}
                    onCheckedChange={(c) =>
                      setEditing({ ...editing, noCount: c === true || undefined })
                    }
                  />
                  定員に数えない（ベビーチェアなど）
                </Flex>
              </Text>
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
