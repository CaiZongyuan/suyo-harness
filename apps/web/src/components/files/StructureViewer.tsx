import {
  structureDocument,
  type StructurePosition,
} from "@t3tools/client-runtime/structure-preview";
import { networkLabels } from "@t3tools/client-runtime/scientific-viewers";
import { useGT, useMessages } from "gt-react";
import { use, useEffect, useEffectEvent, useRef, useState } from "react";
import structureScript from "virtual:suyo-structure";
import { useComposerHandleContext } from "~/composerHandleContext";
import { useTheme } from "~/hooks/useTheme";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { dismissChatOverlaysIn } from "../chat/dismissChatOverlaysIn";
import { toastManager } from "../ui/toast";
import { createPositionMemory, PreviewPositionKey } from "./previewPosition";

const positions = createPositionMemory<StructurePosition>();

export default function StructureViewer({ contents, path }: { contents: string; path: string }) {
  const m = useMessages();
  const gt = useGT();
  const composer = useComposerHandleContext();
  const view = useOwnerWindow();
  const frame = useRef<HTMLIFrameElement>(null);
  const scope = use(PreviewPositionKey);
  const [previous] = useState(() => positions.get(scope));
  const { resolvedTheme } = useTheme();
  const doc = structureDocument(
    path,
    contents,
    m,
    structureScript,
    Boolean(composer),
    resolvedTheme === "dark",
    previous,
  );
  const handleMessage = useEffectEvent((event: MessageEvent) => {
    if (!frame.current || event.source !== frame.current.contentWindow || "error" in doc) return;
    const message = event.data;
    if (message?.type === "suyo-structure-position") {
      const { index, camera, sticks } = message;
      if (!Number.isInteger(index) || index < 0 || index >= doc.count) return;
      const position: StructurePosition = { revision: doc.revision, index };
      if (
        Array.isArray(camera) &&
        camera.length === 8 &&
        camera.every(Number.isFinite) &&
        typeof sticks === "boolean"
      ) {
        position.camera = camera;
        position.sticks = sticks;
      }
      positions.set(scope, position);
      return;
    }
    if (message?.type !== "suyo-structure-quote" || typeof message.id !== "string") return;
    const text = doc.quote(message.id);
    if (!text) return;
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
