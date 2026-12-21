import { Box, Button, Checkbox, Flex, Select, Text, TextArea, TextField } from "@radix-ui/themes";
import type { Settings, TakasagoKind } from "../types";
import { TAKASAGO_LABEL } from "../types";

interface Props {
  settings: Settings;
  onChange: (settings: Settings) => void;
  /** 高砂なし形式で新郎新婦ゲストを追加する */
  onAddCouple: () => void;
  hasCouple: boolean;
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <Flex
      justify="between"
      align="center"
      gap="3"
      wrap="wrap"
      className="list-row"
    >
      <Text size="2">{label}</Text>
      {children}
    </Flex>
  );
}

export default function SettingsPanel({
  settings,
  onChange,
  onAddCouple,
  hasCouple,
}: Props) {
  const set = (patch: Partial<Settings>) =>
    onChange({ ...settings, ...patch });
  const num = (v: string, fallback: number) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };

  return (
    <Box>
      <span className="section-title">式場設定</span>
      <Text size="2" color="gray" as="div" mt="1" mb="3">
        会場のキャパシティ・高砂の形式・席次ルールをプロジェクトごとに設定できます。
      </Text>

      <Text size="3" weight="bold" as="div" mt="4" mb="1">
        会場キャパシティ
      </Text>
      <Row label="ゲスト上限（人）">
        <TextField.Root
          type="number"
          min={1}
          max={2000}
          value={String(settings.maxGuests)}
          onChange={(e) =>
            set({ maxGuests: num(e.target.value, settings.maxGuests) })
          }
          style={{ width: 110 }}
        />
      </Row>
      <Row label="卓数上限（卓）">
        <TextField.Root
          type="number"
          min={1}
          max={200}
          value={String(settings.maxTables)}
          onChange={(e) =>
            set({ maxTables: num(e.target.value, settings.maxTables) })
          }
          style={{ width: 110 }}
        />
      </Row>

      <Text size="3" weight="bold" as="div" mt="4" mb="1">
        高砂
      </Text>
      <Row label="高砂の形式">
        <Select.Root
          value={settings.takasago}
          onValueChange={(v) => set({ takasago: v as TakasagoKind })}
        >
          <Select.Trigger />
          <Select.Content>
            {(Object.keys(TAKASAGO_LABEL) as TakasagoKind[]).map((k) => (
              <Select.Item key={k} value={k}>
                {TAKASAGO_LABEL[k]}
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
      </Row>
      {settings.takasago === "none" && (
        <Row label="新郎・新婦をゲストとして卓に配置する">
          <Button size="2" variant="soft" onClick={onAddCouple} disabled={hasCouple}>
            {hasCouple ? "新郎新婦は追加済み" : "新郎・新婦を追加"}
          </Button>
        </Row>
      )}
      <Box className="list-row">
        <Text size="2" weight="bold" as="div" mb="1">
          高砂の同席者（媒酌人など、1行に1名）
        </Text>
        <TextArea
          value={settings.takasagoMembers.join("\n")}
          onChange={(e) =>
            set({
              takasagoMembers: e.target.value
                .split("\n")
                .map((x) => x.trim())
                .filter(Boolean),
            })
          }
          placeholder={"媒酌人 太郎\n媒酌人 花子"}
          rows={3}
        />
      </Box>
      <Row label="新郎新婦の左右を入れ替える（通常は向かって左が新郎）">
        <Checkbox
          checked={settings.coupleSwap}
          onCheckedChange={(c) => set({ coupleSwap: c === true })}
        />
      </Row>
      <Row label="新郎側／新婦側の左右を入れ替える（通常は向かって左が新郎側）">
        <Checkbox
          checked={settings.sideSwap}
          onCheckedChange={(c) => set({ sideSwap: c === true })}
        />
      </Row>

      <Text size="3" weight="bold" as="div" mt="4" mb="1">
        自動配置のルール
      </Text>
      <Row label="親族を後方に配置する">
        <Flex gap="2" align="center">
          <Select.Root
            value={settings.kinBackStrength}
            onValueChange={(v) =>
              set({ kinBackStrength: v as Settings["kinBackStrength"] })
            }
            disabled={!settings.kinBackEnabled}
          >
            <Select.Trigger />
            <Select.Content>
              <Select.Item value="weak">弱</Select.Item>
              <Select.Item value="normal">標準</Select.Item>
              <Select.Item value="strong">強</Select.Item>
            </Select.Content>
          </Select.Root>
          <Checkbox
            checked={settings.kinBackEnabled}
            onCheckedChange={(c) => set({ kinBackEnabled: c === true })}
          />
        </Flex>
      </Row>
      <Row label="主賓・上司（タグ）を最前列中央寄りに配置する">
        <Checkbox
          checked={settings.vipFrontEnabled}
          onCheckedChange={(c) => set({ vipFrontEnabled: c === true })}
        />
      </Row>
      <Row label="配慮フラグ（子連れ・車椅子・妊婦・高齢者）を出入口側に寄せる">
        <Checkbox
          checked={settings.careBackEnabled}
          onCheckedChange={(c) => set({ careBackEnabled: c === true })}
        />
      </Row>
      <Row label="両家混在卓を許可する（外すと新郎側と新婦側の同卓を避ける）">
        <Checkbox
          checked={settings.mixSidesAllowed}
          onCheckedChange={(c) => set({ mixSidesAllowed: c === true })}
        />
      </Row>
    </Box>
  );
}
