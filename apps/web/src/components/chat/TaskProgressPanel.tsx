import { researchProgress } from "@t3tools/client-runtime/state/suyo-research";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { OrchestrationV2RunStatus } from "@t3tools/contracts/orchestrationV2";
import { formatDuration } from "@t3tools/shared/orchestrationTimingCopy";
import { msg, T, useGT, useMessages } from "gt-react";
import { CircleCheckIcon, CircleDashedIcon, CircleAlertIcon } from "lucide-react";
import { useDeferredValue, useId, useState } from "react";
import { useThreadProjection } from "~/state/entities";
import { findLatestTaskList } from "~/session-logic";
import { Button } from "../ui/button";
import { ThreadDetailsTasks } from "./ThreadDetailsTasks";

const statusLabels = {
  preparing: msg("Preparing"),
  queued: msg("Queued"),
  starting: msg("Starting"),
  running: msg("Running"),
  waiting: msg("Waiting"),
  completed: msg("Completed"),
  interrupted: msg("Interrupted"),
  failed: msg("Failed"),
  cancelled: msg("Cancelled"),
  rolled_back: msg("Rolled back"),
} satisfies Record<OrchestrationV2RunStatus, string>;

export function TaskProgressPanel({ threadRef }: { threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const m = useMessages();
  const headingId = useId();
  const projection = useDeferredValue(useThreadProjection(threadRef)?.projection);
  const [limit, setLimit] = useState(20);
  if (!projection)
    return <div className="p-4 text-sm text-muted-foreground">{gt`No history loaded.`}</div>;
  const plan = findLatestTaskList(projection);
  const runs = researchProgress(projection);
  return (
    <section
      data-suyo-progress=""
      className="h-full min-h-0 overflow-auto overscroll-contain p-4 text-sm"
    >
      <h2 className="mb-4 text-base font-semibold">
        <T>Task progress</T>
      </h2>
      {plan && (
        <div className="mb-5 rounded-xl border bg-card">
          <ThreadDetailsTasks plan={plan} compact={false} headingId={headingId} initiallyExpanded />
        </div>
      )}
      <h3 className="mb-2 text-xs font-medium text-muted-foreground">
        <T>Run history</T>
      </h3>
      {runs.length === 0 && (
        <p className="text-muted-foreground">
          <T>No history loaded.</T>
        </p>
      )}
      {runs.slice(0, limit).map((run) => {
        const completed = run.status === "completed";
        const failed = run.status === "failed";
        const header = (
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {completed ? (
                <CircleCheckIcon className="size-4 text-success-foreground" />
              ) : failed ? (
                <CircleAlertIcon className="size-4 text-destructive" />
              ) : (
                <CircleDashedIcon className="size-4 text-muted-foreground" />
              )}
              <span>{gt`Turn ${{ number: run.ordinal }}`}</span>
              <span className="text-muted-foreground">{m(statusLabels[run.status])}</span>
              {run.durationMs !== null && (
                <span className="ms-auto text-muted-foreground tabular-nums">
                  {formatDuration(run.durationMs, m)}
                </span>
              )}
            </div>
            {run.prompt && (
              <p dir="auto" className="mt-2 line-clamp-3 wrap-anywhere leading-relaxed">
                {run.prompt}
              </p>
            )}
          </div>
        );
        return run.steps.length ? (
          <details className="mb-2 rounded-xl border bg-card p-3" key={run.id}>
            <summary className="cursor-pointer list-none">
              {header}
              <span className="mt-2 block text-xs text-primary">{gt`Show activity (${{ count: run.steps.length }})`}</span>
            </summary>
            <ol className="mt-2 max-h-72 list-decimal space-y-2 overflow-auto border-t pt-3 ps-6 text-xs text-muted-foreground">
              {run.steps.map(({ label, id }) => (
                <li key={id} dir="auto" className="wrap-anywhere">
                  {label}
                </li>
              ))}
            </ol>
          </details>
        ) : (
          <div className="mb-2 rounded-xl border bg-card p-3" key={run.id}>
            {header}
          </div>
        );
      })}
      {limit < runs.length && (
        <Button variant="outline" size="sm" onClick={() => setLimit(limit + 20)}>
          <T>Show more</T>
        </Button>
      )}
    </section>
  );
}
