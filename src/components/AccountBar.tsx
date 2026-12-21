import { useEffect, useRef, useState } from "react";
import { Box, Button, Flex, Select, Text, TextField } from "@radix-ui/themes";
import type { Me, ProjectMember, ProjectRole, ProjectSummary } from "../api";
import { googleClientId } from "../api";

const ROLE_LABEL: Record<ProjectRole, string> = {
  owner: "所有者",
  editor: "編集可",
  viewer: "閲覧のみ",
};

interface Props {
  me: Me | null;
  loginNotice: string;
  projects: ProjectSummary[];
  activeProjectId: string | null;
  activeRole: ProjectRole | null;
  members: ProjectMember[];
  onCredential: (idToken: string) => void;
  onLogout: () => void;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string) => void;
  onInvite: (email: string, role: "editor" | "viewer") => void;
  onRemoveMember: (email: string) => void;
  /** 選択中プロジェクトが空で、合言葉データの引き継ぎが可能な状態か */
  canMigrateLegacy: boolean;
  /** ブラウザに合言葉トークンが保存されているか */
  hasLegacyToken: boolean;
  onMigrateLegacy: () => void;
}

/**
 * Google ログインとプロジェクト切替・招待のUI。
 * 未ログイン時は Google のログインボタンだけを表示する。
 */
export default function AccountBar(props: Props) {
  const buttonRef = useRef<HTMLDivElement>(null);
  const credentialRef = useRef(props.onCredential);
  credentialRef.current = props.onCredential;
  const [newName, setNewName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"editor" | "viewer">("editor");
  const [copied, setCopied] = useState(false);

  const loggedIn = props.me !== null;

  // Google Identity Services を読み込んでログインボタンを描画する
  useEffect(() => {
    if (loggedIn) return;
    let cancelled = false;
    const render = () => {
      if (cancelled || !window.google || !buttonRef.current) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: (response) => credentialRef.current(response.credential),
      });
      buttonRef.current.innerHTML = "";
      window.google.accounts.id.renderButton(buttonRef.current, {
        theme: "outline",
        size: "medium",
        text: "signin_with",
        locale: "ja",
      });
    };
    if (window.google) {
      render();
    } else {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = render;
      document.head.appendChild(script);
    }
    return () => {
      cancelled = true;
    };
  }, [loggedIn]);

  if (!loggedIn) {
    return (
      <Flex className="no-print" gap="2" align="center" wrap="wrap" mb="3">
        <div ref={buttonRef} />
        {props.loginNotice && (
          <Text size="2" color="red">
            {props.loginNotice}
          </Text>
        )}
      </Flex>
    );
  }

  const isOwner = props.activeRole === "owner";

  const activeProjectName = props.projects.find(
    (p) => p.id === props.activeProjectId,
  )?.name;
  const inviteMessage = activeProjectName
    ? `席次シミュレーターの『${activeProjectName}』に招待したよ！下のリンクを開いて、招待したメールアドレスのGoogleアカウントでログインしてね。\nhttps://kuru3ffy.github.io/wedding-seating/`
    : "席次シミュレーターに招待したよ！下のリンクを開いて、招待したメールアドレスのGoogleアカウントでログインしてね。\nhttps://kuru3ffy.github.io/wedding-seating/";
  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  return (
    <Box className="no-print account-bar" mb="3">
      <Flex gap="2" align="center" wrap="wrap">
        <Text size="2" weight="bold">
          プロジェクト:
        </Text>
        <Select.Root
          value={props.activeProjectId ?? ""}
          onValueChange={props.onSelectProject}
        >
          <Select.Trigger placeholder="プロジェクトを選択" />
          <Select.Content>
            {props.projects.map((p) => (
              <Select.Item key={p.id} value={p.id}>
                {p.name}（{ROLE_LABEL[p.role]}）
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
        <Text size="2" color="gray">
          {props.me?.name ? `${props.me.name}（${props.me.email}）` : props.me?.email}
        </Text>
      </Flex>

      {props.activeProjectId && props.activeRole === "viewer" && (
        <Text size="2" color="red" as="div" mt="2">
          閲覧のみのプロジェクトです。変更は保存されません。
        </Text>
      )}

      <details
        className="fold"
        {...(props.projects.length === 0 ? { open: true } : {})}
      >
        <summary>プロジェクト・招待の設定</summary>
        <Box className="fold-body">
          <Flex gap="2" align="center" wrap="wrap">
            <TextField.Root
              size="2"
              placeholder="新しいプロジェクト名"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              style={{ minWidth: 180 }}
            />
            <Button
              size="2"
              variant="soft"
              color="gray"
              disabled={newName.trim() === ""}
              onClick={() => {
                props.onCreateProject(newName.trim());
                setNewName("");
              }}
            >
              ＋ プロジェクト作成
            </Button>
            <Button size="2" variant="ghost" color="gray" onClick={props.onLogout}>
              ログアウト
            </Button>
          </Flex>

      {props.canMigrateLegacy && (
        <Flex gap="2" align="center" wrap="wrap" mt="2">
          {props.hasLegacyToken ? (
            <Button
              size="2"
              variant="soft"
              color="gray"
              onClick={props.onMigrateLegacy}
            >
              合言葉で保存したデータを引き継ぐ
            </Button>
          ) : (
            <Text size="1" color="gray">
              このプロジェクトはまだ空です。合言葉で保存したデータの引き継ぎには、合言葉を入力したブラウザで開いてください。
            </Text>
          )}
        </Flex>
      )}

      {props.activeProjectId && isOwner && (
        <Box mt="2">
          <Flex gap="2" align="center" wrap="wrap">
            <Text size="2" weight="bold">
              招待:
            </Text>
            <TextField.Root
              size="2"
              type="email"
              placeholder="招待する人のメールアドレス"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              style={{ minWidth: 240 }}
            />
            <Select.Root
              value={inviteRole}
              onValueChange={(v) => setInviteRole(v as "editor" | "viewer")}
            >
              <Select.Trigger />
              <Select.Content>
                <Select.Item value="editor">編集可</Select.Item>
                <Select.Item value="viewer">閲覧のみ</Select.Item>
              </Select.Content>
            </Select.Root>
            <Button
              size="2"
              variant="soft"
              color="gray"
              disabled={inviteEmail.trim() === ""}
              onClick={() => {
                props.onInvite(inviteEmail.trim(), inviteRole);
                setInviteEmail("");
              }}
            >
              招待する
            </Button>
          </Flex>
          <Flex gap="2" align="center" wrap="wrap" mt="2">
            <Text size="2" weight="bold">
              招待メッセージを送る:
            </Text>
            <button
              type="button"
              aria-label="LINEで送る"
              className="line-share-btn"
              onClick={() =>
                window.open(
                  `https://line.me/R/share?text=${encodeURIComponent(inviteMessage)}`,
                  "_blank",
                  "noopener,noreferrer",
                )
              }
            >
              <img
                src={`${import.meta.env.BASE_URL}line-share.png`}
                alt="LINEで送る"
              />
            </button>
            <button
              type="button"
              className="share-btn"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(inviteMessage);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                } catch {
                  setCopied(false);
                }
              }}
            >
              メッセージをコピー
            </button>
            {canShare && (
              <button
                type="button"
                className="share-btn"
                onClick={() => {
                  navigator
                    .share({ text: inviteMessage })
                    .catch(() => undefined);
                }}
              >
                シェア
              </button>
            )}
            <button
              type="button"
              className="share-btn"
              onClick={() => {
                window.location.href = `mailto:?subject=${encodeURIComponent(
                  "席次シミュレーターへの招待",
                )}&body=${encodeURIComponent(inviteMessage)}`;
              }}
            >
              メールで送る
            </button>
            <button
              type="button"
              className="share-btn"
              onClick={() => {
                window.location.href = `sms:?&body=${encodeURIComponent(
                  inviteMessage,
                )}`;
              }}
            >
              SMSで送る
            </button>
            {copied && (
              <Text size="1" color="gray">
                コピーしました
              </Text>
            )}
          </Flex>
          {props.members.length > 0 && (
            <Box mt="2">
              {props.members.map((m) => (
                <Flex
                  key={m.email}
                  gap="2"
                  align="center"
                  className="list-row"
                >
                  <Text size="2">{m.email}</Text>
                  <Text size="2" color="gray">
                    {ROLE_LABEL[m.role]}
                  </Text>
                  {m.role !== "owner" && (
                    <Button
                      size="1"
                      variant="ghost"
                      color="red"
                      onClick={() => props.onRemoveMember(m.email)}
                    >
                      外す
                    </Button>
                  )}
                </Flex>
              ))}
            </Box>
          )}
        </Box>
      )}
        </Box>
      </details>
    </Box>
  );
}
