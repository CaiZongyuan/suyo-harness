import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import { CircleGaugeIcon } from "lucide-react";
import { createContext, lazy, Suspense, use, useState, type ReactNode } from "react";
import { Sheet, SheetHeader, SheetPopup, SheetTitle } from "../ui/sheet";
import { Tooltip, TooltipTrigger, TooltipPopup } from "../ui/tooltip";
import { ComposerControl } from "./ComposerControl";

const ContextReport = lazy(() => import("./ContextReport"));
const Inspector = createContext<{
  readonly usage: ContextWindowSnapshot | null;
  readonly open: () => void;
} | null>(null);

export function useContextInspector() {
  return use(Inspector);
}

/** Both controls share the current chat's snapshot. The full thread is read only inside the sheet. */
export function ContextInspectorScope({
  threadRef,
  usage,
  children,
}: {
  readonly threadRef: ScopedThreadRef | null;
  readonly usage: ContextWindowSnapshot | null;
  readonly children: ReactNode;
}) {
  const gt = useGT();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const key = threadRef && scopedThreadKey(threadRef);
  if (openKey !== null && key !== openKey) setOpenKey(null);
  return (
    <Inspector value={key === null ? null : { usage, open: () => setOpenKey(key) }}>
      {children}
      {threadRef && (
        <Sheet
          key={key}
          open={openKey === key}
          onOpenChange={(open) => setOpenKey(open ? key : null)}
        >
          <SheetPopup
            className="mt-(--workspace-topbar-height) h-[calc(100%-var(--workspace-topbar-height))] w-full sm:max-w-lg"
            data-context-inspector
          >
            <SheetHeader>
              <SheetTitle>{gt`Context inspector`}</SheetTitle>
            </SheetHeader>
            <Suspense
              fallback={<div className="px-6 text-sm text-muted-foreground">{gt`Loading…`}</div>}
            >
              <ContextReport threadRef={threadRef} usage={usage} />
            </Suspense>
          </SheetPopup>
        </Sheet>
      )}
    </Inspector>
  );
}

export function ComposerContextButton() {
  const inspector = useContextInspector();
  const gt = useGT();
  if (!inspector) return null;
  const percent = inspector.usage?.usedPercentage;
  const label =
    percent == null ? gt`Context inspector` : gt`Context: ${{ used: Math.round(percent) }}% used`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <ComposerControl
            size="xs"
            onClick={inspector.open}
            aria-haspopup="dialog"
            aria-label={label}
            data-context-trigger
          />
        }
      >
        {percent == null ? (
          <CircleGaugeIcon aria-hidden />
        ) : (
          <>
            <span
              aria-hidden
              className="size-3.5 rounded-full bg-muted-foreground/20 [mask:radial-gradient(closest-side,transparent_65%,black_70%)]"
              style={{
                backgroundImage: `conic-gradient(var(${percent >= 90 ? "--error" : percent >= 80 ? "--warning" : "--primary"}) ${percent}%, transparent 0)`,
              }}
            />
            <span className="tabular-nums max-sm:hidden">{Math.round(percent)}%</span>
          </>
        )}
      </TooltipTrigger>
      <TooltipPopup>{label}</TooltipPopup>
    </Tooltip>
  );
}
