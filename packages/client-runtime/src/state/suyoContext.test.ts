import {
  MessageId,
  NodeId,
  ProviderThreadId,
  ProviderTurnId,
  RunId,
} from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ProviderTurn } from "@t3tools/contracts/orchestrationV2";
import { describe, expect, it } from "vite-plus/test";
import { v2MessageRow, v2Now, v2Projection, v2ThreadId } from "./orchestrationV2TestFixtures.ts";
import { contextComposition, contextHistory } from "./suyoContext.ts";

function turn(ordinal: number, provider: string, usedTokens?: number): OrchestrationV2ProviderTurn {
  return {
    id: ProviderTurnId.make(String(ordinal)),
    providerThreadId: ProviderThreadId.make(provider),
    nodeId: NodeId.make("main"),
    runAttemptId: null,
    nativeTurnRef: null,
    ordinal,
    status: "completed",
    startedAt: v2Now,
    completedAt: v2Now,
    ...(usedTokens === undefined
      ? {}
      : { tokenUsage: { usedTokens, updatedAt: "2026-10-30T12:00:00.000Z" } }),
  };
}

describe("SUYO context inspector", () => {
  it("keeps zero readings, gaps and provider switches distinct and ignores dropped prompts", () => {
    const { turns } = contextHistory({
      ...v2Projection,
      providerTurns: [
        turn(1, "a", 0),
        turn(2, "a", 230),
        turn(3, "a"),
        turn(4, "a", 20),
        turn(5, "b", 100),
        { ...turn(6, "b", 75), promptDropped: true },
        turn(7, "b", 30),
      ],
    });
    expect(turns.map((entry) => entry.delta)).toEqual([null, 230, null, null, null, -70]);
  });

  it("only counts loaded text and marks omitted output without fetching it", () => {
    const message = v2MessageRow("样本🔬", 1);
    if (message.item.type !== "user_message") throw new Error("Expected a user message");
    const data = contextComposition([
      message,
      { ...message, visibility: "synthetic" },
      {
        ...message,
        visibility: "inherited",
        item: {
          ...message.item,
          type: "dynamic_tool",
          toolName: "read",
          input: {},
          outputOmitted: true,
          output: "not loaded",
        },
      },
      { ...message, item: { ...message.item, type: "file_change", fileName: "a", diffStr: "+3" } },
    ]);
    expect(data.counts).toEqual({ user: 3, assistant: 0, tools: 0, files: 2 });
    expect(data.total).toBe(5);
    expect(data.sources[1]).toMatchObject({ kind: "tools", preview: true, text: "" });
    expect(contextComposition([]).total).toBe(0);
  });

  it("omits rewound rows and counts only completed compactions", () => {
    const runId = RunId.make("rewound");
    const message = v2MessageRow("discarded", 1);
    if (message.item.type !== "user_message") throw new Error("Expected a user message");
    const history = contextHistory({
      ...v2Projection,
      runs: [
        {
          id: runId,
          threadId: v2ThreadId,
          ordinal: 1,
          status: "rolled_back",
          providerInstanceId: v2Projection.thread.providerInstanceId,
          modelSelection: v2Projection.thread.modelSelection,
          providerThreadId: null,
          userMessageId: MessageId.make("discarded"),
          rootNodeId: null,
          activeAttemptId: null,
          requestedAt: v2Now,
          startedAt: v2Now,
          completedAt: v2Now,
          checkpointId: null,
          contextHandoffId: null,
        },
      ],
      visibleTurnItems: [
        { ...message, item: { ...message.item, runId } },
        {
          ...message,
          item: { ...message.item, type: "compaction", driver: null, status: "failed" },
        },
        {
          ...message,
          item: {
            ...message.item,
            type: "compaction",
            driver: null,
            beforeTokenCount: 1200,
            afterTokenCount: 140,
          },
        },
      ],
    });
    expect(history.compactions).toHaveLength(1);
    expect(history.compactions[0]?.afterTokenCount).toBe(140);
    expect(contextComposition(history.rows).sources).toHaveLength(0);
  });
});
