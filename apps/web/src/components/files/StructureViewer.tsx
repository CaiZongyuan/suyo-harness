import {
  handleStructureAction,
  structurePosition,
  rememberStructure,
} from "@t3tools/client-runtime/structure-actions";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { projectEnvironment } from "~/state/projects";
import { useAtomCommand } from "~/state/use-atom-command";
import { structureDocument } from "@t3tools/client-runtime/structure-preview";
import { networkLabels } from "@t3tools/client-runtime/scientific-viewers";
import { useGT, useMessages } from "gt-react";
import { use, useEffect, useEffectEvent, useRef, useState } from "react";
import structureScript from "virtual:suyo-structure";
import { useComposerHandleContext } from "~/composerHandleContext";
import { useTheme } from "~/hooks/useTheme";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { dismissChatOverlaysIn } from "../chat/dismissChatOverlaysIn";
import { toastManager } from "../ui/toast";
import { PreviewPositionKey } from "./previewPosition";

export default function StructureViewer({
  contents,
  path,
  environmentId,
  cwd,
  canSave,
  onSaved,
}: {
  contents: string;
  path: string;
  environmentId: EnvironmentId;
  cwd: string;
  canSave: boolean;
  onSaved: (path: string) => void;
}) {
  const m = useMessages();
  const gt = useGT();
  const composer = useComposerHandleContext();
  const write = useAtomCommand(projectEnvironment.writeFile, { reportFailure: false });
  const view = useOwnerWindow();
  const frame = useRef<HTMLIFrameElement>(null);
  const scope = use(PreviewPositionKey);
  const [previous] = useState(() => structurePosition(scope));
  const { resolvedTheme } = useTheme();
  const doc = structureDocument(
    path,
    contents,
    m,
    structureScript,
    Boolean(composer),
    resolvedTheme === "dark",
    previous,
    canSave,
  );
  function quote(text: string) {
    if (!composer?.current?.insertTextAtEnd(text, { ensureLeadingBoundary: true })) {
      toastManager.add({
        type: "error",
        title: gt`Unable to add to chat`,
        description: gt`The chat isn't ready to accept input right now.`,
      });
      return;
    }
    dismissChatOverlaysIn(view);
    toastManager.add({ type: "success", title: m(networkLabels.added) });
  }
  const handleMessage = useEffectEvent((event: MessageEvent) => {
    const source = frame.current?.contentWindow;
    if (!source || event.source !== source || "error" in doc) return;
    void handleStructureAction(doc, event.data, {
      path,
      cwd,
      quote,
      write: (input) => write({ environmentId, input }),
      remember: (position) => {
        if (frame.current?.contentWindow === source) rememberStructure(scope, position);
      },
      reply: (message) => source.postMessage(message, "*"),
      open: (savedPath) => {
        if (frame.current?.contentWindow === source) onSaved(savedPath);
      },
    });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- receive explicit selection requests from this file's sandboxed document
  useEffect(() => {
    const receive = (event: MessageEvent) => handleMessage(event);
    view.addEventListener("message", receive);
    return () => view.removeEventListener("message", receive);
  }, [view]);
  if ("error" in doc)
    return (
      <p role="alert" className="p-5 text-sm text-muted-foreground">
        {doc.error}
      </p>
    );
  return (
    <iframe
      key={JSON.stringify([path, doc.revision])}
      ref={frame}
      className="min-h-0 w-full flex-1 border-0"
      title={doc.title}
      sandbox="allow-scripts"
      srcDoc={doc.html}
    />
  );
}
