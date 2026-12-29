import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { researchNotes } from "@t3tools/client-runtime/state/suyo-research";
import { AuthFilesystemReadScope } from "@t3tools/contracts/auth";
import type { ThreadId, EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ArtifactLibrary } from "@t3tools/contracts/environmentHttp";
import * as Schema from "effect/Schema";
import { useGT, T, Var } from "gt-react";
import {
  LibraryIcon,
  ListChecksIcon,
  FileTextIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  MessageSquareTextIcon,
  RefreshCwIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { openUrlInPreview } from "~/browser/openFileInPreview";
import { usePreviewAvailable } from "~/browser/previewRuntime";
import { requestConfirmDialog } from "~/confirmDialog";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { orchestrationEnvironment } from "~/state/orchestration";
import { previewEnvironment } from "~/state/preview";
import { useEnvironmentScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { useRightPanelStore } from "~/rightPanelStore";
import { useStableCallback } from "~/hooks/useStableCallback";
import { useThreadProjection } from "~/state/entities";
import ChatMarkdown from "../ChatMarkdown";

type Item = ArtifactLibrary["items"][number];
const editorName = "Open Artifacts";
interface Props {
  threadRef: ScopedThreadRef;
  canOperate: boolean;
  onSend: (text: string) => Promise<void>;
  onThread: (threadId: ThreadId, environmentId: EnvironmentId) => unknown;
}

export function ArtifactLibraryButton({
  threadRef,
  canOperate,
}: Pick<Props, "threadRef" | "canOperate">) {
  const gt = useGT();
  const canRead = useEnvironmentScope(threadRef.environmentId, AuthFilesystemReadScope);
  const open = useRightPanelStore((store) => store.open);
  return (
    <div className="flex shrink-0 items-center gap-1 [-webkit-app-region:no-drag]">
      {canRead && canOperate && (
        <Button
          size="sm"
          variant="ghost"
          aria-label={gt`Artifacts`}
          title={gt`Artifacts`}
          onClick={() => open(threadRef, "artifacts")}
        >
          <LibraryIcon />
          <span className="hidden lg:inline">
            <T>Artifacts</T>
          </span>
        </Button>
      )}
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={gt`Task progress`}
        title={gt`Task progress`}
        onClick={() => open(threadRef, "progress")}
      >
        <ListChecksIcon />
      </Button>
    </div>
  );
}

function AnswerIndex({
  threadRef,
  term,
  cwd,
}: {
  threadRef: ScopedThreadRef;
  term: string;
  cwd: string | undefined;
}) {
  const gt = useGT();
  const projection = useThreadProjection(threadRef)?.projection;
  const [selected, setSelected] = useState<string | null>(null);
  const [count, setCount] = useState(20);
  if (!projection) return null;
  const notes = researchNotes(projection).filter(
    (note) => !term || note.text.toLowerCase().includes(term),
  );
  if (!notes.length) return null;
  return (
    <section data-research-notes="" className="mb-5">
      <h3 className="mb-2 text-xs font-medium text-muted-foreground">
        <T>Research notes</T>
      </h3>
      <div className="space-y-2">
        {notes.slice(0, count).map((note) => {
          const expanded = note.messageId === selected;
          return (
            <div className="rounded-xl border bg-card" key={note.messageId}>
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setSelected(expanded ? null : note.messageId)}
                className="flex w-full cursor-pointer items-center gap-3 rounded-xl p-3 text-start hover:bg-muted/60"
              >
                <FileTextIcon className="size-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-muted-foreground">{gt`Turn ${{ number: note.ordinal }}`}</span>
                  <span className="block truncate font-medium" dir="auto">
                    {
                      note.text
                        .trimStart()
                        .replace(/^#{1,6}\s+/, "")
                        .split("\n", 1)[0]
                    }
                  </span>
                </span>
                <ChevronRightIcon className={expanded ? "size-4 rotate-90" : "size-4"} />
              </button>
              {expanded && (
                <div
                  data-study-source={note.messageId}
                  data-assistant-citation-thread={threadRef.threadId}
                  data-assistant-citation-environment={threadRef.environmentId}
                  className="min-w-0 overflow-x-auto border-t p-3"
                >
                  <ChatMarkdown
                    text={note.text}
                    threadRef={threadRef}
                    environmentId={threadRef.environmentId}
                    cwd={cwd}
                  />
                </div>
              )}
            </div>
          );
        })}
        {count < notes.length && (
          <Button variant="outline" size="sm" onClick={() => setCount(count + 20)}>
            <T>Show more</T>
          </Button>
        )}
      </div>
    </section>
  );
}

export function ArtifactLibraryPanel({
  threadRef,
  onSend,
  onThread,
  canOperate,
  cwd,
}: Props & { cwd: string | undefined }) {
  const gt = useGT();
  const { environmentId, threadId } = threadRef;
  const canRead = useEnvironmentScope(environmentId, AuthFilesystemReadScope);
  const previewAvailable = usePreviewAvailable(environmentId);
  const load = useAtomCommand(orchestrationEnvironment.artifactLibrary, { reportFailure: false });
  const preview = useAtomCommand(previewEnvironment.open, { reportFailure: false });
  const [query, setQuery] = useState("");
  const [project, setProject] = useState(false);
  const [library, setLibrary] = useState<ArtifactLibrary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [last, setLast] = useLocalStorage(
    `suyo.artifact.${scopedThreadKey(threadRef)}`,
    "",
    Schema.String,
  );
  const generation = useRef(0);
  const refresh = useStableCallback(async (signal?: AbortSignal) => {
    const request = ++generation.current;
    setBusy(true);
    setError("");
    const result = await load(
      { environmentId, input: { threadId } },
      signal ? { signal } : undefined,
    );
    if (request !== generation.current) return;
    setBusy(false);
    if (result._tag === "Success") setLibrary(result.value);
    else {
      setLibrary(null);
      setError(gt`Could not load artifacts from this environment.`);
    }
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the mounted panel owns the environment request, including cancellation on thread changes
  useEffect(() => {
    if (!canRead || !canOperate) return;
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => {
      generation.current++;
      controller.abort();
    };
  }, [canRead, canOperate, refresh]);
  if (!canRead || !canOperate)
    return (
      <p className="p-4 text-sm text-muted-foreground">
        <T>File access is required to view artifacts.</T>
      </p>
    );
  const launch = async (item: Item) => {
    if (!library?.port || !canOperate || !previewAvailable || busy) return;
    setBusy(true);
    setError("");
    const result = await openUrlInPreview({
      threadRef,
      url: `http://127.0.0.1:${library.port}/a/${item.id}`,
      openPreview: preview,
    });
    if (result._tag === "Success") {
      setLast(item.id);
    } else setError(gt`Could not open the editor in this environment. Refresh and retry.`);
    setBusy(false);
  };
  const feedback = async (item: Item) => {
    if (!canOperate || item.threadId !== threadId || busy) return;
    const text = gt`Read the latest edits and comments on ${{ title: item.title }} and summarize them in this thread.`;
    if (!(await requestConfirmDialog(text))) return;
    setBusy(true);
    setError("");
    try {
      await onSend(
        JSON.stringify({
          type: "suyo.artifact.review",
          version: 1,
          url: `open-artifacts://artifact/${item.id}`,
          request:
            "Read current content and ArtifactComments, summarize changes and wait for confirmation before editing.",
        }),
      );
    } catch {
      setError(gt`Could not send the request to this thread.`);
    } finally {
      setBusy(false);
    }
  };
  const term = query.trim().toLowerCase();
  const rows =
    library?.items.filter(
      (item) =>
        (project || item.threadId === threadId) &&
        [item.title, item.kind, item.threadTitle].some((text) => text.toLowerCase().includes(term)),
    ) ?? [];
  return (
    <section className="flex h-full min-h-0 flex-col gap-3 p-4 text-sm" data-suyo-artifacts="">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">
          <T>Artifacts</T>
        </h2>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={busy}
          aria-label={gt`Refresh artifacts`}
          onClick={() => void refresh()}
        >
          <RefreshCwIcon />
        </Button>
      </div>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant={project ? "ghost" : "outline"}
          aria-pressed={!project}
          onClick={() => setProject(false)}
        >
          <T>Thread</T>
        </Button>
        <Button
          size="sm"
          variant={project ? "outline" : "ghost"}
          aria-pressed={project}
          onClick={() => setProject(true)}
        >
          <T>Project</T>
        </Button>
      </div>
      <Input
        type="search"
        placeholder={gt`Search artifacts`}
        aria-label={gt`Search artifacts`}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="min-h-0 flex-1 overflow-auto text-sm" aria-busy={busy}>
        {!project && <AnswerIndex threadRef={threadRef} term={term} cwd={cwd} />}
        <h3 className="mb-2 text-xs font-medium text-muted-foreground" translate="no">
          {editorName}
        </h3>
        {error ? (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        ) : null}
        {busy && !library ? (
          <p>
            <T>Loading artifacts…</T>
          </p>
        ) : null}
        {library && !library.available ? (
          <p>
            <T>Start Open Artifacts on this environment, then refresh.</T>
          </p>
        ) : null}
        {library?.available && !rows.length ? (
          <p>{term ? <T>No matching artifacts.</T> : <T>No artifacts here yet.</T>}</p>
        ) : null}
        {rows.length > 0 && !previewAvailable ? (
          <p>
            <T>Use Desktop or enable the environment browser to edit.</T>
          </p>
        ) : null}
        {rows.map((item) => (
          <div className="flex items-center gap-2 border-t py-3" key={item.id}>
            <div className="min-w-0 flex-1">
              <div className="line-clamp-2 wrap-anywhere font-medium">{item.title}</div>
              <div className="text-xs text-muted-foreground">
                {item.kind}
                {item.changed ? <T> · Edited</T> : null}
                {last === item.id ? <T> · Last opened</T> : null}
              </div>
              {item.threadId !== threadId ? (
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    onThread(item.threadId, environmentId);
                  }}
                >
                  <T>
                    Return to <Var>{item.threadTitle.slice(0, 22)}</Var>
                  </T>
                </Button>
              ) : null}
            </div>
            {canOperate && item.threadId === threadId ? (
              <Button
                size="icon-sm"
                variant="ghost"
                disabled={busy}
                aria-label={gt`Review edits and comments`}
                title={gt`Review edits and comments`}
                onClick={() => void feedback(item)}
              >
                <MessageSquareTextIcon />
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !canOperate || !previewAvailable || !library?.port}
              onClick={() => void launch(item)}
            >
              <ExternalLinkIcon />
              <T>Open</T>
            </Button>
          </div>
        ))}
        {library?.truncated ? (
          <p>
            <T>Showing recent artifacts only.</T>
          </p>
        ) : null}
      </div>
    </section>
  );
}
