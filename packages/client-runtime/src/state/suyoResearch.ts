import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import type { RunId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";

/** Only local, visible activity belongs to this conversation. A retried turn can have multiple attempts. */
export function researchProgress(projection: OrchestrationV2ThreadProjection) {
  const prompts = new Map<RunId, string>();
  const steps = new Map<RunId, { id: string; label: string }[]>();
  for (const { item, visibility, sourceItemId } of projection.visibleTurnItems) {
    if (visibility !== "local" || !item.runId) continue;
    if (item.type === "user_message" && item.inputIntent === "turn_start") {
      prompts.set(item.runId, item.text.slice(0, 180));
      continue;
    }
    let label: string | null | undefined;
    switch (item.type) {
      case "file_change":
        label = item.fileName;
        break;
      case "command_execution":
        label = item.description ?? item.input;
        break;
      case "dynamic_tool":
        label = item.title ?? item.toolName;
        break;
      case "file_search":
      case "web_search":
        label = item.title;
        break;
    }
    if (!label) continue;
    const titles = steps.get(item.runId) ?? [];
    titles.push({ id: sourceItemId, label: label.slice(0, 220) });
    steps.set(item.runId, titles);
  }
  return projection.runs
    .filter((run) => run.status !== "rolled_back")
    .sort((a, b) => b.ordinal - a.ordinal)
    .map((run) => ({
      id: run.id,
      ordinal: run.ordinal,
      status: run.status,
      durationMs:
        run.completedAt && run.startedAt
          ? Math.max(
              0,
              DateTime.toEpochMillis(run.completedAt) - DateTime.toEpochMillis(run.startedAt),
            )
          : null,
      prompt: prompts.get(run.id),
      steps: steps.get(run.id) ?? [],
    }));
}

/** Keep only the last finished answer per local run. Some providers omit the phase. */
export function researchNotes(projection: OrchestrationV2ThreadProjection) {
  const answers = new Map<RunId, { text: string; messageId: string }>();
  for (const { item, visibility } of projection.visibleTurnItems) {
    if (
      visibility !== "local" ||
      item.type !== "assistant_message" ||
      !item.runId ||
      item.streaming ||
      item.textOmitted ||
      item.delivery === "async" ||
      (item.phase && item.phase !== "final_answer") ||
      !item.text.trim()
    )
      continue;
    answers.set(item.runId, { text: item.text, messageId: item.messageId });
  }
  return projection.runs
    .flatMap((run) => {
      const answer = answers.get(run.id);
      return run.status === "completed" && answer ? [{ ...answer, ordinal: run.ordinal }] : [];
    })
    .sort((a, b) => b.ordinal - a.ordinal);
}

// Do not plot quantities with different units together, or treat empty cells as zero.
export function tableMeasures(headers: readonly string[], rows: readonly (readonly string[])[]) {
  return headers.flatMap((header, index) => {
    const values: (number | null)[] = [];
    let unit: string | undefined;
    let min = 0;
    let max = 0;
    for (const row of rows) {
      const cell = (row[index] ?? "").trim();
      if (/^(?:[-–—]|N\/?A|null)?$/i.test(cell)) {
        values.push(null);
        continue;
      }
      const match =
        /^([+\-−]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*([%‰°\p{L}µμ²³/·]*)$/iu.exec(
          cell,
        );
      if (!match || (unit !== undefined && unit !== match[2])) return [];
      const value = Number(match[1]!.replaceAll(",", "").replace("−", "-"));
      if (!Number.isFinite(value)) return [];
      unit = match[2];
      values.push(value);
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    if (unit === undefined || !Number.isFinite(max - min)) return [];
    return [{ index, header, values, min, max }];
  });
}
