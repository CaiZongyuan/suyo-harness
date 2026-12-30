import { mSource } from "gt-i18n";
import { describe, expect, it } from "vite-plus/test";
import { mobileNetwork } from "./mobileNetwork.ts";
import { hasCompoundTable, parseStructure, structureDocument } from "./structurePreview.ts";
import { handleStructureAction, moleculeCopyPath } from "./structureActions.ts";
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
  it("uses original record numbers and IDs for same-name compounds, including after a blank SMILES cell", () => {
    const file =
      '\uFEFFcompound_id;name;canonical_smiles;note\n001;Same;CC;"two\nlines"\n002;Missing;;skip\n003;Same;CCO;sample';
    const doc = structureDocument("study.csv", file, mSource, "", true);
    if ("error" in doc) throw new Error(doc.error);
    expect(doc.count).toBe(3);
    expect(doc.quote("0")).toContain("compound_id 001");
    expect(doc.quote("1")).toBeNull();
    expect(doc.quote("2", "O#3")).toContain(
      "#3 · Same · CCO · compound_id 003 · Selected atoms (OCL) O#3",
    );
    expect(doc.quote("2", "O#3`[external]")).toBeNull();
    expect(hasCompoundTable("sample.tsv", "name\tSMILES\nEthanol\tCCO")).toBe(true);
    expect(hasCompoundTable("sample.csv", "name,value\nCCO,42")).toBe(false);
    expect(hasCompoundTable("sample.csv", "SMILES,isomeric_smiles\nCC,CCO")).toBe(false);
    expect(hasCompoundTable("sample.csv", 'SMILES,title\nCC,"cut off')).toBe(false);
    expect(hasCompoundTable("sample.csv", "SMILES\n" + "CC\n".repeat(2001))).toBe(false);
  });

  it("rejects stale, out-of-scope or read-only structure messages before a workspace write", async () => {
    expect(moleculeCopyPath("runs/set.sdf", "sample-2.mol")).toBe("runs/sample-2.mol");
    for (const name of ["../escaped.mol", "folder/out.mol", "..\\foo.mol", "x.sdf", "NUL.mol"])
      expect(moleculeCopyPath("runs/set.sdf", name)).toBeNull();
    const doc = structureDocument(
      "runs/set.smi",
      "CCO Ethanol",
      mSource,
      "",
      true,
      false,
      undefined,
      true,
    );
    if ("error" in doc) throw new Error(doc.error);
    const calls: string[] = [];
    const host: Parameters<typeof handleStructureAction>[2] = {
      path: "runs/set.smi",
      cwd: "/repo",
      write: async () => {
        calls.push("write");
        throw new Error("unexpected write");
      },
      open: () => calls.push("open"),
      remember: () => calls.push("remember"),
      quote: () => calls.push("quote"),
      reply: () => calls.push("reply"),
    };
    const request = {
      type: "suyo-structure-save",
      index: 0,
      revision: doc.revision,
      fileName: "new.mol",
      contents: "Ethanol\nOCL\n\n  0 V3000\nM  V30 BEGIN CTAB\nM  END\n",
    };
    await handleStructureAction(doc, { ...request, revision: "old" }, host);
    await handleStructureAction(doc, { ...request, index: 1 }, host);
    await handleStructureAction({ ...doc, canSave: false }, JSON.stringify(request), host);
    expect(calls).toEqual([]);
    await handleStructureAction(doc, { ...request, contents: "non-structure" }, host);
    await handleStructureAction(doc, { ...request, fileName: "../new.mol" }, host);
    expect(calls).toEqual(["reply", "reply"]);
  });

  it("keeps multi-record SDF properties, including blank molfile titles, aligned", () => {
    const source =
      "\nOCL\n\ncounts\nM  END\n> <Name>\nFirst\n\n$$$$\nSecond\nOCL\n\ncounts\nM  END\n$$$$\n";
    const study = parseStructure("set.SDF", source.replaceAll("\n", "\r\n"));
    expect(study).toMatchObject({
      kind: "compound",
      rows: [
        { title: "First", source: "\nOCL\n\ncounts\nM  END\n", properties: [["Name", "First"]] },
        { title: "Second", properties: [] },
      ],
    });
  });

  it("names the selected record in a draft and keeps structure file markup inert", () => {
    const source = "SMILES name\nCCO Ethanol\nC Methane</script><img>";
    const doc = structureDocument("test.smi", source, mSource, "", true);
    if ("error" in doc) throw new Error(doc.error);
    expect(doc.html).not.toContain("</script><img>");
    expect(doc.quote("1")).toContain("#2 · Methane");
    expect(doc.quote("1")).not.toContain("Ethanol");
    expect(doc.quote("not a row")).toBeNull();
    expect(doc.quote("2")).toBeNull();
    const locked = structureDocument("test.smi", source, mSource, "", false);
    if ("error" in locked) throw new Error(locked.error);
    expect(locked.quote("0")).toBeNull();
  });

  it("keeps PDB chains, insertion codes and hetero groups distinct in the first model", () => {
    const atom = "ATOM      1  CA  GLY A  10       1.500   2.000   0.000  1.00 10.00           C";
    const file = [
      "MODEL        1",
      atom,
      atom.replace("  1  CA", "  2  CA").replace("A  10 ", "A  10A"),
      atom.replace("ATOM      1", "HETATM    3").replace("GLY A", "LIG B"),
      "ENDMDL",
      atom,
    ].join("\n");
    expect(parseStructure("sample.pdb", file)).toMatchObject({
      kind: "protein",
      rows: [
        { chain: "A", number: "10", serials: [1] },
        { chain: "A", number: "10A", serials: [2] },
        { chain: "B", hetero: true, serials: [3] },
      ],
    });
    expect(parseStructure("sample.pdb", atom.replace("1.500", "apple"))).toEqual({
      error: "invalid",
    });
  });

  it("normalizes BED and GFF3 coordinates, including a one-base interval", () => {
    const expected = { chromosome: "chrDemo", start: 1, end: 1, strand: "-", title: "marker" };
    expect(parseStructure("example.bed", "chrDemo\t0\t1\tmarker\t0\t-")).toMatchObject({
      rows: [expected],
    });
    expect(
      parseStructure(
        "example.gff3",
        "##gff-version 3\nchrDemo\tdemo\tgene\t1\t1\t.\t-\t.\tID=1;Name=marker\n##FASTA\n>demo",
      ),
    ).toMatchObject({ rows: [expected] });
    expect(parseStructure("example.bed", "chrDemo\t10\t5")).toEqual({ error: "invalid" });
    expect(parseStructure("example.gff3", "x".repeat(1048577))).toEqual({ error: "limit" });
  });

  it("shows only annotated GenBank intervals and keeps gaps in joined features", () => {
    const file = [
      "LOCUS       demo 80 bp DNA",
      "FEATURES             Location/Qualifiers",
      "     source          1..80",
      "     gene            complement(join(10..15,",
      "                     25..33))",
      '                     /gene="Example"',
      "ORIGIN",
      "//",
    ].join("\n");
    expect(parseStructure("annotated.gb", file)).toMatchObject({
      rows: [
        {
          chromosome: "demo",
          title: "Example",
          strand: "-",
          segments: [
            { start: 10, end: 15 },
            { start: 25, end: 33 },
          ],
        },
      ],
    });
    expect(parseStructure("annotated.gb", file.replace("25..33", "25..83"))).toEqual({
      error: "invalid",
    });
  });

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
