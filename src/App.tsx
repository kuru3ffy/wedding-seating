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
  TextField,
} from "@radix-ui/themes";
import type { AppData, Guest, Plan, PrintFormat, PrintMode, TableDef } from "./types";
import {
  ATTENDANCE_LABEL,
  PRINT_MODE_LABEL,
  SHAPE_LABEL,
  TAKASAGO_LABEL,
  ZONE_LABEL,
} from "./types";
import {
  STORAGE_KEY,
  appendHistory,
  autoAssign,
  currentWarnings,
  diffHistoryMessages,
  displayName,
  getSettings,
  loadData,
  makeBackup,
  parseBackup,
  saveData,
  seedData,
  uid,
  venueCsv,
} from "./lib";
import type { HistoryMessage } from "./lib";
import {
  UnauthorizedError,
  apiEnabled,
  createProject,
  fetchMe,
  fetchMembers,
  fetchProject,
  fetchProjects,
  fetchRemoteData,
  getIdToken,
  getToken,
  googleLoginEnabled,
  inviteMember,
  pushProjectData,
  pushRemoteData,
  removeMember,
  setIdToken,
  setToken,
} from "./api";
import type { Me, ProjectMember, ProjectRole, ProjectSummary } from "./api";
import AccountBar from "./components/AccountBar";
import GuestPanel from "./components/GuestPanel";
import Board from "./components/Board";
import RulesPanel from "./components/RulesPanel";
import SettingsPanel from "./components/SettingsPanel";


/** 印刷用：席の並びのまま表示する静的な座席 */
function PrintSeat({
  guest,
  mode,
  width,
}: {
  guest: Guest | undefined;
  mode: PrintMode;
  width?: number;
}) {
  return (
    <div
      className={`print-seat ${guest ? "print-seat-filled" : ""}`}
      style={width ? { width } : undefined}
    >
      {guest ? (
        <>
          {mode !== "guest" && guest.title && (
            <div className="print-seat-tags">{guest.title}</div>
          )}
          <div className="print-seat-name">
            {mode === "guest" ? displayName(guest) : guest.name}
          </div>
          {mode !== "guest" && guest.allergy && (
            <div className="print-seat-note">アレルギー: {guest.allergy}</div>
          )}
          {mode !== "guest" && guest.speech && (
            <div className="print-seat-note">スピーチ</div>
          )}
          {mode === "prep" && guest.tags.length > 0 && (
            <div className="print-seat-tags">
              {guest.tags.map((t) => `#${t}`).join(" ")}
            </div>
          )}
          {mode === "staff" && guest.attendance !== "yes" && (
            <div className="print-seat-note">
              {ATTENDANCE_LABEL[guest.attendance]}
            </div>
          )}
        </>
      ) : (
        <div className="print-seat-empty">空席</div>
      )}
    </div>
  );
}

function PrintTableLayout({
  table,
  plan,
  guestById,
  mode,
}: {
  table: TableDef;
  plan: Plan;
  guestById: Map<string, Guest>;
  mode: PrintMode;
}) {
  const guestAt = (i: number) => {
    const gid = plan.assignments[`${table.id}:${i}`];
    return gid ? guestById.get(gid) : undefined;
  };
  if (table.shape !== "long") {
    const size = 316;
    const radius = table.seats <= 8 ? 116 : table.seats <= 10 ? 123 : 128;
    const seatWidth = table.seats <= 8 ? 80 : table.seats <= 10 ? 70 : 60;
    return (
      <div className="print-round-wrap" style={{ width: size, height: size }}>
        <div
          className="print-round-center"
          style={
            table.shape === "oval"
              ? { width: 150 }
              : table.shape === "square"
                ? { borderRadius: 4 }
                : undefined
          }
        >
          <div className="print-round-name">{table.name}</div>
          {mode !== "guest" && (
            <div className="print-round-sub">
              {table.seats}名・{ZONE_LABEL[table.zone]}
            </div>
          )}
        </div>
        {Array.from({ length: table.seats }, (_, i) => {
          const angle = (2 * Math.PI * i) / table.seats - Math.PI / 2;
          const rx = table.shape === "oval" ? radius * 1.18 : radius;
          const ry = table.shape === "oval" ? radius * 0.82 : radius;
          const x = size / 2 + rx * Math.cos(angle);
          const y = size / 2 + ry * Math.sin(angle);
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: x,
                top: y,
                transform: "translate(-50%, -50%)",
              }}
            >
              <PrintSeat guest={guestAt(i)} mode={mode} width={seatWidth} />
            </div>
          );
        })}
      </div>
    );
  }
  const half = table.oneSide
    ? table.seats
    : (table.perSide ?? Math.ceil(table.seats / 2));
  const row = (indexes: number[]) => (
    <div className="print-long-row">
      {indexes.map((i) => (
        <PrintSeat key={i} guest={guestAt(i)} mode={mode} width={84} />
      ))}
    </div>
  );
  return (
    <div className="print-long-wrap">
      {row(Array.from({ length: half }, (_, i) => i))}
      <div className="print-long-bar">
        {table.name}
        {mode !== "guest" ? `（${table.seats}名・${ZONE_LABEL[table.zone]}）` : ""}
      </div>
      {!table.oneSide &&
        row(Array.from({ length: table.seats - half }, (_, i) => half + i))}
    </div>
  );
}

export default function App() {
  const [data, setData] = useState<AppData>(() => loadData() ?? seedData());
  const [autoWarnings, setAutoWarnings] = useState<string[]>([]);
  const [saveError, setSaveError] = useState(false);
  const [tabNotice, setTabNotice] = useState(false);
  const [printMode, setPrintMode] = useState<PrintMode>("prep");
  const [printFormat, setPrintFormat] = useState<PrintFormat>("layout");
  const [tokenInput, setTokenInput] = useState("");
  const [showTokenForm, setShowTokenForm] = useState(() => !getToken());
  const [authError, setAuthError] = useState(false);
  // Google ログイン＋共同編集（v2）
  const [me, setMe] = useState<Me | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeRole, setActiveRole] = useState<ProjectRole | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [loginNotice, setLoginNotice] = useState("");
  // 現在表示中のデータが属するプロジェクト。読み込み完了までは null にして
  // 別プロジェクトへ誤って保存しないようにする。
  const [dataProjectId, setDataProjectId] = useState<string | null>(null);
  // 選択中プロジェクトのサーバー側データが空かどうか（合言葉データ引き継ぎ用）
  const [projectEmpty, setProjectEmpty] = useState(false);

  /**
   * ユーザー操作によるデータ変更を、変更履歴付きで適用する。
   * explicit を渡すと差分検出の代わりにその文面を記録する（自動配置など）。
   * サーバー・他タブからの読み込みには使わない（履歴を二重に付けない）。
   */
  const commit = (
    updater: (d: AppData) => AppData,
    explicit?: HistoryMessage[],
  ) => {
    const actor = me?.name || me?.email || "自分";
    setData((d) => {
      const next = updater(d);
      const messages = explicit ?? diffHistoryMessages(d, next);
      return appendHistory(next, messages, actor);
    });
  };

  const expireSession = () => {
    setIdToken("");
    setMe(null);
    setProjects([]);
    setActiveProjectId(null);
    setActiveRole(null);
    setMembers([]);
    setDataProjectId(null);
    setLoginNotice("ログインの有効期限が切れました。再度ログインしてください。");
  };

  const refreshMembers = (projectId: string) => {
    fetchMembers(projectId)
      .then(setMembers)
      .catch(() => setMembers([]));
  };

  const selectProject = (id: string) => {
    setActiveProjectId(id);
    setDataProjectId(null);
    setMembers([]);
    fetchProject(id)
      .then((proj) => {
        setActiveRole(proj.role);
        setProjectEmpty(!proj.data || proj.data.guests.length === 0);
        setData(proj.data ?? seedData());
        setAutoWarnings([]);
        setDataProjectId(id);
        if (proj.role === "owner") refreshMembers(id);
      })
      .catch((e) => {
        if (e instanceof UnauthorizedError) expireSession();
        else setSaveError(true);
      });
  };

  const loadAccount = () => {
    Promise.all([fetchMe(), fetchProjects()])
      .then(([meData, projectList]) => {
        setMe(meData);
        setProjects(projectList);
        setLoginNotice("");
        if (projectList.length > 0) {
          selectProject(projectList[0].id);
        }
      })
      .catch((e) => {
        if (e instanceof UnauthorizedError) expireSession();
        else setSaveError(true);
      });
  };

  const handleCredential = (idToken: string) => {
    setIdToken(idToken);
    loadAccount();
  };

  const handleLogout = () => {
    setIdToken("");
    setMe(null);
    setProjects([]);
    setActiveProjectId(null);
    setActiveRole(null);
    setMembers([]);
    setDataProjectId(null);
    setLoginNotice("");
    window.google?.accounts.id.disableAutoSelect();
    // 合言葉同期のデータに戻す
    fetchRemoteData()
      .then((remote) => {
        if (remote) setData(remote);
      })
      .catch(() => {});
  };

  const handleCreateProject = (name: string) => {
    createProject(name)
      .then((proj) => {
        setProjects((list) => [proj, ...list]);
        selectProject(proj.id);
      })
      .catch((e) => {
        if (e instanceof UnauthorizedError) expireSession();
        else window.alert("プロジェクトを作成できませんでした。");
      });
  };

  // 合言葉同期で保存したデータを、選択中のプロジェクトへ引き継ぐ
  const handleMigrateLegacy = () => {
    if (!activeProjectId) return;
    if (
      !window.confirm(
        "合言葉で保存したデータを、このプロジェクトへ引き継ぎます。よろしいですか？",
      )
    ) {
      return;
    }
    fetchRemoteData()
      .then((legacy) => {
        if (!legacy) {
          window.alert("合言葉で保存したデータが見つかりませんでした。");
          return null;
        }
        return pushProjectData(activeProjectId, legacy).then(() => legacy);
      })
      .then((legacy) => {
        if (!legacy) return;
        commit(() => legacy, [{ message: "合言葉データを引き継ぎ" }]);
        setAutoWarnings([]);
        setProjectEmpty(false);
      })
      .catch((e) => {
        if (e instanceof UnauthorizedError) {
          window.alert(
            "合言葉が違うため引き継げませんでした。ログアウトして合言葉を確認してください。",
          );
        } else {
          window.alert("引き継ぎに失敗しました。");
        }
      });
  };

  const handleInvite = (email: string, role: "editor" | "viewer") => {
    if (!activeProjectId) return;
    inviteMember(activeProjectId, email, role)
      .then(() => refreshMembers(activeProjectId))
      .catch((e) => {
        if (e instanceof UnauthorizedError) expireSession();
        else window.alert("招待できませんでした。メールアドレスを確認してください。");
      });
  };

  const handleRemoveMember = (email: string) => {
    if (!activeProjectId) return;
    if (!window.confirm(`${email} をプロジェクトから外しますか？`)) return;
    removeMember(activeProjectId, email)
      .then(() => refreshMembers(activeProjectId))
      .catch((e) => {
        if (e instanceof UnauthorizedError) expireSession();
        else window.alert("メンバーを外せませんでした。");
      });
  };

  useEffect(() => {
    setSaveError(!saveData(data));
    if (!apiEnabled) return;
    const timer = setTimeout(() => {
      if (activeProjectId && dataProjectId === activeProjectId) {
        // Google ログイン中は選択中プロジェクトへ同期（viewer は保存しない）
        if (activeRole === "viewer") return;
        pushProjectData(activeProjectId, data).catch((e) => {
          if (e instanceof UnauthorizedError) expireSession();
          else setSaveError(true);
        });
      } else if (!getIdToken()) {
        // 未ログイン時は従来の合言葉同期
        pushRemoteData(data)
          .then(() => setAuthError(false))
          .catch((e) => {
            if (e instanceof UnauthorizedError) setAuthError(true);
            else setSaveError(true);
          });
      }
    }, 800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, activeProjectId, dataProjectId, activeRole]);

  // 起動時: Google ログイン済みならアカウントを、そうでなければ合言葉同期のデータを読み込む
  useEffect(() => {
    if (!apiEnabled) return;
    if (googleLoginEnabled && getIdToken()) {
      loadAccount();
      return;
    }
    fetchRemoteData()
      .then((remote) => {
        if (remote) setData(remote);
      })
      .catch((e) => {
        if (e instanceof UnauthorizedError) setAuthError(true);
        else setSaveError(true);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
  const settings = getSettings(data);

  const assignedIds = useMemo(
    () => new Set(Object.values(plan.assignments)),
    [plan],
  );

  const warnings = useMemo(() => {
    const w = currentWarnings(data.guests, data.tables, data.rules, plan);
    return [...autoWarnings, ...w.filter((x) => !autoWarnings.includes(x))];
  }, [data, plan, autoWarnings]);

  const updatePlan = (p: Plan, explicit?: HistoryMessage[]) => {
    commit(
      (d) => ({
        ...d,
        plans: d.plans.map((x) => (x.id === p.id ? p : x)),
      }),
      explicit,
    );
  };

  /** ゲスト変更時、削除されたゲストの配置・理由・ルールを掃除する */
  const handleGuestsChange = (guests: Guest[]) => {
    commit((d) => {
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
    commit((d) => {
      const seatsOf = new Map(tables.map((t) => [t.id, t.seats]));
      const guestOf = new Map(d.guests.map((g) => [g.id, g]));
      const validSeat = (sid: string, gid?: string) => {
        const [tid, idx] = sid.split(":");
        const seats = seatsOf.get(tid);
        if (seats === undefined) return false;
        if (Number(idx) < seats) return true;
        // 定員に数えないゲストの追加席は残す
        const g = gid ? guestOf.get(gid) : undefined;
        return Boolean(g?.noCount) && Number(idx) < seats + 20;
      };
      const plans = d.plans.map((p) => {
        const assignments = Object.fromEntries(
          Object.entries(p.assignments).filter(([sid, gid]) =>
            validSeat(sid, gid),
          ),
        );
        const seated = new Set(Object.values(assignments));
        return {
          ...p,
          assignments,
          fixed: Object.fromEntries(
            Object.entries(p.fixed).filter(([sid]) =>
              validSeat(sid, assignments[sid]),
            ),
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
    const result = autoAssign(data.guests, data.tables, data.rules, plan, settings);
    updatePlan(
      {
        ...plan,
        assignments: result.assignments,
        reasons: result.reasons,
      },
      [{ message: `自動配置を実行（${plan.name}）` }],
    );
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
    commit((d) => ({ ...d, plans: [...d.plans, p], activePlanId: p.id }));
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
    commit((d) => ({ ...d, plans: [...d.plans, p], activePlanId: p.id }));
  };
  const deletePlan = () => {
    if (data.plans.length <= 1) return;
    const rest = data.plans.filter((p) => p.id !== plan.id);
    commit((d) => ({ ...d, plans: rest, activePlanId: rest[0].id }));
  };

  const addCouple = () => {
    const mk = (role: "groom" | "bride", name: string): Guest => ({
      id: uid(),
      name,
      kana: "",
      side: role,
      tags: [],
      attendance: "yes",
      allergy: "",
      speech: false,
      memo: "",
      coupleRole: role,
      honorific: "off",
    });
    commit((d) => {
      const guests = [...d.guests];
      if (!guests.some((g) => g.coupleRole === "groom")) guests.push(mk("groom", "新郎"));
      if (!guests.some((g) => g.coupleRole === "bride")) guests.push(mk("bride", "新婦"));
      return { ...d, guests };
    });
  };

  const downloadVenueCsv = () => {
    const blob = new Blob(["\uFEFF" + venueCsv(data, plan)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "venue-seating.csv";
    a.click();
    URL.revokeObjectURL(url);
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

        {googleLoginEnabled && (
          <AccountBar
            me={me}
            loginNotice={loginNotice}
            projects={projects}
            activeProjectId={activeProjectId}
            activeRole={activeRole}
            members={members}
            onCredential={handleCredential}
            onLogout={handleLogout}
            onSelectProject={selectProject}
            onCreateProject={handleCreateProject}
            onInvite={handleInvite}
            onRemoveMember={handleRemoveMember}
            canMigrateLegacy={
              projectEmpty &&
              activeProjectId !== null &&
              dataProjectId === activeProjectId &&
              activeRole !== "viewer"
            }
            hasLegacyToken={Boolean(getToken())}
            onMigrateLegacy={handleMigrateLegacy}
          />
        )}

        {apiEnabled && !me && (
          <details
            className="fold no-print"
            style={{ marginBottom: 12 }}
            {...(authError ? { open: true } : {})}
          >
            <summary>
              サーバー同期（合言葉）{authError ? " ― 同期できていません" : ""}
            </summary>
            <Flex className="fold-body" gap="2" align="center" wrap="wrap">
            {showTokenForm || authError ? (
              <>
                <Text size="2" weight="bold">
                  合言葉:
                </Text>
                <TextField.Root
                  size="2"
                  type="password"
                  placeholder="サーバー同期の合言葉"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  style={{ minWidth: 200 }}
                />
                <Button
                  size="2"
                  variant="soft"
                  color="gray"
                  onClick={() => {
                    setToken(tokenInput.trim());
                    fetchRemoteData()
                      .then((remote) => {
                        setAuthError(false);
                        setTokenInput("");
                        setShowTokenForm(false);
                        if (remote) setData(remote);
                      })
                      .catch((e) => {
                        if (e instanceof UnauthorizedError) setAuthError(true);
                      });
                  }}
                >
                  接続
                </Button>
              </>
            ) : (
              <>
                <Text size="2" color="gray">
                  サーバーと同期中
                </Text>
                <Button
                  size="2"
                  variant="ghost"
                  color="gray"
                  onClick={() => setShowTokenForm(true)}
                >
                  合言葉を変更
                </Button>
              </>
            )}
            {authError && (
              <Text size="2" color="red">
                合言葉が違うため、サーバーと同期できていません。
              </Text>
            )}
            </Flex>
          </details>
        )}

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
              commit((d) => ({ ...d, activePlanId: v }))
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
          <Text size="2" color="gray">
            配置済み {assignedIds.size} / 出席予定{" "}
            {data.guests.filter((g) => g.attendance !== "no").length} 人
          </Text>
        </Flex>
        <details className="fold no-print" style={{ marginBottom: 16 }}>
          <summary>配置案・バックアップ</summary>
          <Flex className="fold-body" gap="2" align="center" wrap="wrap">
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
            variant="soft"
            color="gray"
            onClick={() => {
              const blob = new Blob([makeBackup(data)], {
                type: "application/json",
              });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              const stamp = new Date()
                .toISOString()
                .slice(0, 16)
                .replace(/[:T]/g, "-");
              a.href = url;
              a.download = `wedding-seating-backup-${stamp}.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            バックアップ保存
          </Button>
          <Button size="2" variant="soft" color="gray" asChild>
            <label>
              バックアップ読込
              <input
                type="file"
                accept="application/json,.json"
                style={{ display: "none" }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  const restored = parseBackup(await file.text());
                  if (!restored) {
                    window.alert(
                      "このファイルは席次シミュレーターのバックアップとして読み込めませんでした。",
                    );
                    return;
                  }
                  if (
                    window.confirm(
                      `バックアップを読み込みます（ゲスト${restored.guests.length}人・卓${restored.tables.length}卓・配置案${restored.plans.length}件）。現在のデータは上書きされます。よろしいですか？`,
                    )
                  ) {
                    commit(() => restored, [
                      { message: "バックアップを読み込み" },
                    ]);
                    setAutoWarnings([]);
                  }
                }}
              />
            </label>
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
                commit(() => seedData(), [{ message: "初期状態に戻す" }]);
                setAutoWarnings([]);
              }
            }}
          >
            初期状態に戻す
          </Button>
          </Flex>
        </details>

        <details className="fold no-print" style={{ marginBottom: 16 }}>
          <summary>変更履歴（{(data.history ?? []).length}件）</summary>
          <div className="fold-body history-list">
            {(data.history ?? []).length === 0 ? (
              <Text size="2" color="gray">
                まだ変更履歴はありません。ゲストや配置を変更するとここに記録されます。
              </Text>
            ) : (
              [...(data.history ?? [])].reverse().map((h) => {
                const d = new Date(h.at);
                const stamp = Number.isNaN(d.getTime())
                  ? h.at
                  : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
                return (
                  <Flex key={h.id} gap="2" className="history-row" wrap="wrap">
                    <Text size="2" color="gray" className="history-stamp">
                      {stamp}
                    </Text>
                    <Text size="2">{h.message}</Text>
                    <Text size="2" color="gray">
                      （{h.actor}）
                    </Text>
                  </Flex>
                );
              })
            )}
          </div>
        </details>

        <Box className="no-print">
          <Tabs.Root defaultValue="board">
            <Tabs.List mb="4">
              <Tabs.Trigger value="board">配置ボード</Tabs.Trigger>
              <Tabs.Trigger value="guests">ゲスト管理</Tabs.Trigger>
              <Tabs.Trigger value="rules">ルール</Tabs.Trigger>
              <Tabs.Trigger value="settings">式場設定</Tabs.Trigger>
            </Tabs.List>
            <Tabs.Content value="board">
              <Board
                guests={data.guests}
                tables={data.tables}
                plan={plan}
                warnings={warnings}
                printMode={printMode}
                onPrintModeChange={setPrintMode}
                printFormat={printFormat}
                onPrintFormatChange={setPrintFormat}
                onPlanChange={(p) => {
                  setAutoWarnings([]);
                  updatePlan(p);
                }}
                onTablesChange={handleTablesChange}
                onAutoAssign={handleAutoAssign}
                settings={settings}
                onVenueCsv={downloadVenueCsv}
              />
            </Tabs.Content>
            <Tabs.Content value="guests">
              <GuestPanel
                guests={data.guests}
                assignedIds={assignedIds}
                onChange={handleGuestsChange}
                maxGuests={settings.maxGuests}
              />
            </Tabs.Content>
            <Tabs.Content value="settings">
              <SettingsPanel
                settings={settings}
                onChange={(next) => commit((d) => ({ ...d, settings: next }))}
                onAddCouple={addCouple}
                hasCouple={
                  data.guests.some((g) => g.coupleRole === "groom") &&
                  data.guests.some((g) => g.coupleRole === "bride")
                }
              />
            </Tabs.Content>
            <Tabs.Content value="rules">
              <RulesPanel
                guests={data.guests}
                rules={data.rules}
                onChange={(rules) => commit((d) => ({ ...d, rules }))}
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
          <div className="print-takasago">
            {settings.takasago === "none"
              ? "高砂なし"
              : `${TAKASAGO_LABEL[settings.takasago]}: ${
                  settings.coupleSwap ? "新婦・新郎" : "新郎・新婦"
                }${settings.takasagoMembers.length ? `／${settings.takasagoMembers.join("・")}` : ""}`}
          </div>
          {printFormat === "layout" &&
            (() => {
              const positioned = data.tables.filter(
                (t) => t.row !== undefined && t.col !== undefined,
              );
              const unpositioned = data.tables.filter(
                (t) => t.row === undefined || t.col === undefined,
              );
              const cols =
                positioned.length > 0
                  ? Math.max(...positioned.map((t) => t.col ?? 0)) + 1
                  : 0;
              const rows =
                positioned.length > 0
                  ? Math.max(...positioned.map((t) => t.row ?? 0)) + 1
                  : 0;
              // A4横向き・余白10mmの印刷可能域（約1047×718px）から
              // 見出しと高砂分を引いた範囲に収まるよう縮小する
              const cellW = 340;
              const cellH = 340;
              const zoom =
                cols > 0
                  ? Math.max(
                      0.35,
                      Math.min(
                        1,
                        1040 / (cols * cellW + (cols - 1) * 24),
                        620 / (rows * cellH + (rows - 1) * 20),
                      ),
                    )
                  : 1;
              const cell = (table: TableDef) => (
                <div key={table.id} className="print-layout-cell">
                  <PrintTableLayout
                    table={table}
                    plan={plan}
                    guestById={guestById}
                    mode={printMode}
                  />
                </div>
              );
              return (
                <>
                  {cols > 0 && (
                    <div
                      className="print-layout-grid"
                      style={{
                        gridTemplateColumns: `repeat(${cols}, ${cellW}px)`,
                        zoom,
                      }}
                    >
                      {positioned.map((table) => (
                        <div
                          key={table.id}
                          className="print-layout-cell"
                          style={{
                            gridRow: (table.row ?? 0) + 1,
                            gridColumn: (table.col ?? 0) + 1,
                          }}
                        >
                          <PrintTableLayout
                            table={table}
                            plan={plan}
                            guestById={guestById}
                            mode={printMode}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                  {unpositioned.length > 0 && (
                    <div className="print-layout-flow">
                      {unpositioned.map(cell)}
                    </div>
                  )}
                </>
              );
            })()}
          {printFormat === "list" && (
            <div className="print-list">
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
                    ? `（${SHAPE_LABEL[table.shape]}・${ZONE_LABEL[table.zone]}）`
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
                      return <li key={i}>{displayName(g)}</li>;
                    }
                    if (printMode === "staff") {
                      return (
                        <li key={i}>
                          {g.title ? `${g.title} ` : ""}
                          {displayName(g)}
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
                        {g.title ? `${g.title} ` : ""}
                        {displayName(g)}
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
            </div>
          )}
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
