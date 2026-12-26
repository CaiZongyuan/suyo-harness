import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import {
  contextComposition,
  contextHistory,
  type ContextSource,
  type ContextSourceKind,
} from "@t3tools/client-runtime/state/suyo-context";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { OrchestrationV2ProviderTurn } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { useGT } from "gt-react";
import { ArrowRightIcon, ChevronRightIcon, XIcon } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { cn } from "../../lib/utils";
import { useThreadProjection } from "../../state/entities";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { V2ItemInspector } from "./V2ItemInspector";

type History = ReturnType<typeof contextHistory>;
type Composition = ReturnType<typeof contextComposition>;
type Tab = "overview" | "timeline" | "composition" | "explorer";
const kinds = ["user", "assistant", "tools", "files"] as const;
const colors = {
  user: "bg-sky-500",
  assistant: "bg-primary",
  tools: "bg-amber-500",
  files: "bg-violet-500",
};
const pageSize = 40;

function useSourceLabels() {
  const gt = useGT();
  return {
    user: gt`Your messages`,
    assistant: gt`Assistant replies`,
    tools: gt`Tools and commands`,
    files: gt`File changes`,
  };
}

function Metrics({
  items,
}: {
  items: ReadonlyArray<readonly [string, number | null | undefined]>;
}) {
  const gt = useGT();
  const locale = useFormattingLocale();
  return (
    <dl className="divide-y divide-border/70 text-sm">
      {items.map(([label, value]) => (
        <div className="flex items-center justify-between gap-2 py-2.5" key={label}>
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-medium tabular-nums">
            {value?.toLocaleString(locale) ?? gt`Unknown`}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Overview({ usage, history }: { usage: ContextWindowSnapshot | null; history: History }) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const limit = usage?.maxTokens && usage.maxTokens > 0 ? usage.maxTokens : null;
  const percent = usage?.usedPercentage;
  const threshold = usage?.autoCompactThreshold;
  const last = history.compactions.at(-1);
  const hasDetails =
    usage &&
    [usage.inputTokens, usage.cachedInputTokens, usage.outputTokens, threshold].some(
      (value) => value != null,
    );
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border bg-muted/40 p-5">
        <h3 className="text-sm font-medium">{gt`Context window`}</h3>
        {usage ? (
          <>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-2 tabular-nums">
              <strong className="text-3xl font-semibold tracking-tight">
                {usage.usedTokens.toLocaleString(locale)}
              </strong>
              <span className="text-muted-foreground">
                {limit ? `/ ${limit.toLocaleString(locale)} ` : ""}tokens
              </span>
              {percent != null && (
                <strong className="ms-auto text-lg font-medium">{Math.round(percent)}%</strong>
              )}
            </div>
            {percent != null && (
              <div aria-hidden className="relative my-4 h-2.5 rounded-full bg-muted-foreground/15">
                <div
                  className={cn(
                    "h-full rounded-full",
                    percent >= 90 ? "bg-error" : percent >= 80 ? "bg-warning" : "bg-primary",
                  )}
                  style={{ width: `${percent}%` }}
                />
                {limit && threshold && threshold < limit ? (
                  <span
                    className="absolute -top-1 h-[18px] w-0.5 bg-foreground/65"
                    style={{ left: `${(100 * threshold) / limit}%` }}
                  />
                ) : null}
              </div>
            )}
            <div className="mt-2 flex justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {limit
                  ? gt`${{ count: usage.remainingTokens?.toLocaleString(locale) ?? gt`Unknown` }} tokens left`
                  : gt`Window size unknown`}
              </span>
              <time dateTime={usage.updatedAt}>
                {new Date(usage.updatedAt).toLocaleString(locale)}
              </time>
            </div>
          </>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">{gt`This session has no current window reading. You can still explore loaded messages.`}</p>
        )}
      </div>
      {usage && hasDetails && (
        <section>
          <h3 className="font-semibold">{gt`Latest session reading`}</h3>
          <Metrics
            items={[
              [gt`Input tokens`, usage.inputTokens],
              [gt`Cached input`, usage.cachedInputTokens],
              [gt`Output tokens`, usage.outputTokens],
              [gt`Auto-compaction threshold`, threshold],
            ]}
          />
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{gt`Cached input is part of the input. These readings describe context usage, not billing.`}</p>
        </section>
      )}
      {usage && !hasDetails && (
        <p className="text-sm leading-relaxed text-muted-foreground">{gt`The provider did not report a breakdown of window usage.`}</p>
      )}
      <section className="border-t pt-4">
        <h3 className="font-semibold">{gt`Loaded history`}</h3>
        <Metrics
          items={[
            [gt`Provider turns`, history.turns.length],
            [gt`Completed compactions`, history.compactions.length],
          ]}
        />
        {last && <Compaction item={last} />}
      </section>
    </div>
  );
}

function Compaction({ item }: { item: History["compactions"][number] }) {
  const gt = useGT();
  const locale = useFormattingLocale();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2 text-xs tabular-nums">
      <div>
        {gt`Compaction`} ·{" "}
        {DateTime.toDateUtc(item.completedAt ?? item.updatedAt).toLocaleString(locale)}
      </div>
      <span className="inline-flex items-center gap-1">
        {item.beforeTokenCount?.toLocaleString(locale) ?? gt`Unknown`}
        <ArrowRightIcon className="size-3" aria-hidden />
        {item.afterTokenCount?.toLocaleString(locale) ?? gt`Unknown`} tokens
      </span>
    </div>
  );
}

function TurnUsage({ turn }: { turn: OrchestrationV2ProviderTurn }) {
  const gt = useGT();
  const usage = turn.turnTokenUsage;
  if (!usage || usage.usageStatus === "unavailable" || usage.localCommand)
    return (
      <p className="py-2 text-xs text-muted-foreground">{gt`No usage breakdown for this turn.`}</p>
    );
  return (
    <div className="mt-3 rounded-xl bg-muted/40 p-3">
      <div className="text-xs">
        {usage.usageStatus === "partial" ? gt`Main agent · partial data` : gt`Main agent`}
      </div>
      <Metrics
        items={[
          [gt`Input tokens`, usage.inputTokens],
          [gt`Cached input`, usage.cachedInputTokens],
          [gt`Cache writes`, usage.cacheCreationTokens],
          [gt`Output tokens`, usage.outputTokens],
        ]}
      />
    </div>
  );
}

function Timeline({ history }: { history: History }) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const [limit, setLimit] = useState(pageSize);
  const hasReadings = history.turns.some(({ turn }) => turn.tokenUsage !== undefined);
  const peak = history.turns.reduce(
    (max, { turn }) => Math.max(max, turn.tokenUsage?.usedTokens ?? 0),
    1,
  );
  return (
    <div className="space-y-3">
      <h3 className="font-semibold">{gt`Window usage by turn`}</h3>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {hasReadings
          ? gt`Bars compare reported tokens with the largest loaded reading. Changes compare adjacent turns in the same provider session.`
          : gt`No per-turn window readings are available. Expand a turn to check its usage details.`}
      </p>
      {history.turns.length === 0 && <p>{gt`No turns loaded.`}</p>}
      <div className="divide-y">
        {history.turns
          .slice(-limit)
          .reverse()
          .map(({ turn, delta, prompt }) => {
            const used = turn.tokenUsage?.usedTokens;
            return (
              <details key={turn.id} className="group/turn py-3">
                <summary className="cursor-pointer list-none rounded-md focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                  <div className="flex items-center gap-2 text-sm tabular-nums">
                    <ChevronRightIcon
                      className="size-3.5 shrink-0 group-open/turn:rotate-90"
                      aria-hidden
                    />
                    <span className="truncate">
                      {gt`Turn ${{ number: turn.ordinal }}`} {turn.model}
                    </span>
                    <span className="ms-auto shrink-0 font-medium">
                      {used == null && !hasReadings && turn.startedAt
                        ? DateTime.toDateUtc(turn.startedAt).toLocaleTimeString(locale)
                        : used == null
                          ? gt`Unknown`
                          : `${used.toLocaleString(locale)} tokens`}
                    </span>
                    {delta !== null && (
                      <span className="text-xs text-muted-foreground">
                        {delta.toLocaleString(locale, { signDisplay: "always" })}
                      </span>
                    )}
                  </div>
                  {prompt && (
                    <p className="mt-1 ms-5 truncate text-xs text-muted-foreground">{prompt}</p>
                  )}
                  {used !== undefined && (
                    <div aria-hidden className="mt-2 ms-5 h-1.5 rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${(100 * used) / peak}%` }}
                      />
                    </div>
                  )}
                </summary>
                {turn.startedAt && (
                  <div className="mt-2 text-xs text-muted-foreground">
                    {DateTime.toDateUtc(turn.startedAt).toLocaleString(locale)}
                  </div>
                )}
                <TurnUsage turn={turn} />
              </details>
            );
          })}
      </div>
      {history.compactions.length > 0 && (
        <h3 className="font-semibold">{gt`Completed compactions`}</h3>
      )}
      {history.compactions
        .slice(-limit)
        .reverse()
        .map((item) => (
          <Compaction key={item.id} item={item} />
        ))}
      {Math.max(history.turns.length, history.compactions.length) > limit && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setLimit(limit + pageSize)}
        >{gt`Show more`}</Button>
      )}
    </div>
  );
}

function Breakdown({
  data,
  onSelect,
}: {
  data: Composition;
  onSelect: (kind: ContextSourceKind) => void;
}) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const labels = useSourceLabels();
  return (
    <div className="space-y-4">
      <h3 className="text-sm font-semibold">{gt`Loaded text by source`}</h3>
      <div className="text-2xl font-semibold tabular-nums">{gt`${{ count: data.total.toLocaleString(locale) }} characters`}</div>
      <div aria-hidden className="flex h-3 overflow-hidden rounded-full bg-muted">
        {kinds.map((kind) => (
          <span
            key={kind}
            className={colors[kind]}
            style={{ width: `${data.total ? (data.counts[kind] / data.total) * 100 : 0}%` }}
          />
        ))}
      </div>
      <div className="divide-y">
        {kinds.map((kind) => (
          <button
            type="button"
            key={kind}
            disabled={!data.sources.some((entry) => entry.kind === kind)}
            onClick={() => onSelect(kind)}
            className="flex w-full cursor-pointer items-center gap-2 py-3 text-start tabular-nums enabled:hover:text-primary disabled:cursor-default disabled:opacity-60"
          >
            <span className={cn("size-2 shrink-0 rounded-full", colors[kind])} />
            <span>{labels[kind]}</span>
            <span className="ms-auto">{data.counts[kind].toLocaleString(locale)}</span>
            <span className="w-14 text-end text-xs text-muted-foreground">
              {data.total
                ? (data.counts[kind] / data.total).toLocaleString(locale, {
                    style: "percent",
                    maximumFractionDigits: 1,
                  })
                : gt`Unknown`}
            </span>
            <ChevronRightIcon className="size-3.5" aria-hidden />
          </button>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">{gt`Counts cover loaded messages, tool previews and file changes. They exclude hidden prompts and attachments. Text length cannot tell us which tokens the model retained.`}</p>
    </div>
  );
}

function SourceRow({ source, threadRef }: { source: ContextSource; threadRef: ScopedThreadRef }) {
  const [expanded, setExpanded] = useState(false);
  const locale = useFormattingLocale();
  const gt = useGT();
  const labels = useSourceLabels();
  return (
    <div className="py-2">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="w-full cursor-pointer rounded-lg p-2 text-start hover:bg-muted/50"
      >
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className={cn("size-2 shrink-0 rounded-full", colors[source.kind])} />
          {labels[source.kind]}
          {source.preview && <span>{gt`Preview only`}</span>}
          <span className="ms-auto tabular-nums">{gt`${{ count: source.characters.toLocaleString(locale) }} characters`}</span>
          <ChevronRightIcon aria-hidden className={cn("size-3.5", expanded && "rotate-90")} />
        </span>
        <span className="mt-1.5 block truncate">
          {source.title || source.text.slice(0, 100) || labels[source.kind]}
        </span>
      </button>
      {expanded && (
        <div className="max-h-96 overflow-auto rounded-lg border bg-muted/20 p-3">
          {source.kind === "tools" || source.kind === "files" ? (
            <V2ItemInspector projectedItem={source.row} environmentId={threadRef.environmentId} />
          ) : (
            <div className="text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
              {source.text || gt`Text unavailable`}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Explorer({
  data,
  threadRef,
  kind,
  onClear,
}: {
  data: Composition;
  threadRef: ScopedThreadRef;
  kind: ContextSourceKind | null;
  onClear: () => void;
}) {
  const gt = useGT();
  const labels = useSourceLabels();
  const [query, setQuery] = useState("");
  const needle = useDeferredValue(query.trim().toLowerCase());
  const [limit, setLimit] = useState(pageSize);
  const sources = data.sources.filter(
    (source) =>
      (kind === null || source.kind === kind) &&
      (!needle ||
        source.title.toLowerCase().includes(needle) ||
        source.text.toLowerCase().includes(needle)),
  );
  return (
    <div className="space-y-3">
      <Input
        aria-label={gt`Search loaded text`}
        placeholder={gt`Search loaded text`}
        type="search"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setLimit(pageSize);
        }}
      />
      {kind && (
        <Button size="compact" variant="outline" onClick={onClear}>
          {labels[kind]}
          <XIcon aria-hidden />
        </Button>
      )}
      {sources.length === 0 && <p className="text-muted-foreground">{gt`No matching sources.`}</p>}
      <div className="divide-y">
        {sources
          .slice(-limit)
          .reverse()
          .map((source) => (
            <SourceRow
              key={`${source.row.sourceThreadId}:${source.row.sourceItemId}`}
              source={source}
              threadRef={threadRef}
            />
          ))}
      </div>
      {sources.length > limit && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setLimit(limit + pageSize)}
        >{gt`Show more`}</Button>
      )}
    </div>
  );
}

export default function ContextReport({
  threadRef,
  usage,
}: {
  threadRef: ScopedThreadRef;
  usage: ContextWindowSnapshot | null;
}) {
  const gt = useGT();
  const [tab, setTab] = useState<Tab>("overview");
  const [kind, setKind] = useState<ContextSourceKind | null>(null);
  const projection = useDeferredValue(useThreadProjection(threadRef)?.projection);
  const tabs = {
    overview: gt`Overview`,
    timeline: gt`Timeline`,
    composition: gt`Composition`,
    explorer: gt`Explorer`,
  };
  if (!projection)
    return <div className="px-6 text-sm text-muted-foreground">{gt`No history loaded.`}</div>;
  const history = contextHistory(projection);
  const data =
    tab === "composition" || tab === "explorer" ? contextComposition(history.rows) : null;
  return (
    <>
      <div className="shrink-0 overflow-x-auto px-4 pb-3 sm:px-6">
        <ToggleGroup
          aria-label={gt`Context views`}
          value={[tab]}
          onValueChange={([next]) => {
            if (
              next === "overview" ||
              next === "timeline" ||
              next === "composition" ||
              next === "explorer"
            ) {
              setTab(next);
              setKind(null);
            }
          }}
        >
          {Object.entries(tabs).map(([id, label]) => (
            <Toggle key={id} value={id}>
              {label}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>
      <div
        key={tab}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2 pb-8 text-sm sm:px-6"
        data-slot="sheet-panel"
      >
        {tab === "overview" && <Overview history={history} usage={usage} />}
        {tab === "timeline" && <Timeline history={history} />}
        {tab === "composition" && data && (
          <Breakdown
            data={data}
            onSelect={(selected) => {
              setKind(selected);
              setTab("explorer");
            }}
          />
        )}
        {tab === "explorer" && data && (
          <Explorer data={data} threadRef={threadRef} kind={kind} onClear={() => setKind(null)} />
        )}
      </div>
    </>
  );
}
