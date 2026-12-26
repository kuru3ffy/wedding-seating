import { useState } from "react";
import { Button, Flex, Select, Text, TextArea } from "@radix-ui/themes";
import type { CommentEntry, TableDef } from "../types";

interface Props {
  comments: CommentEntry[];
  tables: TableDef[];
  /** ログイン中メール（自分のコメント判定用）。未ログインは null */
  meEmail: string | null;
  /** viewer は投稿・削除できない */
  readOnly: boolean;
  onAdd: (tableId: string | undefined, text: string) => void;
  onDelete: (id: string) => void;
}

const ALL = "__all__";
const GENERAL = "__general__";

function stamp(at: string): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return at;
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** 卓ごと／全体へのコメント。招待相手との相談用で、同期で共有される */
export default function CommentsPanel({
  comments,
  tables,
  meEmail,
  readOnly,
  onAdd,
  onDelete,
}: Props) {
  const [filter, setFilter] = useState<string>(ALL);
  const [target, setTarget] = useState<string>(GENERAL);
  const [text, setText] = useState("");

  const tableName = (id?: string) => {
    if (!id) return "全体";
    return tables.find((t) => t.id === id)?.name ?? "削除された卓";
  };
  const visible = comments.filter((c) => {
    if (filter === ALL) return true;
    if (filter === GENERAL) return !c.tableId;
    return c.tableId === filter;
  });
  const isMine = (c: CommentEntry) =>
    meEmail ? c.authorEmail === meEmail : !c.authorEmail;

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    onAdd(target === GENERAL ? undefined : target, body);
    setText("");
  };

  return (
    <div className="fold-body">
      <Flex gap="2" align="center" wrap="wrap" mb="2">
        <Text size="2" color="gray">
          表示:
        </Text>
        <Select.Root value={filter} onValueChange={setFilter}>
          <Select.Trigger />
          <Select.Content>
            <Select.Item value={ALL}>すべて</Select.Item>
            <Select.Item value={GENERAL}>全体のみ</Select.Item>
            {tables.map((t) => (
              <Select.Item key={t.id} value={t.id}>
                {t.name}のみ
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
      </Flex>

      <div className="history-list" style={{ marginBottom: 12 }}>
        {visible.length === 0 ? (
          <Text size="2" color="gray">
            まだコメントはありません。招待した相手とここで相談できます。
          </Text>
        ) : (
          visible.map((c) => (
            <div key={c.id} className="history-row">
              <Flex gap="2" align="center" wrap="wrap">
                <Text size="2" color="gray" className="history-stamp">
                  {stamp(c.at)}
                </Text>
                <Text size="2" weight="bold">
                  {c.author}
                </Text>
                <Text size="2" color="gray">
                  [{tableName(c.tableId)}]
                </Text>
                {!readOnly && isMine(c) && (
                  <Button
                    size="1"
                    variant="ghost"
                    color="red"
                    onClick={() => {
                      if (window.confirm("このコメントを削除しますか？")) {
                        onDelete(c.id);
                      }
                    }}
                  >
                    削除
                  </Button>
                )}
              </Flex>
              <Text
                size="2"
                as="div"
                style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
              >
                {c.text}
              </Text>
            </div>
          ))
        )}
      </div>

      {readOnly ? (
        <Text size="2" color="gray">
          閲覧のみの権限のため、コメントは投稿できません。
        </Text>
      ) : (
        <Flex direction="column" gap="2">
          <Flex gap="2" align="center" wrap="wrap">
            <Text size="2" color="gray">
              宛先:
            </Text>
            <Select.Root value={target} onValueChange={setTarget}>
              <Select.Trigger />
              <Select.Content>
                <Select.Item value={GENERAL}>全体</Select.Item>
                {tables.map((t) => (
                  <Select.Item key={t.id} value={t.id}>
                    {t.name}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </Flex>
          <TextArea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="コメントを書く（例: この卓、親族をもう1人入れたい）"
            rows={3}
            maxLength={1000}
          />
          <Flex justify="end">
            <Button size="2" onClick={submit} disabled={text.trim() === ""}>
              コメントする
            </Button>
          </Flex>
        </Flex>
      )}
    </div>
  );
}
