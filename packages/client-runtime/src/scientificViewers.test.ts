import { mSource } from "gt-i18n";
import { describe, expect, it } from "vite-plus/test";
import { mobileNetwork } from "./mobileNetwork.ts";
import {
  networkMatches,
  networkPositions,
  networkQuote,
  parseNetwork,
  scientificViewer,
} from "./scientificViewers.ts";

const first = { data: { id: 0, name: "Paper A", year: 2023 }, position: { x: 10, y: 5 } };
const second = { data: { id: "A", name: "Review" }, position: { x: 30, y: 15 } };
const edge = { data: { id: "A-0", source: "A", target: 0 } };
const contents = JSON.stringify({ elements: { nodes: [first, second], edges: [edge] } });

function read(text: string) {
  const result = parseNetwork(text);
  if ("error" in result) throw new Error(result.error);
  return result.graph;
}

describe("scientific file previews", () => {
  it("routes only files with a registered extension", () => {
    expect(scientificViewer("folder/PAPERS.CyJs")?.kind).toBe("network");
    for (const path of [null, "papers.cyjs.old", "papers.json", "a.cyjs/b", "a.cyjs\\b"]) {
      expect(scientificViewer(path)).toBeUndefined();
    }
  });

  it("resolves endpoints after parsing all elements, with exact IDs first in search", () => {
    const graph = read(
      "\uFEFF" +
        JSON.stringify([
          edge,
          first,
          second,
          { data: { ...edge.data, id: "link", directed: false } },
        ]),
    );
    expect(graph.byId.get("0")).toMatchObject({ incoming: 1, outgoing: 0, undirected: 1 });
    expect(graph.byId.get("A")).toMatchObject({ incoming: 0, outgoing: 1, undirected: 1 });
    expect(networkMatches(graph, "A")[0]).toBe(graph.nodes[1]);
    expect(networkMatches(graph, "review")).toEqual([graph.nodes[1]]);
    expect(networkMatches(graph, "A-0")).toEqual([graph.edges[0]]);
    expect(networkPositions(graph.nodes).get("A")).toEqual({ x: 320, y: 160 });
  });

  it("falls back to a stable layout for missing or coincident positions", () => {
    const graph = read(
      JSON.stringify({
        nodes: [first, { ...second, position: first.position }, { data: { id: "third" } }],
      }),
    );
    const positions = networkPositions(graph.nodes);
    expect(positions).toEqual(networkPositions([...graph.nodes].reverse()));
    expect(new Set([...positions.values()].map((p) => JSON.stringify(p))).size).toBe(3);
  });

  it.each([
    ["invalid", "{"],
    ["invalid", JSON.stringify([{ data: {} }])],
    ["empty", JSON.stringify({ nodes: [] })],
    ["duplicate", JSON.stringify([first, { data: { id: "0" } }])],
    ["duplicate", JSON.stringify([first, second, { data: { ...edge.data, id: "A" } }])],
    ["endpoint", JSON.stringify([first, edge])],
    [
      "endpoint",
      JSON.stringify([first, second, edge, { data: { id: "other", source: "A-0", target: "A" } }]),
    ],
    ["limit", JSON.stringify(Array.from({ length: 1001 }, (_, id) => ({ data: { id } })))],
    [
      "limit",
      JSON.stringify([
        first,
        second,
        ...Array.from({ length: 3001 }, (_, i) => ({ data: { ...edge.data, id: "e" + i } })),
      ]),
    ],
  ])("rejects %s before rendering", (error, raw) => {
    expect(parseNetwork(raw)).toEqual({ error });
  });

  it("scopes quotes to the chosen element and the file content", () => {
    const graph = read(contents);
    const quote = networkQuote("notes/my graph.cyjs", graph, graph.edges[0]!, mSource);
    expect(quote).toContain("my%20graph.cyjs");
    expect(quote).toContain("ID A-0 · A → 0");
    expect(quote).not.toContain("2023");
    expect(quote).toContain(graph.revision.split(":")[1]!.slice(0, 16));
    expect(read(contents.replace("2023", "2024")).revision).not.toBe(graph.revision);
  });

  it("keeps file markup inert and accepts only validated IDs from the offline viewer", () => {
    const text = JSON.stringify({
      nodes: [
        {
          data: { id: "A", name: "</script><img>`[a](b)" },
          style: { url: "https://invalid.example" },
        },
      ],
    });
    const doc = mobileNetwork(text, "papers.cyjs", mSource, true);
    const locked = mobileNetwork(text, "papers.cyjs", mSource, false);
    if ("error" in doc || "error" in locked) throw new Error("Unable to preview test network");
    expect(doc.html).not.toContain("</script><img>");
    expect(doc.html).not.toContain("invalid.example");
    expect(doc.quote("A")).toContain("ID A");
    expect(doc.quote("A")).not.toContain("[a](b)");
    expect(doc.quote("missing")).toBeNull();
    expect(locked.quote("A")).toBeNull();
  });
});
