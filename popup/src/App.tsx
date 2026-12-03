import {
  useEffect,
  useState,
  useSyncExternalStore,
  memo,
  type ReactNode,
  type ComponentType,
} from "react";
import {
  Plus,
  Trash2,
  FolderCog,
  RefreshCw,
  Power,
  LoaderCircle,
  ExternalLink,
  ArrowUpRight,
} from "lucide-react";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import {
  Item,
  ItemContent,
  ItemTitle,
  ItemDescription,
  ItemGroup,
  ItemActions,
} from "@/components/ui/item";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Field,
  FieldLabel,
  FieldGroup,
  FieldSet,
  FieldLegend,
  FieldDescription,
} from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Tooltip,
  TooltipProvider,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import {
  createPopupModel,
  noteStatus,
  parseForkReport,
  deliveryLabels,
} from "./model.js";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

import { previewApi, isPreview } from "./preview-api";

type Data = Record<string, any>;
declare global {
  var pageNoteTheme: {
    DEFAULT_ACCENT: string;
    PRESETS: { name: string; color: string }[];
    watch(
      root: HTMLElement,
      cb: (value: { accent: string; ink: string }) => void,
      api?: typeof chrome,
    ): void;
    normalize(v: string): string;
  };
}
const api = previewApi || globalThis.browser || chrome;
const model = createPopupModel(api, () => {
  if (!isPreview) window.close();
});
function IconButton({
  label,
  icon: Icon,
  busy,
  ...props
}: {
  label: string;
  icon: ComponentType;
  busy?: boolean;
} & React.ComponentProps<typeof Button>) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className="inline-flex shrink-0"
          tabIndex={props.disabled ? 0 : undefined}
        >
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={label}
            {...props}
            disabled={busy || props.disabled}
          >
            {busy ? (
              <LoaderCircle data-icon="inline-start" className="animate-spin" />
            ) : (
              <Icon />
            )}
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
function Choice({
  id,
  label,
  value,
  onChange,
  options,
  disabled,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger
        id={id}
        aria-label={label}
        title={value}
        className="w-full min-w-0"
      >
        <SelectValue placeholder={placeholder || label} />
      </SelectTrigger>
      <SelectContent position="popper">
        <SelectGroup>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
function Blank({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <Empty className="py-5">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
    </Empty>
  );
}
function BusyLabel({
  busy,
  children,
}: {
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      {busy && (
        <LoaderCircle className="animate-spin" data-icon="inline-start" />
      )}
      {children}
    </>
  );
}
function Row({
  id,
  label,
  children,
}: {
  id?: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <Field orientation="horizontal">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children}
    </Field>
  );
}
const Reports = memo(
  function Reports({ sync }: { sync: Data }) {
    const reports = [...(sync.issues || [])];
    for (const delivery of sync.deliveries || []) if (!reports.some(report => report.id === delivery.id)) reports.push(delivery);
    if (sync.last && !reports.some((r) => r.id === sync.last.id))
      reports.push(sync.last);
    return (
      <div id="sync-reports" className="flex flex-col gap-3">
        {reports.map((report) => {
          const groups = parseForkReport(report.text);
          return (
            <Card key={report.id} className="report-card">
              <CardHeader>
                <CardDescription data-delivery={report.status}>
                  {(deliveryLabels as Data)[report.status] || report.status}
                  {report.error ? "：" + report.error : ""}
                </CardDescription>
                <CardTitle>{report.text?.startsWith("[共用") ? "共用会话状态同步" : "Forked 会话状态同步"}</CardTitle>
                {sync.targetSessionIds?.length > 1 && report.targetSessionId && <CardDescription>接收会话 <code>{report.targetSessionId}</code></CardDescription>}
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {groups ? (
                  groups.map((group: Data, index: number) => (
                    <section
                      className="report-worker flex flex-col gap-2"
                      key={group.sessionId}
                    >
                      {index > 0 && <Separator />}
                      <span className="text-xs text-muted-foreground">
                        来源会话
                      </span>
                      <code>{group.sessionId}</code>
                      <ul className="report-changes list-disc pl-4 flex flex-col gap-2">
                        {group.changes.map((text: string, i: number) => (
                          <li key={i}>{text}</li>
                        ))}
                      </ul>
                    </section>
                  ))
                ) : (
                  <p className="whitespace-pre-wrap break-words">
                    {report.text}
                  </p>
                )}
              </CardContent>
            </Card>
          );
        })}
        {!reports.length && <Blank title="暂无汇报" />}
      </div>
    );
  },
  (a, b) =>
    JSON.stringify([a.sync.last, a.sync.issues]) ===
    JSON.stringify([b.sync.last, b.sync.issues]),
);
function Notes({ s }: { s: Data }) {
  const pending = s.notes.filter((n: Data) =>
      !n.deletedAt && ["pending", "waiting"].includes(n.status),
    ),
    shown = s.filter === "all" ? s.notes : pending;
  const expanded = Object.keys(s.expanded).filter((k) => s.expanded[k]);
  return (
    <Tabs value={s.filter} onValueChange={(filter) => model.patch({ filter })}>
      <div className="flex justify-end items-center gap-2 pb-1">
        <TabsList aria-label="筛选标注">
          <TabsTrigger value="open">待处理</TabsTrigger>
          <TabsTrigger value="all">全部</TabsTrigger>
        </TabsList>
        <IconButton
          id="notes-refresh"
          label="刷新标注"
          icon={RefreshCw}
          busy={s.busy.notes}
          onClick={() => model.run("notes", model.refreshNotes)}
        />
      </div>
      <TabsContent value={s.filter} id="notes-panel">
        <Accordion
          type="multiple"
          value={expanded}
          onValueChange={(values) => {
            const expanded = { ...s.expanded };
            for (const note of shown)
              expanded[model.draftKey(note)] = values.includes(
                model.draftKey(note),
              );
            model.patch({ expanded });
          }}
          className="flex flex-col gap-3"
          id="note-list"
        >
          {shown.map((note: Data) => {
            const key = model.draftKey(note);
            return (
              <AccordionItem value={key} key={key} asChild>
                <Card className="note-card" data-note-id={note.id}>
                  <CardHeader>
                    <div className="flex justify-between items-center gap-2">
                      <Badge
                        variant="secondary"
                        data-note-state={
                          note.status === "pending"
                            ? note.executionStatus
                            : note.status
                        }
                      >
                        {noteStatus(note)}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        #{note.number}
                      </span>
                    </div>
                    <CardTitle>
                      <AccordionTrigger
                        className="py-0"
                        aria-label={"展开标注：" + note.comment}
                      >
                        <span className="min-w-0 flex-1 note-title">
                          {note.comment}
                        </span>
                      </AccordionTrigger>
                    </CardTitle>
                  </CardHeader>
                  <AccordionContent className="pb-0">
                    <CardContent className="flex flex-col gap-3">
                      <CardDescription className="break-all">
                        {note.page?.topUrl || note.page?.url}
                        <code className="mt-1">
                          {note.sessionId
                            ? "会话 " + note.sessionId
                            : "等待空闲会话"}
                        </code>
                      </CardDescription>
                      {note.executionError && (
                        <Alert variant="destructive">
                          <AlertDescription>
                            {note.executionError}
                          </AlertDescription>
                        </Alert>
                      )}
                      {note.status === "pending" &&
                        ["attention", "failed", "interrupted"].includes(note.executionStatus) &&
                        note.executionResult?.text && (
                        <Item variant="muted" size="sm">
                          <ItemContent>
                            <ItemTitle>会话最终回复 · 未确认</ItemTitle>
                            <ItemDescription className="message-text">
                              {note.executionResult.text}
                            </ItemDescription>
                          </ItemContent>
                        </Item>
                      )}
                      {(note.thread || []).map((message: Data, i: number) => (
                        <Item variant="muted" size="sm" key={i}>
                          <ItemContent>
                            <ItemTitle>
                              {message.by === "you"
                                ? "你"
                                : message.name || "Agent"}
                            </ItemTitle>
                            <ItemDescription className="message-text">
                              {message.text}
                            </ItemDescription>
                          </ItemContent>
                        </Item>
                      ))}
                      {note.status === "waiting" && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void model.noteAction(
                              note,
                              "answer",
                              s.drafts[key] || "",
                            );
                          }}
                          className="flex flex-col gap-2"
                        >
                          <FieldGroup>
                            <Field>
                              <FieldLabel htmlFor={"answer-" + note.id}>
                                回复 Agent
                              </FieldLabel>
                              <Textarea
                                id={"answer-" + note.id}
                                aria-label="回复 agent"
                                value={s.drafts[key] || ""}
                                onChange={(e) =>
                                  model.patch({
                                    drafts: {
                                      ...s.drafts,
                                      [key]: e.target.value,
                                    },
                                  })
                                }
                                disabled={s.busy["note:" + key]}
                                required
                              />
                            </Field>
                            <Button
                              type="submit"
                              size="sm"
                              disabled={s.busy["note:" + key]}
                            >
                              <BusyLabel busy={s.busy["note:" + key]}>
                                发送回复
                              </BusyLabel>
                            </Button>
                          </FieldGroup>
                        </form>
                      )}
                    </CardContent>
                    <CardFooter className="gap-2 pt-3">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => model.noteAction(note, "openNote")}
                      >
                        <ExternalLink data-icon="inline-start" />
                        来源页面
                      </Button>
                      {!note.deletedAt && note.status === "pending" &&
                        ["failed", "interrupted", "attention"].includes(
                          note.executionStatus,
                        ) && (
                          <>
                            {note.canRefreshResult && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={s.busy["note:" + key]}
                                onClick={() => model.noteAction(note, "refreshResult")}
                              >
                                读取会话结果
                              </Button>
                            )}
                            <Button
                              size="sm"
                              disabled={s.busy["note:" + key]}
                              title="在原会话继续执行，保留已有改动"
                              onClick={() => model.noteAction(note, "retry")}
                            >
                              继续处理
                            </Button>
                          </>
                        )}
                    </CardFooter>
                  </AccordionContent>
                </Card>
              </AccordionItem>
            );
          })}
        </Accordion>
        {!shown.length && (
          <Blank title={s.filter === "all" ? "暂无标注" : "暂无待处理标注"} />
        )}
      </TabsContent>
    </Tabs>
  );
}
function Runtime({ s }: { s: Data }) {
  const { workers = [], queue = 0, sync } = s.context;
  const labels: Data = {
    idle: "空闲",
    running: "处理中",
    shared: "共用会话",
    waiting: "等待回复",
    failed: "失败",
    interrupted: "已中断",
    attention: "需要检查",
    preparing: "准备中",
    stopped: "已停止",
    stopping: "正在停止",
  };
  return (
    <Tabs
      value={(sync?.sourceSessionId || sync?.targetSessionIds?.length) ? s.runtime : "workers"}
      onValueChange={(runtime) => model.patch({ runtime })}
    >
      <div className="flex justify-end">
        <TabsList aria-label="运行状态视图">
          <TabsTrigger value="workers">工作会话</TabsTrigger>
          {(sync?.sourceSessionId || sync?.targetSessionIds?.length) && (
            <TabsTrigger value="sync">改动同步</TabsTrigger>
          )}
        </TabsList>
      </div>
      <TabsContent value="workers">
        <ItemGroup className="gap-2" id="workers">
          {workers.map((worker: Data, i: number) => (
            <Item variant="outline" size="sm" key={worker.id}>
              <ItemContent>
                <ItemTitle>会话 {i + 1}</ItemTitle>
                <ItemDescription className="truncate" title={worker.threadId}>
                  <code className="truncate">
                    {worker.threadId || "创建失败"}
                  </code>
                </ItemDescription>
                {worker.mode === "shared" && (
                  <ItemDescription title={worker.loadError || undefined}>
                    {worker.loadError ? "队列暂不可读，新任务暂停分配到此会话" : `估算负载 ${worker.estimatedLoad ?? "—"} · 待完成 ${worker.pendingNotes || 0} · 原生排队 ${worker.nativeQueued ?? "—"}`}
                  </ItemDescription>
                )}
              </ItemContent>
              <ItemActions>
                <Badge variant="secondary" data-note-state={worker.state}>
                  {worker.enabled ? "" : "已停用 · "}
                  {labels[worker.state] || worker.state}
                </Badge>
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
        {queue > 0 && (
          <p className="text-xs text-muted-foreground mt-2">
            等待分配 {queue} 条标注
          </p>
        )}
        {!workers.length && <Blank title="暂无工作会话" />}
      </TabsContent>
      {(sync?.sourceSessionId || sync?.targetSessionIds?.length) && (
        <TabsContent value="sync">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span
                id="sync-status"
                className="text-xs text-muted-foreground"
                title={
                  sync.last
                    ? (deliveryLabels as Data)[sync.last.status]
                    : undefined
                }
              >
                {sync.pending
                  ? "待同步 " + sync.pending + " 项"
                  : sync.last
                    ? (deliveryLabels as Data)[sync.last.status]
                    : "无新改动"}
              </span>
              <Button
                id="sync-changes"
                variant="outline"
                size="sm"
                disabled={s.busy.sync}
                onClick={() => model.sync()}
              >
                <BusyLabel busy={s.busy.sync}>同步</BusyLabel>
              </Button>
            </div>
            <CardDescription>
              同步到会话<code id="sync-source">{(sync.targetSessionIds || [sync.sourceSessionId]).join(" / ")}</code>
            </CardDescription>
            <Reports sync={sync} />
          </div>
        </TabsContent>
      )}
    </Tabs>
  );
}
function Session({ s }: { s: Data }) {
  const f = s.form,
    c = s.context,
    update = model.editForm;
  const [advanced, setAdvanced] = useState<string[]>([]);
  useEffect(() => { void model.loadModels(); }, [s.creating, c.project?.id, f.mode, s.health.modelSelection]);
  return (
    <FieldGroup>
      {s.creating && (
        <div className="flex justify-end">
          <Button
            id="cancel-project"
            size="sm"
            variant="ghost"
            disabled={s.busy.apply}
            onClick={() => model.cancelProject()}
          >
            取消新增
          </Button>
        </div>
      )}
      {c.session && (
        <Accordion type="single" collapsible>
          <AccordionItem value="current">
            <AccordionTrigger>当前会话信息</AccordionTrigger>
            <AccordionContent>
              <code id="session-id" className="whitespace-pre-wrap break-all">{c.session.sharedSessionIds?.join("\n") || c.session.threadId || "准备中"}</code>
              <p
                id="session-path"
                className="text-xs text-muted-foreground whitespace-pre-wrap"
              >
                {c.session.workspaces.map((x: Data) => x.path).join("\n")}
              </p>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      )}
      <Field>
        <FieldLabel htmlFor="project-name">项目名称</FieldLabel>
        <div className="flex items-center gap-2">
          <Input id="project-name" className="min-w-0 flex-1" value={f.name} placeholder="给这个项目起个名字" onChange={e => update({ name: e.target.value })} />
          {!s.creating && c.project && <Button variant="outline" size="sm" disabled={s.busy.rename || !f.name.trim()} onClick={() => model.renameProject()}><BusyLabel busy={s.busy.rename}>保存名称</BusyLabel></Button>}
        </div>
      </Field>
      <FieldSet>
        <FieldLegend variant="label">会话方式</FieldLegend>
        <RadioGroup
          className="flex gap-5"
          value={f.mode}
          onValueChange={(mode) => update({ mode })}
        >
          <Field orientation="horizontal">
            <RadioGroupItem value="new" id="mode-new" />
            <FieldLabel htmlFor="mode-new">新建</FieldLabel>
          </Field>
          <Field orientation="horizontal">
            <RadioGroupItem value="inherit" id="mode-inherit" />
            <FieldLabel htmlFor="mode-inherit">继承</FieldLabel>
          </Field>
          <Field orientation="horizontal">
            <RadioGroupItem value="shared" id="mode-shared" />
            <FieldLabel htmlFor="mode-shared">共用</FieldLabel>
          </Field>
        </RadioGroup>
      </FieldSet>
      {f.mode === "shared" ? <FieldSet>
        <FieldLegend>共用会话</FieldLegend>
        <FieldDescription>勾选“接收同步”的会话，会收到其他会话完成任务后的简短汇报。</FieldDescription>
        <FieldGroup className="gap-2">
          {f.sharedSessions.map((row: Data, index: number) => <Field orientation="horizontal" className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2" key={index}>
            <Input id={index === 0 ? "source" : `source-${index}`} aria-label={`共用会话 ${index + 1}`} autoComplete="off" spellCheck={false} value={row.id} placeholder="session-id" className="min-w-0 flex-1" onChange={event => update({ sharedSessions: f.sharedSessions.map((item: Data, i: number) => i === index ? { ...item, id: event.target.value } : item) })} />
            <FieldLabel className="flex-none shrink-0" htmlFor={`receive-sync-${index}`}>
              <Checkbox id={`receive-sync-${index}`} checked={row.receiveSync} onCheckedChange={checked => update({ sharedSessions: f.sharedSessions.map((item: Data, i: number) => i === index ? { ...item, receiveSync: checked === true } : item) })} />接收同步
            </FieldLabel>
            <IconButton label={`移除会话 ${index + 1}`} icon={Trash2} disabled={f.sharedSessions.length === 1} onClick={() => update({ sharedSessions: f.sharedSessions.filter((_: Data, i: number) => i !== index) })} />
          </Field>)}
        </FieldGroup>
        <Button variant="outline" size="sm" onClick={() => update({ sharedSessions: [...f.sharedSessions, { id: "", receiveSync: false }] })}><Plus data-icon="inline-start" />添加会话</Button>
      </FieldSet> : <Field>
        <FieldLabel htmlFor={f.mode === "inherit" ? "source" : "workspace"}>{f.mode === "inherit" ? "来源 session-id" : "Workspace"}</FieldLabel>
        {f.mode === "inherit" ? <Input id="source" autoComplete="off" spellCheck={false} value={f.sessionId} onChange={e => update({ sessionId: e.target.value })} onBlur={() => { void model.loadModels(); }} placeholder="填写已有会话 ID" /> : <Input id="workspace" autoComplete="off" spellCheck={false} value={f.workspacePath} onChange={e => update({ workspacePath: e.target.value })} placeholder="/path/to/project" />}
      </Field>}
      {f.mode !== "shared" && <ExecutionOptions s={s} />}
      {f.mode !== "shared" && <Row label="并行会话数" id="max-threads">
        <Input
          id="max-threads"
          type="number"
          min={1}
          value={f.maxThreads}
          className="w-20"
          onChange={(e) => update({ maxThreads: Number(e.target.value) })}
        />
        {c.session && (
          <Button
            id="resize-threads"
            size="sm"
            variant="outline"
            disabled={s.busy.resize}
            onClick={() => model.resize()}
          >
            <BusyLabel busy={s.busy.resize}>应用</BusyLabel>
          </Button>
        )}
      </Row>}
      {f.mode === "new" && (
        <Accordion type="multiple" value={advanced} onValueChange={setAdvanced}>
          <AccordionItem value="git">
            <AccordionTrigger>分支、worktree 与更多 workspace</AccordionTrigger>
            <AccordionContent>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="git-mode">执行位置</FieldLabel>
                  <Choice
                    id="git-mode"
                    label="执行位置"
                    value={f.newWorktree ? "new" : "existing"}
                    onChange={(v) => update({ newWorktree: v === "new" })}
                    options={[
                      { value: "existing", label: "使用当前工作目录" },
                      { value: "new", label: "新分支与 worktree" },
                    ]}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="branch">
                    {f.newWorktree ? "基准分支（可选）" : "工作分支（可选）"}
                  </FieldLabel>
                  <Input
                    id="branch"
                    value={f.branch}
                    onChange={(e) => update({ branch: e.target.value })}
                  />
                </Field>
                {f.extraWorkspaces.map((item: Data, i: number) => (
                  <Card key={i}>
                    <CardHeader>
                      <CardTitle>Workspace {i + 2}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <FieldGroup>
                        <Field>
                          <Field>
                            <Input
                              aria-label={"Workspace " + (i + 2)}
                              value={item.path}
                              onChange={(e) =>
                                update({
                                  extraWorkspaces: f.extraWorkspaces.map(
                                    (v: Data, j: number) =>
                                      j === i
                                        ? { ...v, path: e.target.value }
                                        : v,
                                  ),
                                })
                              }
                            />
                          </Field>
                        </Field>
                        <Field>
                          <Choice
                            id={"extra-mode-" + i}
                            label="执行位置"
                            value={item.newWorktree ? "new" : "existing"}
                            onChange={(v) =>
                              update({
                                extraWorkspaces: f.extraWorkspaces.map(
                                  (x: Data, j: number) =>
                                    j === i
                                      ? { ...x, newWorktree: v === "new" }
                                      : x,
                                ),
                              })
                            }
                            options={[
                              { value: "existing", label: "使用已有分支" },
                              { value: "new", label: "新分支与 worktree" },
                            ]}
                          />
                        </Field>
                        <Input
                          aria-label={
                            item.newWorktree ? "基准分支" : "工作分支"
                          }
                          value={
                            item.newWorktree
                              ? item.baseBranch || ""
                              : item.branch || ""
                          }
                          onChange={(e) =>
                            update({
                              extraWorkspaces: f.extraWorkspaces.map(
                                (v: Data, j: number) =>
                                  j === i
                                    ? {
                                        ...v,
                                        [item.newWorktree
                                          ? "baseBranch"
                                          : "branch"]: e.target.value,
                                      }
                                    : v,
                              ),
                            })
                          }
                        />
                      </FieldGroup>
                    </CardContent>
                    <CardFooter>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          update({
                            extraWorkspaces: f.extraWorkspaces.filter(
                              (_: Data, j: number) => j !== i,
                            ),
                          })
                        }
                      >
                        移除
                      </Button>
                    </CardFooter>
                  </Card>
                ))}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    update({
                      extraWorkspaces: [
                        ...f.extraWorkspaces,
                        { path: "", newWorktree: false, branch: "" },
                      ],
                    })
                  }
                >
                  <Plus data-icon="inline-start" />
                  添加 workspace
                </Button>
              </FieldGroup>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      )}
      <Button
        id="apply"
        disabled={s.busy.apply || !model.ready()}
        onClick={() => model.configure()}
      >
        <BusyLabel busy={s.busy.apply}>
          {f.mode === "shared" ? "保存共用会话" : s.creating ? "创建项目" : c.session ? "重新创建会话" : "创建会话"}
        </BusyLabel>
      </Button>

    </FieldGroup>
  );
}
function ExecutionOptions({ s }: { s: Data }) {
  const f = s.form, catalog = s.executionOptions;
  const selected = catalog.models.find((item: Data) => item.model === (f.model || catalog.defaultModel));
  const efforts = selected?.supportedReasoningEfforts || [];
  const fallback = f.mode === "inherit" ? "沿用来源" : "Codex 默认";
  const modelChoices = catalog.models.map((item: Data) => ({ value: item.model, label: item.displayName }));
  if (f.model && !modelChoices.some((item: Data) => item.value === f.model)) modelChoices.push({ value: f.model, label: f.model });
  return <FieldSet>
    <FieldLegend variant="label" className="flex items-center justify-between gap-2">
      模型设置
      <IconButton label="刷新模型列表" icon={RefreshCw} busy={s.busy.models} disabled={!s.health.modelSelection} onClick={() => model.loadModels()} />
    </FieldLegend>
    <FieldGroup className="grid grid-cols-2 gap-3">
      <Field>
        <FieldLabel htmlFor="execution-model">模型</FieldLabel>
        <Choice id="execution-model" label="模型" value={f.model || "__default__"} disabled={!s.health.modelSelection || s.busy.models}
          onChange={value => model.editForm({ model: value === "__default__" ? "" : value })}
          options={[{ value: "__default__", label: fallback }, ...modelChoices]} />
      </Field>
      <Field>
        <FieldLabel htmlFor="reasoning-effort">思考强度 · effort</FieldLabel>
        <Choice id="reasoning-effort" label="思考强度 effort" value={f.reasoningEffort || "__default__"} disabled={!s.health.modelSelection || s.busy.models}
          onChange={value => model.editForm({ reasoningEffort: value === "__default__" ? "" : value })}
          options={[{ value: "__default__", label: f.model ? "模型默认" : fallback }, ...efforts.map((item: Data) => ({ value: item.reasoningEffort, label: item.reasoningEffort }))]} />
      </Field>
    </FieldGroup>
    {!s.health.modelSelection && <FieldDescription>模型选择需要 MCP 0.13.0 或更新版本。</FieldDescription>}
  </FieldSet>;
}
function Preferences({
  s,
  themeColor,
  setThemeColor,
}: {
  s: Data;
  themeColor: string;
  setThemeColor: (v: string) => void;
}) {
  const [port, setPort] = useState(String(s.port));
  useEffect(() => setPort(String(s.port)), [s.port]);
  return (
    <FieldGroup>
      <Row label="荧光主题" id="theme-select">
        <span className="theme-dot" />
        <div className="w-32">
          <Choice
            id="theme-select"
            label="荧光主题"
            value={themeColor}
            options={pageNoteTheme.PRESETS.map((p) => ({
              value: p.color,
              label: p.name,
            }))}
            onChange={(v) => {
              void model.run("theme", async () => {
                await api.storage.sync.set({ accentColor: v });
                setThemeColor(v);
              });
            }}
          />
        </div>
      </Row>
      <Row label="标注栏位置" id="dock">
        <div className="w-32">
          <Choice
            id="dock"
            label="标注栏位置"
            value={s.dock}
            options={[
              { value: "tr", label: "右上" },
              { value: "tl", label: "左上" },
              { value: "br", label: "右下" },
              { value: "bl", label: "左下" },
            ]}
            onChange={(v) => model.setDock(v)}
          />
        </div>
      </Row>
      <Row label="键盘快捷键">
        <Button
          id="shortcuts"
          variant="link"
          size="sm"
          onClick={() => model.shortcuts()}
        >
          配置
        </Button>
      </Row>
      <Separator />
      <Row label="MCP 端口" id="port">
        <Input
          id="port"
          className="w-24"
          type="number"
          min={1024}
          max={65535}
          value={port}
          onChange={(e) => setPort(e.target.value)}
          onBlur={() => {
            if (Number(port) !== s.port) void model.setPort(port);
          }}
        />
        <IconButton
          id="refresh-connection"
          label="刷新连接"
          icon={RefreshCw}
          busy={s.busy.connection}
          onClick={() => model.run("connection", model.refresh)}
        />
        {s.health.disconnectMcp && (
          <IconButton
            id="disconnect-mcp"
            label="断开全部项目的 MCP"
            icon={Power}
            busy={s.busy.connection}
            onClick={() => model.disconnect()}
          />
        )}
      </Row>
      {!s.health.ok && (
        <p className="text-xs text-muted-foreground">
          请在 agent 中连接 Page Note，再刷新。
        </p>
      )}
    </FieldGroup>
  );
}
function ProjectManager({
  open,
  onOpenChange,
  s,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  s: Data;
}) {
  const [target, setTarget] = useState<Data | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const busy =
    s.busy.manager || s.busy.inspect || s.busy.manage || s.busy.delete || s.busy.rename;
  const inspect = async (projectId: string) => {
    const value = await model.inspectProject(projectId);
    if (!value) return;
    const v = value as Data,
      m = v.management || {
        running: (v.workers || []).filter((w: Data) => w.state === "running")
          .length,
      };
    const needsStop =
      (!v.project.paused && (m.running || m.creating)) ||
      v.project.stopError ||
      m.stopping;
    setTarget({
      projectId, workspacePath: v.project.workspacePath, name: v.project.name,
      shared: v.sessions?.some((session: Data) => session.mode === "shared"),
      phase: needsStop ? "stop" : "delete",
      management: m,
    });
  };
  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!busy) onOpenChange(v);
        }}
      >
        <DialogContent className="max-h-[calc(100vh-24px)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>项目管理</DialogTitle>
            <DialogDescription>
              按项目查看工作会话、恢复或删除项目。
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end">
            <IconButton
              label="刷新项目"
              icon={RefreshCw}
              busy={s.busy.manager}
              onClick={() => model.loadManagement()}
            />
          </div>
          {s.error && s.message && !target && <Alert variant="destructive"><AlertDescription>{s.message}</AlertDescription></Alert>}
          <div className="flex flex-col gap-3">
            {s.managedProjects.map((value: Data) => {
              const p = value.project,
                m = value.management || {
                  running: (value.workers || []).filter(
                    (w: Data) => w.state === "running",
                  ).length,
                };
              return (
                <Card key={p.id}>
                  <CardHeader>
                    {renaming && renaming.id === p.id ? <form onSubmit={event => {
                      event.preventDefault();
                      void model.renameProject(p.id, renaming.name).then(result => { if (result) setRenaming(null); });
                    }}>
                      <Field>
                        <FieldLabel className="sr-only" htmlFor="rename-project-name">项目名称</FieldLabel>
                        <Input id="rename-project-name" autoFocus value={renaming.name} onChange={event => setRenaming({ id: p.id, name: event.target.value })} disabled={busy} />
                        <div className="flex items-center gap-2">
                          <Button type="submit" size="sm" disabled={busy || !renaming.name.trim()}><BusyLabel busy={s.busy.rename}>保存名称</BusyLabel></Button>
                          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setRenaming(null)}>取消</Button>
                        </div>
                      </Field>
                    </form> : <CardTitle>{p.name}</CardTitle>}
                    <CardDescription>
                      <code>{p.workspacePath}</code>
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Badge
                      variant="secondary"
                      data-note-state={
                        p.paused ? "stopped" : value.session?.mode === "shared" ? "shared" : m.running ? "running" : "idle"
                      }
                    >
                      {p.stopError
                        ? "停止未完成"
                        : p.paused
                          ? "已停止"
                          : m.running
                            ? m.running + " 个 worker 工作中"
                            : m.creating
                              ? "正在创建会话"
                              : value.session?.mode === "shared" ? "共用会话" : "空闲"}
                    </Badge>
                  </CardContent>
                  <CardContent>
                    图片占用：{((m.imageUsage?.bytes || 0) / 1024 / 1024).toFixed(1)} MB / 500 MB
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setTarget({ projectId: p.id, workspacePath: p.workspacePath, name: p.name, phase: "clean" }); }}>清理已完成图片</Button>
                  </CardContent>
                  <CardFooter className="gap-2">
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => { model.patch({ message: "", error: false }); setRenaming({ id: p.id, name: p.name }); }}>重命名</Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        void model.selectProject(p.id);
                        onOpenChange(false);
                      }}
                    >
                      切换
                    </Button>
                    {p.paused && !p.stopError && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          model.manageProject(p.id, "resume")
                        }
                      >
                        恢复
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={busy}
                      onClick={() => inspect(p.id)}
                    >
                      删除
                    </Button>
                  </CardFooter>
                </Card>
              );
            })}
            {!s.managedProjects.length && <Blank title="暂无项目" />}
          </div>
          {s.error && s.message && !target && (
            <Alert variant="destructive">
              <AlertDescription>{s.message}</AlertDescription>
            </Alert>
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={!!target}
        onOpenChange={(v) => {
          if (!busy && !v) setTarget(null);
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {target?.phase === "stop"
                ? "停止该项目的 worker？"
                : target?.phase === "clean" ? "清理已完成图片？" : "删除这个项目？"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {target?.phase === "stop"
                ? "暂停派发，停止并释放该项目的工作会话。之后还会单独确认是否删除项目。"
                : target?.phase === "clean" ? "删除该项目已完成标注的图片附件，历史会话中的图片路径将失效。" : target?.shared
                  ? "移除项目配置、页面绑定和图片附件。保留代码、会话及标注文字；仍有图片任务入队时暂不能删除。"
                  : "移除项目配置、页面绑定和图片附件，保留代码目录、Codex会话和标注文字。历史会话的图片路径将失效。"}
            </AlertDialogDescription>
            <code>{target?.workspacePath}</code>
            {target?.phase === "delete" && <p>将释放 {((target?.management?.imageUsage?.bytes || 0) / 1024 / 1024).toFixed(1)} MB 图片空间</p>}
          </AlertDialogHeader>
          {s.error && s.message && (
            <Alert variant="destructive">
              <AlertDescription>{s.message}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                if (!target) return;
                if (target.phase === "stop") {
                  void model
                    .manageProject(target.projectId, "stop")
                    .then((value) => {
                      if (value) {
                        model.patch({ message: "", error: false });
                        setTarget({ ...target, phase: "delete" });
                      }
                    });
                } else if (target.phase === "clean") {
                  void model.manageProject(target.projectId, "clean_images").then(value => { if (value) setTarget(null); });
                } else {
                  void model.deleteProject(target.projectId).then((ok) => {
                    if (ok) {
                      setTarget(null);
                      void model.loadManagement();
                    }
                  });
                }
              }}
            >
              <BusyLabel busy={busy}>
                {target?.phase === "stop" ? "停止 worker 并继续" : target?.phase === "clean" ? "清理图片" : "删除项目"}
              </BusyLabel>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function App() {
  const s = useSyncExternalStore(model.subscribe, model.getSnapshot) as Data;
  const [themeColor, setThemeColor] = useState(pageNoteTheme.DEFAULT_ACCENT);
  const [managing, setManaging] = useState(false);
  useEffect(() => {
    pageNoteTheme.watch(
      document.documentElement,
      (colors) => {
        setThemeColor(colors.accent);
        document.documentElement.style.setProperty("--primary", colors.accent);
        document.documentElement.style.setProperty(
          "--primary-foreground",
          colors.ink,
        );
        document.documentElement.style.setProperty("--ring", colors.accent);
        document.documentElement.style.setProperty("--accent", "#2e343e");
      },
      api,
    );
    void model.boot();
    const timer = setInterval(() => {
      if (!document.hidden) void model.poll();
    }, 2000);
    return () => clearInterval(timer);
  }, []);
  const ready = model.ready(),
    project = s.context.project,
    locked = s.busy.project || s.busy.delete || s.busy.apply;
  const pending = s.notes.filter((n: Data) =>
    !n.deletedAt && ["pending", "waiting"].includes(n.status),
  ).length;
  const workers = s.context.workers || [];
  const enabled = workers.filter((x: Data) => x.enabled);
  const summary = [
    ["shared", "共用会话"],
    ["running", "处理中"],
    ["idle", "空闲"],
    ["waiting", "等待回复"],
    ["failed", "失败"],
    ["attention", "需检查"],
    ["interrupted", "已中断"],
    ["stopped", "已停止"],
    ["stopping", "正在停止"],
  ]
    .map(([value, label]) => {
      const n = enabled.filter((x: Data) => x.state === value).length;
      return n ? n + " " + label : "";
    })
    .filter(Boolean)
    .concat(s.context.queue ? [s.context.queue + " 待分配"] : [])
    .join(" · ");
  const projectOptions = s.projects.map((p: Data) => ({ value: p.id, label: p.name }));
  return (
    <TooltipProvider delayDuration={250}>
      <div className="popup-shell">
        <main id="popup-content">
          {isPreview && (
            <Alert className="mb-3">
              <AlertTitle>Page Note 开发预览 · 样例数据</AlertTitle>
              <AlertDescription>
                用浏览器工具栏中的 Page
                Note，选择本项目后标注这里。预览操作不会改变真实任务。
              </AlertDescription>
            </Alert>
          )}
          <header className="flex items-center gap-2 pb-3">
            <div className="min-w-0 flex-1">
              <Choice
                id="project"
                label="当前项目"
                placeholder={s.creating ? "新增项目" : "选择项目"}
                value={project?.id || ""}
                options={projectOptions}
                disabled={!ready || locked}
                onChange={(v) => model.selectProject(v)}
              />
            </div>
            <IconButton
              id="new-project"
              label="新增项目"
              icon={Plus}
              disabled={!ready || locked || s.creating}
              onClick={() => model.newProject()}
            />
            <IconButton
              id="project-manager"
              label="项目管理"
              icon={FolderCog}
              onClick={() => {
                model.patch({ message: "", error: false });
                setManaging(true);
                void model.loadManagement();
              }}
            />
          </header>
          {ready && project && !s.creating && (
            <div className="flex gap-2 mb-2"><Button
              id="pick"
              className="flex-1"
              disabled={s.busy.pick || locked || project.paused}
              onClick={() => model.pick()}
            >
              <ArrowUpRight data-icon="inline-start" />
              标注页面{s.shortcut ? " · " + s.shortcut : ""}
            </Button><Button variant="outline" disabled={s.busy.pick || locked || project.paused} onClick={() => model.pick("imageNote")}>图片意见</Button></div>
          )}
          <Accordion
            type="multiple"
            value={s.sections}
            onValueChange={(sections) => {
              model.patch({ sections });
              if (sections.includes("notes") && !s.sections.includes("notes"))
                void model.run("notes", model.refreshNotes);
            }}
          >
            {ready && project && !s.creating && (
              <>
                <AccordionItem value="notes">
                  <AccordionTrigger id="notes-button">
                    <span className="flex items-center gap-2">
                      标注列表
                      <Badge variant="secondary" id="note-count">
                        {pending}
                      </Badge>
                    </span>
                  </AccordionTrigger>
                  <AccordionContent
                    forceMount
                    hidden={!s.sections.includes("notes")}
                  >
                    <Notes s={s} />
                  </AccordionContent>
                </AccordionItem>
                <AccordionItem value="runtime">
                  <AccordionTrigger id="runtime-trigger">
                    <span>运行状态</span>
                    <span className="ml-auto text-xs text-muted-foreground truncate">
                      {summary}
                    </span>
                  </AccordionTrigger>
                  <AccordionContent
                    forceMount
                    hidden={!s.sections.includes("runtime")}
                  >
                    <Runtime s={s} />
                  </AccordionContent>
                </AccordionItem>
              </>
            )}
            {ready && (project || s.creating) && (
              <AccordionItem value="session">
                <AccordionTrigger id="session-trigger">
                  {s.creating ? "新增项目" : "会话设置"}
                </AccordionTrigger>
                <AccordionContent
                  forceMount
                  hidden={!s.sections.includes("session")}
                >
                  <Session s={s} />
                </AccordionContent>
              </AccordionItem>
            )}
            <AccordionItem value="preferences">
              <AccordionTrigger id="preferences-trigger">
                <span>偏好设置</span>

              </AccordionTrigger>
              <AccordionContent
                forceMount
                hidden={!s.sections.includes("preferences")}
              >
                <Preferences
                  s={s}
                  themeColor={themeColor}
                  setThemeColor={setThemeColor}
                />
              </AccordionContent>
            </AccordionItem>
          </Accordion>
          {!s.initialized && <Blank title="正在读取项目…" />}
          {s.initialized && ready && !project && !s.creating && (
            <Blank
              title="选择或新增项目"
              description="从顶部选择已有项目，或点击加号。"
            />
          )}
        </main>
        {s.message && !managing && (
          <Alert variant={s.error ? "destructive" : "default"} id="hint">
            <AlertDescription role="status">{s.message}</AlertDescription>
          </Alert>
        )}
        <footer id="connection-footer">
          <span className="flex items-center gap-2">                <span
                  id="status"
                  className="connection-dot"
                  data-connected={!!s.health.ok}
                  role="status"
                  aria-label={s.health.ok ? "已连接" : "未连接"}
                />连接信息</span>
          <code id="mcp-runtime">
            {s.health.ok
              ? "MCP " +
                (s.health.version || "旧版本") +
                " · PID " +
                s.health.pid
              : "未连接"}
          </code>
        </footer>
      </div>
      <ProjectManager open={managing} onOpenChange={setManaging} s={s} />
    </TooltipProvider>
  );
}
