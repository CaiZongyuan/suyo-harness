import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { AuthFilesystemReadScope } from "@t3tools/contracts/auth";
import type { ThreadId, EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ArtifactLibrary } from "@t3tools/contracts/environmentHttp";
import * as Schema from "effect/Schema";
import { useGT, T, Var } from "gt-react";
import { LibraryIcon, ExternalLinkIcon, MessageSquareTextIcon, RefreshCwIcon } from "lucide-react";
import { useRef, useState } from "react";
import { openUrlInPreview } from "~/browser/openFileInPreview";
import { usePreviewAvailable } from "~/browser/previewRuntime";
import { requestConfirmDialog } from "~/confirmDialog";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { orchestrationEnvironment } from "~/state/orchestration";
import { previewEnvironment } from "~/state/preview";
import { useEnvironmentScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";

type Item = ArtifactLibrary["items"][number];
interface Props {
  threadRef: ScopedThreadRef;
  onSend: (text: string) => Promise<void>;
  onThread: (threadId: ThreadId, environmentId: EnvironmentId) => unknown;
}

export function ArtifactLibraryButton({ threadRef, onSend, onThread }: Props) {
  const gt = useGT();
  const { environmentId, threadId } = threadRef;
  const canRead = useEnvironmentScope(environmentId, AuthFilesystemReadScope);
  const previewAvailable = usePreviewAvailable(environmentId);
  const load = useAtomCommand(orchestrationEnvironment.artifactLibrary, { reportFailure: false });
  const preview = useAtomCommand(previewEnvironment.open, { reportFailure: false });
  const [open, setOpen] = useState(false);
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
  if (!canRead) return null;
  const refresh = async () => {
    const request = ++generation.current;
    setBusy(true);
    setError("");
    const result = await load({ environmentId, input: { threadId } });
    if (request !== generation.current) return;
    setBusy(false);
    if (result._tag === "Success") setLibrary(result.value);
    else {
      setLibrary(null);
      setError(gt`Could not load artifacts from this environment.`);
    }
  };
  const launch = async (item: Item) => {
    if (!library?.port || !previewAvailable || busy) return;
    setBusy(true);
    setError("");
    const result = await openUrlInPreview({
      threadRef,
      url: `http://127.0.0.1:${library.port}/a/${item.id}`,
      openPreview: preview,
    });
    if (result._tag === "Success") {
      setLast(item.id);
      setOpen(false);
    } else setError(gt`Could not open the editor in this environment. Refresh and retry.`);
    setBusy(false);
  };
  const feedback = async (item: Item) => {
    if (item.threadId !== threadId || busy) return;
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
      setOpen(false);
    } catch {
      setError(gt`Could not send the request to this thread.`);
    } finally {
      setBusy(false);
    }
  };
  const rows = library?.items.filter((item) => project || item.threadId === threadId) ?? [];
  return (
    <Popover
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (value) void refresh();
      }}
    >
      <PopoverTrigger
        render={
          <Button size="icon-sm" variant="ghost" aria-label={gt`Artifacts`} title={gt`Artifacts`} />
        }
      >
        <LibraryIcon />
      </PopoverTrigger>
      <PopoverPopup width="lg" align="end">
        <div className="flex items-center justify-between gap-2">
          <PopoverTitle>
            <T>Artifacts</T>
          </PopoverTitle>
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
        <div className="mt-2 flex gap-2">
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
        <div className="mt-3 max-h-[55dvh] overflow-auto text-sm" aria-busy={busy}>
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
            <p>
              <T>No artifacts here yet.</T>
            </p>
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
                      setOpen(false);
                      onThread(item.threadId, environmentId);
                    }}
                  >
                    <T>
                      Return to <Var>{item.threadTitle.slice(0, 22)}</Var>
                    </T>
                  </Button>
                ) : null}
              </div>
              {item.threadId === threadId ? (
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
                disabled={busy || !previewAvailable}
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
      </PopoverPopup>
    </Popover>
  );
}
