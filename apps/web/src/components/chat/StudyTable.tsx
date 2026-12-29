import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { tableMeasures } from "@t3tools/client-runtime/state/suyo-research";
import { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { ChartScatterIcon, ChevronLeftIcon, ChevronRightIcon, QuoteIcon } from "lucide-react";
import { createContext, use, useState, type ReactNode } from "react";
import { captureTableText, createAssistantTextSelector } from "~/lib/assistantTextSelection";
import { useRightPanelStore } from "~/rightPanelStore";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";

const isCitation = Schema.is(AssistantCitation);

function snapshotTable(table: HTMLTableElement, ref: ScopedThreadRef) {
  const source = table.closest<HTMLElement>(
    "[data-assistant-citation-source], [data-study-source]",
  );
  const owned =
    source &&
    source.dataset.assistantCitationEnvironment === ref.environmentId &&
    source.dataset.assistantCitationThread === ref.threadId;
  const stream = owned ? captureTableText(source, table) : null;
  const cells = (row: HTMLTableRowElement) =>
    Array.from(row.cells, (cell) => cell.innerText.trim());
  const headers = table.tHead?.rows[0] ? cells(table.tHead.rows[0]) : [];
  const rows = Array.from(table.tBodies).flatMap((body) =>
    Array.from(body.rows, (row) => ({ cells: cells(row), offsets: stream?.offsets.get(row) })),
  );
  const columns = headers.map((title, position) => ({ title, position }));
  const measures = tableMeasures(
    headers,
    rows.map((row) => row.cells),
  );
  return {
    columns,
    rows,
    measures,
    text: stream?.text ?? "",
    messageId: owned
      ? (source.dataset.assistantCitationSource ?? source.dataset.studySource)
      : undefined,
  };
}

type Study = ReturnType<typeof snapshotTable>;
interface Selection {
  table: Study;
  metric: number;
  horizontal: number | null;
  query: string;
  page: number;
  selected: number | null;
}
const StudyContext = createContext<{
  ref: ScopedThreadRef;
  selection: Selection | null;
  update: (next: Selection) => void;
} | null>(null);

/** A table stays with its originating chat, never in the persisted panel metadata. */
export function StudyTableScope({
  threadRef,
  children,
}: {
  threadRef: ScopedThreadRef | null;
  children: ReactNode;
}) {
  const key = threadRef ? scopedThreadKey(threadRef) : null;
  const [saved, setSaved] = useState<{ key: string; selection: Selection } | null>(null);
  if (saved && saved.key !== key) setSaved(null);
  const value =
    threadRef && key
      ? {
          ref: threadRef,
          selection: saved?.key === key ? saved.selection : null,
          update: (selection: Selection) => setSaved({ key, selection }),
        }
      : null;
  return <StudyContext value={value}>{children}</StudyContext>;
}

export function AnalyzeTableButton({ getTable }: { getTable: () => HTMLTableElement | null }) {
  const scope = use(StudyContext);
  if (!scope) return null;
  return (
    <Button
      variant="ghost-muted"
      size="xs"
      type="button"
      onClick={() => {
        const element = getTable();
        if (!element) return;
        const table = snapshotTable(element, scope.ref);
        scope.update({ table, metric: 0, horizontal: null, query: "", page: 0, selected: null });
        useRightPanelStore.getState().open(scope.ref, "study");
      }}
    >
      <ChartScatterIcon />
      <T>Analyze table</T>
    </Button>
  );
}

const pageSize = 40;

function StudyPlot({
  selection,
  indices,
  update,
}: {
  selection: Selection;
  indices: readonly number[];
  update: (next: Partial<Selection>) => void;
}) {
  const gt = useGT();
  const { table, metric, horizontal, selected } = selection;
  const x = horizontal === null ? null : table.measures[horizontal];
  const y = table.measures[metric];
  if (!x || !y) return null;
  const points = indices.flatMap((index) => {
    const left = x.values[index],
      top = y.values[index];
    return left == null || top == null ? [] : [{ index, left, top }];
  });
  if (!points.length)
    return (
      <p className="p-3 text-xs text-muted-foreground">
        <T>No paired values on this page.</T>
      </p>
    );
  const xs = points.map((point) => point.left),
    ys = points.map((point) => point.top);
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minY = Math.min(...ys),
    maxY = Math.max(...ys);
  const position = (value: number, min: number, max: number) =>
    min === max ? 50 : 5 + 90 * ((value - min) / (max - min));
  return (
    <div className="space-y-2 border-b p-3 text-xs text-muted-foreground" dir="ltr">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate">{y.header || y.index + 1}</span>
        <Select
          value={String(horizontal)}
          onValueChange={(value) => {
            if (value !== null) update({ horizontal: Number(value) });
          }}
        >
          <SelectTrigger size="sm" aria-label={gt`Horizontal axis`} className="max-w-1/2">
            <SelectValue>{x.header || x.index + 1}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {table.measures.map((column, i) =>
              i === metric ? null : (
                <SelectItem key={column.index} value={String(i)}>
                  {column.header || column.index + 1}
                </SelectItem>
              ),
            )}
          </SelectPopup>
        </Select>
      </div>
      <div className="flex gap-2">
        <div className="flex max-w-1/4 flex-col justify-between py-1 tabular-nums">
          <span className="truncate">{maxY}</span>
          {maxY !== minY && <span className="truncate">{minY}</span>}
        </div>
        <div className="relative h-40 flex-1 border-b border-l bg-muted/30">
          {points.map(({ index, left, top }) => {
            const row = table.rows[index]!;
            const label = [row.cells[0], row.cells[x.index], row.cells[y.index]].join(" · ");
            return (
              <SharedTooltipTrigger
                key={index}
                label={label}
                render={
                  <button
                    type="button"
                    aria-label={label}
                    aria-pressed={selected === index}
                    onClick={() => update({ selected: index })}
                    style={{
                      left: `${position(left, minX, maxX)}%`,
                      bottom: `${position(top, minY, maxY)}%`,
                    }}
                    className="absolute grid size-5 -translate-x-1/2 translate-y-1/2 cursor-pointer place-items-center rounded-full -outline-offset-2 hover:z-10 aria-pressed:z-10"
                  />
                }
              >
                <span
                  className={
                    selected === index
                      ? "size-3 rounded-full bg-primary ring-2 ring-primary/30 ring-offset-2 ring-offset-background"
                      : "size-2.5 rounded-full bg-primary/65"
                  }
                />
              </SharedTooltipTrigger>
            );
          })}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 ps-8 tabular-nums">
        <span>{minX}</span>
        <span className="min-w-0 truncate">{x.header || x.index + 1}</span>
        <span>{maxX === minX ? null : maxX}</span>
      </div>
    </div>
  );
}

export function StudyTablePanel({ onCite }: { onCite: (citation: AssistantCitation) => void }) {
  const scope = use(StudyContext);
  const gt = useGT();
  const selection = scope?.selection;
  if (!selection || !scope)
    return (
      <p className="p-5 text-sm text-muted-foreground">
        <T>Choose Analyze table below a response table to inspect its rows.</T>
      </p>
    );
  const { table, query, metric, page, selected } = selection;
  const update = (changes: Partial<Selection>) => scope.update({ ...selection, ...changes });
  const measure = table.measures[metric];
  const needle = query.trim().toLowerCase();
  const matches = table.rows.flatMap((row, index) =>
    !needle || row.cells.some((cell) => cell.toLowerCase().includes(needle)) ? [index] : [],
  );
  const chosen = selected === null ? null : table.rows[selected];
  const indices = matches.slice(page * pageSize, (page + 1) * pageSize);
  const offsets = chosen?.offsets;
  const selector = offsets && createAssistantTextSelector(table.text, offsets.start, offsets.end);
  const quote = {
    ...selector,
    ...scope.ref,
    version: 1,
    messageId: table.messageId,
    comment: table.columns
      .map(({ title, position }) => [title, chosen?.cells[position]].filter(Boolean).join(": "))
      .join(" | "),
  };
  const citation = selector && isCitation(quote) ? quote : null;
  return (
    <section data-suyo-study="" className="flex h-full min-h-0 flex-col gap-3 p-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">
          <T>Table analysis</T>
        </h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          {matches.length} / {table.rows.length}
        </span>
      </div>
      <Input
        type="search"
        aria-label={gt`Filter rows`}
        placeholder={gt`Filter rows`}
        value={query}
        onChange={(event) => update({ query: event.target.value, page: 0, selected: null })}
      />
      {measure && (
        <div className="flex flex-wrap gap-1.5">
          {table.measures.map((column, i) => (
            <Button
              key={column.index}
              size="xs"
              variant={metric === i ? "default" : "outline"}
              aria-pressed={metric === i}
              onClick={() =>
                update({
                  metric: i,
                  horizontal: selection.horizontal === i ? metric : selection.horizontal,
                })
              }
            >
              <span className="max-w-48 truncate">{column.header || column.index + 1}</span>
            </Button>
          ))}
          {table.measures.length > 1 && (
            <Button
              variant={selection.horizontal === null ? "outline" : "default"}
              size="xs"
              aria-pressed={selection.horizontal !== null}
              onClick={() =>
                update({
                  horizontal: selection.horizontal === null ? (metric === 0 ? 1 : 0) : null,
                })
              }
            >
              <ChartScatterIcon />
              <T>Scatter plot</T>
            </Button>
          )}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-auto rounded-xl border bg-card">
        {!!indices.length && <StudyPlot selection={selection} indices={indices} update={update} />}
        {!matches.length && (
          <p className="p-4 text-muted-foreground">
            <T>No matching rows.</T>
          </p>
        )}
        {indices.map((index) => {
          const row = table.rows[index]!;
          const value = measure?.values[index];
          const span = measure ? measure.max - measure.min : 0;
          const zero = measure && span ? (-measure.min / span) * 100 : 0;
          const width = value != null && span ? (Math.abs(value) / span) * 100 : 0;
          const title = row.cells[measure?.index === 0 && row.cells.length > 1 ? 1 : 0];
          return (
            <button
              type="button"
              key={index}
              aria-pressed={selected === index}
              className="block w-full cursor-pointer border-b p-3 text-start last:border-0 hover:bg-muted/60 aria-pressed:bg-accent"
              onClick={() => update({ selected: index === selected ? null : index })}
            >
              <span className="flex min-w-0 justify-between gap-3">
                <span className="truncate" dir="auto">
                  {title || index + 1}
                </span>
                {measure && (
                  <span className="max-w-1/2 truncate font-medium tabular-nums">
                    {row.cells[measure.index]}
                  </span>
                )}
              </span>
              {measure && (
                <span className="relative mt-2 block h-2 rounded-sm bg-muted">
                  <span
                    className="absolute h-full rounded-sm bg-primary/80"
                    style={{
                      insetInlineStart: `${value != null && value < 0 ? zero - width : zero}%`,
                      width: `${width}%`,
                    }}
                  />
                </span>
              )}
            </button>
          );
        })}
      </div>
      {matches.length > pageSize && (
        <div className="flex items-center justify-end gap-3">
          <Button
            size="icon-sm"
            aria-label={gt`Previous page`}
            variant="outline"
            disabled={!page}
            onClick={() => update({ page: page - 1, selected: null })}
          >
            <ChevronLeftIcon />
          </Button>
          {page + 1} / {Math.ceil(matches.length / pageSize)}
          <Button
            size="icon-sm"
            aria-label={gt`Next page`}
            variant="outline"
            disabled={(page + 1) * pageSize >= matches.length}
            onClick={() => update({ page: page + 1, selected: null })}
          >
            <ChevronRightIcon />
          </Button>
        </div>
      )}
      {chosen ? (
        <div className="max-h-[40%] overflow-auto">
          <dl className="mb-3 divide-y">
            {table.columns.map(({ title, position }) => (
              <div
                className="flex justify-between gap-3 py-1.5 text-xs wrap-anywhere"
                key={position}
              >
                <dt className="text-muted-foreground">{title}</dt>
                <dd className="text-end">{chosen.cells[position]}</dd>
              </div>
            ))}
          </dl>
          {citation ? (
            <Button size="sm" onClick={() => onCite(citation)}>
              <QuoteIcon />
              <T>Cite selected row</T>
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">
              <T>This row cannot be quoted.</T>
            </p>
          )}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          <T>Select a row to inspect its values.</T>
        </p>
      )}
    </section>
  );
}
