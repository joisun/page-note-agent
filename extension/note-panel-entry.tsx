import React, { useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import {
  MessageSquare,
  Trash2,
  CornerDownLeft,
  LocateFixed,
  Images,
  Send,
  RotateCcw,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import styles from "../popup/src/styles.css?inline";
import panelStyles from "./note-panel.css?inline";
import { conversationView } from "./note-panel-model";
export { attachPanelLayout } from "./note-panel-layout";

type Message = {
  key: string;
  by: string;
  name?: string;
  kind?: string;
  text?: string;
  at?: string;
};
type Note = {
  id: string;
  number: number;
  comment: string;
  status: string;
  resolvedBy?: string;
  resolvedAt?: string;
  resolution?: string;
  thread?: Message[];
  executionStatus?: string;
  executionError?: string;
  executionResult?: { text: string; turnId: string; at: string };
  canRefreshResult?: boolean;
  sessionId?: string;
  attachments?: unknown[];
  after?: { at: string; screenshot?: unknown };
  selector?: string;
  kind?: string;
};
type Actions = {
  answer: (id: string) => HTMLElement;
  beforeAfter: (note: Note) => HTMLElement;
  remove: (id: string) => Promise<unknown>;
  retry: (id: string) => Promise<unknown>;
  refreshResult: (id: string) => Promise<unknown>;
  sendDrafts: () => Promise<unknown>;
  clearDone: () => Promise<unknown>;
  reveal: (id: string) => void;
  images: (id: string) => Promise<{ base64: string }[]>;
  error: (message: string) => void;
};
const labels: Record<string, string> = {
  draft: "草稿",
  waiting: "等待回复",
  resolved: "已完成",
  pending: "待处理",
  running: "处理中",
  queued: "等待处理",
  submitted: "已入队",
  sending: "正在入队",
  delivery_unknown: "投递待确认",
  failed: "处理失败",
  interrupted: "已中断",
  attention: "需要检查",
};
function NativeSlot({ element }: { element: HTMLElement }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    ref.current?.replaceChildren(element);
    return () => element.remove();
  }, [element]);
  return <div ref={ref} className="native-slot" />;
}
function MessageBubble({ message }: { message: Message }) {
  const date = message.at ? new Date(message.at) : null;
  return (
    <div
      className={
        "message " + (message.by === "you" ? "message-user" : "message-agent")
      }
    >
      <div className="message-meta">
        <span>{message.by === "you" ? "你" : message.name || "agent"}</span>
        {date && !Number.isNaN(date.getTime()) && (
          <time dateTime={message.at} title={date.toLocaleString("zh-CN")}>
            {date.toLocaleTimeString("zh-CN", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </time>
        )}
      </div>
      <div className="message-text">{message.text || "已标记完成"}</div>
    </div>
  );
}
function NoteCard({
  note,
  actions,
  form,
  replyOpen,
  openReply,
}: {
  note: Note;
  actions: Actions;
  form?: HTMLElement;
  replyOpen: boolean;
  openReply: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [images, setImages] = useState<{ base64: string }[] | null>(null);
  const { history, recent } = conversationView(note) as {
    history: Message[];
    recent: Message[];
  };
  const done = note.status === "resolved";
  const perform = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (error) {
      actions.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const afterKey = note.after?.at;
  const comparison = useRef<{ key: string; element: HTMLElement } | null>(null);
  if (
    afterKey &&
    note.after?.screenshot &&
    comparison.current?.key !== afterKey
  )
    comparison.current = { key: afterKey, element: actions.beforeAfter(note) };
  return (
    <Card
      className="note-card"
      data-note-id={note.id}
      tabIndex={-1}
      aria-label={`标注 ${note.number}：${note.comment}`}
    >
      <div className="note-heading">
        <Badge
          variant="secondary"
          className={
            "note-status " +
            (done ? "is-done" : note.status === "waiting" ? "is-waiting" : "")
          }
        >
          {labels[done ? "resolved" : note.executionStatus || note.status] ||
            "待处理"}
        </Badge>
        <span className="note-number">#{note.number}</span>
        <Button
          variant="ghost"
          size="icon"
          className="mini-button delete-note"
          aria-label={`移除标注 ${note.number}`}
          disabled={busy}
          onClick={() => perform(() => actions.remove(note.id))}
        >
          <Trash2 />
        </Button>
      </div>
      <p className="note-comment">{note.comment}</p>
      {note.executionError && (
        <p className="note-error">{note.executionError}</p>
      )}
      {history.length > 0 && (
        <Accordion type="single" collapsible className="conversation-history">
          <AccordionItem value="history">
            <AccordionTrigger>
              之前的讨论{" "}
              <span className="history-count">{history.length} 条</span>
            </AccordionTrigger>
            <AccordionContent>
              <div className="message-stack">
                {history.map((message) => (
                  <MessageBubble key={message.key} message={message} />
                ))}
              </div>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      )}
      <div className="message-stack latest-reply">
        {recent.map((message) => (
          <MessageBubble key={message.key} message={message} />
        ))}
        {done && !recent.length && (
          <p className="note-muted">已标记完成，未附说明</p>
        )}
      </div>
      {comparison.current && (
        <NativeSlot element={comparison.current.element} />
      )}
      {images && (
        <div className="note-gallery">
          {images.map(
            (image, index) =>
              /^[A-Za-z0-9+/=]+$/.test(image.base64) && (
                <div key={index}>
                  <img
                    src={"data:image/png;base64," + image.base64}
                    alt={`问题附图 ${index + 1}`}
                  />
                </div>
              ),
          )}
        </div>
      )}
      <div className="note-actions">
        {!done && note.kind !== "image" && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => actions.reveal(note.id)}
          >
            <LocateFixed />
            定位
          </Button>
        )}
        {!!note.attachments?.length && !images && (
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() =>
              perform(async () => setImages(await actions.images(note.id)))
            }
          >
            <Images />
            附图 {note.attachments.length}
          </Button>
        )}
        {["failed", "interrupted", "attention"].includes(
          note.executionStatus || "",
        ) &&
          !done && (
            <>
              {note.canRefreshResult && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => perform(() => actions.refreshResult(note.id))}
                >
                  读取会话结果
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                title="在原会话继续执行，保留已有改动"
                onClick={() => perform(() => actions.retry(note.id))}
              >
                <RotateCcw />
                继续处理
              </Button>
            </>
          )}
        {!replyOpen && (
          <Button
            variant="ghost"
            size="sm"
            className="reply-note"
            onClick={openReply}
          >
            <CornerDownLeft />
            {done ? "继续讨论" : "补充说明"}
          </Button>
        )}
      </div>
      {replyOpen && form && <NativeSlot element={form} />}
    </Card>
  );
}
export function mount(container: HTMLElement, actions: Actions) {
  const shadow = container.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = styles + "\n" + panelStyles;
  const app = document.createElement("div");
  app.className = "panel-app dark";
  shadow.append(style, app);
  const root = createRoot(app);
  let current: Note[] = [],
    setReply: React.Dispatch<React.SetStateAction<Set<string>>> | undefined;
  const forms = new Map<string, HTMLElement>();
  function form(id: string) {
    if (!forms.has(id)) forms.set(id, actions.answer(id));
    return forms.get(id)!;
  }
  function App({ notes }: { notes: Note[] }) {
    const [replies, updateReplies] = useState(new Set<string>());
    setReply = updateReplies;
    const [busy, setBusy] = useState(false);
    const drafts = notes.filter((note) => note.status === "draft").length;
    const completed = notes.filter((note) => note.status === "resolved").length;
    const run = async (fn: () => Promise<unknown>) => {
      setBusy(true);
      try {
        await fn();
      } catch (error) {
        actions.error((error as Error).message);
      } finally {
        setBusy(false);
      }
    };
    return (
      <>
        <div className="panel-summary">
          <span>
            <MessageSquare size={14} />
            {notes.length} 条标注
            {completed > 0 && (
              <span className="note-muted">· {completed} 已完成</span>
            )}
          </span>
          {completed > 0 && (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => run(actions.clearDone)}
            >
              清理已完成
            </Button>
          )}
        </div>
        {drafts > 0 && (
          <div className="draft-summary">
            <span>{drafts} 条草稿未发送</span>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => run(actions.sendDrafts)}
            >
              <Send />
              发送草稿
            </Button>
          </div>
        )}
        {!notes.length && (
          <div className="panel-empty">
            <MessageSquare />
            <p>这个页面还没有标注</p>
            <span>选中页面元素，或截图描述问题</span>
          </div>
        )}
        {notes.map((note) => {
          const opened = replies.has(note.id) || note.status === "waiting";
          return (
            <NoteCard
              key={note.id}
              note={note}
              actions={actions}
              form={opened ? form(note.id) : undefined}
              replyOpen={opened}
              openReply={() => {
                updateReplies((old) => new Set(old).add(note.id));
                requestAnimationFrame(() =>
                  form(note.id).querySelector("textarea")?.focus(),
                );
              }}
            />
          );
        })}
      </>
    );
  }
  const draw = () => flushSync(() => root.render(<App notes={current} />));
  return {
    update(notes: Note[]) {
      current = notes;
      for (const id of forms.keys())
        if (!notes.some((note) => note.id === id)) forms.delete(id);
      draw();
    },
    focus(id: string) {
      const item = [
        ...shadow.querySelectorAll<HTMLElement>("[data-note-id]"),
      ].find((node) => node.dataset.noteId === id);
      item?.scrollIntoView({ block: "nearest" });
      item?.focus({ preventScroll: true });
    },
    openReply(id: string) {
      flushSync(() => setReply?.((old) => new Set(old).add(id)));
      form(id).querySelector("textarea")?.focus();
    },
    sent(id: string) {
      forms.delete(id);
      flushSync(() =>
        setReply?.((old) => {
          const next = new Set(old);
          next.delete(id);
          return next;
        }),
      );
    },
  };
}
