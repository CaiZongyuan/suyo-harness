import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { make } from "../../McpToolExposure.ts";
import { inspectContents } from "./handlers.ts";
import { AiddToolkit } from "./tools.ts";

it.effect("makes the SUYO research tools available before any deferred search", () =>
  Effect.gen(function* () {
    const tools = Object.values(AiddToolkit.tools).map((tool) => ({
      name: tool.name,
      description: tool.description ?? "",
      inputSchema: {},
    }));
    const exposure = make(
      () => tools,
      () => Effect.void,
    );
    for (const tool of tools) {
      expect(exposure.isListed("test", tool.name, "deferred")).toBe(true);
      expect(exposure.isListed("test", tool.name, "deferred-proxy")).toBe(true);
    }
    const result = yield* exposure.search("test", "化合物");
    expect(result.tools[0]?.name).toBe("aidd_compound");
  }),
);

it.effect("uses the viewer's original compound record and rejects a stale citation", () =>
  Effect.gen(function* () {
    const file = "compound_id,name,SMILES,mass\n001,Sample,CC,30.07\n002,Sample,CCO,46.07";
    const selection = { path: "records.csv", record: 2 };
    const first = yield* inspectContents(selection, file);
    expect(first.records).toMatchObject([
      {
        record: 2,
        source: {
          properties: [
            ["compound_id", "002"],
            ["name", "Sample"],
            ["mass", "46.07"],
          ],
        },
        computed: { formula: "C2H6O", molarMassGPerMol: 46.069 },
      },
    ]);
    const revision = first.revision.split(":")[1]!.slice(0, 16);
    const selected = yield* inspectContents({ path: selection.path, query: "002", revision }, file);
    expect(selected.records).toEqual(first.records);
    const error = yield* Effect.flip(
      inspectContents({ ...selection, revision }, file.replace("CCO", "CC")),
    );
    expect(error.code).toBe("invalid_request");
  }),
);

it.effect(
  "returns annotation coordinates and network endpoints without file-authored scripts or styles",
  () =>
    Effect.gen(function* () {
      const bed = yield* inspectContents({ path: "example.bed" }, "demo\t0\t10\tA\t0\t-");
      expect(bed.records[0]?.source).toMatchObject({
        reference: "demo",
        start: 1,
        end: 10,
        strand: "-",
      });
      const graph = yield* inspectContents(
        { path: "example.cyjs", record: 3 },
        JSON.stringify({
          nodes: [{ data: { id: "A" } }, { data: { id: "B" } }],
          edges: [{ data: { id: "edge", source: "A", target: "B" } }],
        }),
      );
      expect(graph.records[0]?.source).toMatchObject({ id: "edge", source: "A", target: "B" });
    }),
);
