import type {
  OrchestrationV2ProjectedTurnItem,
  OrchestrationV2ProviderTurn,
  OrchestrationV2ThreadProjection,
} from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { turnItemNeedsDetailFetch, turnItemOutputText } from "../work-log/itemDetail.ts";
import { keptProviderTurns } from "./contextWindow.ts";

export type ContextSourceKind = "user" | "assistant" | "tools" | "files";
export interface ContextSource {
  readonly row: OrchestrationV2ProjectedTurnItem;
  readonly kind: ContextSourceKind;
  readonly title: string;
  readonly text: string;
  readonly characters: number;
  readonly preview: boolean;
}

// Only the same text a user can inspect in this thread. Never stringify a provider payload.
function loadedText({
  item,
}: OrchestrationV2ProjectedTurnItem): Pick<ContextSource, "kind" | "title" | "text"> | null {
  switch (item.type) {
    case "user_message":
    case "assistant_message":
      return {
        kind: item.type === "user_message" ? "user" : "assistant",
        title: item.text.slice(0, 100),
        text: item.text,
      };
    case "file_change":
      return {
        kind: "files",
        title: item.fileName,
        text: item.diffStr ?? [item.oldStr, item.newStr].filter(Boolean).join("\n"),
      };
    case "command_execution":
      return {
        kind: "tools",
        title: item.description ?? item.input,
        text: [item.input, turnItemOutputText(item)].filter(Boolean).join("\n"),
      };
    case "dynamic_tool":
      return {
        kind: "tools",
        title: item.toolName ?? item.title ?? "",
        text: turnItemOutputText(item) ?? "",
      };
    case "file_search":
    case "web_search":
      return { kind: "tools", title: item.title ?? "", text: turnItemOutputText(item) ?? "" };
    default:
      return null;
  }
}

function byTime(turn: OrchestrationV2ProviderTurn) {
  const at = turn.startedAt ?? turn.completedAt;
  return at === null ? Number.POSITIVE_INFINITY : DateTime.toEpochMillis(at);
}

export function contextHistory(projection: OrchestrationV2ThreadProjection) {
  const ordered = keptProviderTurns(projection)
    .filter((turn) => !turn.promptDropped)
    .sort((a, b) => byTime(a) - byTime(b) || a.ordinal - b.ordinal);
  const runOfAttempt = new Map(projection.attempts.map((attempt) => [attempt.id, attempt.runId]));
  const prompts = new Map<string, string>();
  for (const { item, visibility } of projection.visibleTurnItems) {
    if (
      visibility === "local" &&
      item.type === "user_message" &&
      item.runId &&
      item.inputIntent === "turn_start"
    ) {
      prompts.set(item.runId, item.text.slice(0, 160));
    }
  }
  const turns = ordered.map((turn, index) => {
    const prior = ordered[index - 1];
    const used = turn.tokenUsage?.usedTokens;
    const previous = prior?.tokenUsage?.usedTokens;
    const delta =
      used !== undefined &&
      previous !== undefined &&
      prior?.providerThreadId === turn.providerThreadId
        ? used - previous
        : null;
    const runId = turn.runAttemptId && runOfAttempt.get(turn.runAttemptId);
    return { turn, delta, prompt: runId ? prompts.get(runId) : undefined };
  });
  const rolledBack = new Set(
    projection.runs.filter((run) => run.status === "rolled_back").map((run) => run.id),
  );
  const rows = projection.visibleTurnItems.filter(
    ({ item }) => item.runId === null || !rolledBack.has(item.runId),
  );
  const compactions = rows.flatMap(({ item }) =>
    item.type === "compaction" && item.status === "completed" ? [item] : [],
  );
  return { turns, compactions, rows };
}

/** Counts Unicode code points in the loaded preview only, including inherited history. */
export function contextComposition(rows: ReadonlyArray<OrchestrationV2ProjectedTurnItem>) {
  const sources: ContextSource[] = [];
  const counts: Record<ContextSourceKind, number> = { user: 0, assistant: 0, tools: 0, files: 0 };
  let total = 0;
  for (const row of rows) {
    if (row.visibility === "synthetic") continue;
    const source = loadedText(row);
    if (source === null) continue;
    let characters = 0;
    for (const _character of source.text) characters++;
    counts[source.kind] += characters;
    total += characters;
    sources.push({
      ...source,
      row,
      characters,
      preview:
        turnItemNeedsDetailFetch(row.item) ||
        row.item.deferredWork !== undefined ||
        (row.item.type === "dynamic_tool" && row.item.outputExpired === true) ||
        ((row.item.type === "user_message" || row.item.type === "assistant_message") &&
          row.item.textOmitted === true),
    });
  }
  return { sources, counts, total };
}
