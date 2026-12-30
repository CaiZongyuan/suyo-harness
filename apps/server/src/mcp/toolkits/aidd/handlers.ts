import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import { parseNetwork } from "@t3tools/shared/networkData";
import { isHostPath } from "@t3tools/shared/path";
import {
  parseStructure,
  scientificViewer,
  viewers,
  type Compound,
} from "@t3tools/shared/scientificFiles";
import * as Effect from "effect/Effect";
import type * as Tool from "effect/ai/Tool";
import { threadWorkspaceRoot } from "../../../project/threadWorkspaceRoot.ts";
import * as WorkspaceFileSystem from "../../../workspace/WorkspaceFileSystem.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { AiddToolkit } from "./tools.ts";

const invalid = (message: string) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message });

function capabilities(chinese: boolean) {
  const actions = {
    compound: chinese
      ? "二维结构、原子选择、编辑、另存 MOL 副本。CSV/TSV 中有唯一 SMILES 列时可切换到分子结构。"
      : "View 2D structures, select atoms, edit and save a MOL copy. CSV/TSV requires one SMILES column.",
    protein: chinese
      ? "三维查看蛋白质，选择链、残基和非标准基团，切换丝带或棒状图。"
      : "Inspect protein structures in 3D, select residues and hetero groups, switch cartoon and sticks.",
    genome: chinese
      ? "按坐标、链方向和片段浏览已有基因组注释。"
      : "Browse existing genome annotations by coordinates, strand and segments.",
    network: chinese
      ? "查看关系网络，选择节点或边并引用到对话草稿。"
      : "Browse network nodes and edges and quote a selection in the chat draft.",
  };
  return {
    product: "SUYO · AIDD",
    tools: [
      {
        name: "aidd_capabilities",
        purpose: chinese
          ? "查看科研工具、文件格式与交互入口。"
          : "List research tools, supported formats and viewer actions.",
      },
      {
        name: "aidd_compound",
        purpose: chinese
          ? "从 SMILES 计算分子式、摩尔质量、原子和键数，生成二维 MOL 文本。"
          : "Calculate molecular properties from SMILES and optionally generate 2D MOL text.",
      },
      {
        name: "aidd_inspect",
        purpose: chinese
          ? "读取项目科研文件，按记录号或关键词查找，区分原始属性与本地计算结果。"
          : "Read project science files by record or keyword. Keep source values separate from local calculations.",
      },
    ],
    viewers: viewers.map(({ kind, extensions }) => ({
      formats: kind === "compound" ? [...extensions, "csv", "tsv"] : extensions,
      actions: actions[kind],
    })),
    example: chinese
      ? "打开 compounds.csv，核对第二条记录的分子式和摩尔质量，附上可点开的原文件。"
      : "Check the formula and molar mass of record 2 in compounds.csv and link the original file.",
  };
}

// Load the chemistry engine only for a molecule request, never on chat startup.
const calculate = Effect.fn("aidd.calculate")(function* (
  row: Pick<Compound, "format" | "source">,
  includeMol = false,
) {
  const chemistry = yield* Effect.tryPromise({
    try: () => import("@t3tools/shared/chemistry"),
    catch: () =>
      new OrchestratorMcpFailure({
        code: "orchestration_error",
        message: "The local chemistry engine could not load.",
      }),
  });
  return yield* Effect.try({
    try: () => {
      const molecule = chemistry.readMolecule(row);
      const computed = chemistry.molecularProperties(molecule);
      const mol = includeMol ? molecule.toMolfileV3() : undefined;
      if (mol && mol.length > 16000) throw new RangeError();
      return { engine: "OpenChemLib", computed, ...(mol ? { mol } : {}) };
    },
    catch: (cause) =>
      invalid(
        cause instanceof RangeError
          ? "Molecule or requested output exceeds the preview limit."
          : "Invalid molecule. Check the input structure.",
      ),
  });
});

type Inspection = Tool.Parameters<typeof AiddToolkit.tools.aidd_inspect>;
interface RecordSummary {
  record: number;
  title: string;
  source: Record<string, unknown>;
  molecule?: Compound;
}
function summarize(path: string, contents: string) {
  const records: RecordSummary[] = [];
  if (scientificViewer(path)?.kind === "network") {
    const parsed = parseNetwork(contents);
    if ("error" in parsed) return null;
    for (const item of [...parsed.graph.nodes, ...parsed.graph.edges]) {
      const source =
        item.kind === "node"
          ? {
              id: item.id,
              kind: item.kind,
              incoming: item.incoming,
              outgoing: item.outgoing,
              undirected: item.undirected,
            }
          : {
              id: item.id,
              kind: item.kind,
              source: item.source,
              target: item.target,
              directed: item.directed,
            };
      records.push({ record: records.length + 1, title: item.label, source });
    }
    return { viewer: "network", records };
  }
  const data = parseStructure(path, contents);
  if ("error" in data) return null;
  for (const [index, row] of data.rows.entries()) {
    const base = { record: index + 1, title: row.title };
    if ("format" in row) {
      const properties = row.properties
        .slice(0, 8)
        .map(([key, value]) => [key.slice(0, 64), value.slice(0, 128)]);
      records.push({
        ...base,
        source: {
          properties,
          ...(row.format === "smi" ? { smiles: row.source } : {}),
          ...(row.properties.length > 8 ? { additionalProperties: row.properties.length - 8 } : {}),
        },
        molecule: row,
      });
    } else if ("serials" in row) {
      records.push({
        ...base,
        source: {
          chain: row.chain,
          name: row.name,
          number: row.number,
          hetero: row.hetero,
          atoms: row.serials.length,
        },
      });
    } else {
      records.push({
        ...base,
        source: {
          reference: row.chromosome.slice(0, 128),
          type: row.type.slice(0, 80),
          strand: row.strand,
          start: row.start,
          end: row.end,
          location: row.location?.slice(0, 200),
        },
      });
    }
  }
  return { viewer: data.kind, records };
}

export const inspectContents = Effect.fn("aidd.inspectContents")(function* (
  input: Inspection,
  contents: string,
) {
  const revision = fileContentRevision(contents);
  if (
    input.revision !== undefined &&
    input.revision !== revision &&
    !(
      /^[0-9a-f]{16,64}$/i.test(input.revision) &&
      revision.split(":")[1]!.startsWith(input.revision.toLowerCase())
    )
  ) {
    return yield* invalid(
      "File content changed. Select a record from the current revision before citing it.",
    );
  }
  const data = summarize(input.path, contents);
  if (!data)
    return yield* invalid(
      "Unsupported or invalid file. A compound table needs exactly one SMILES column.",
    );
  if (input.record !== undefined && input.record > data.records.length)
    return yield* invalid(`Choose a record between 1 and ${data.records.length}.`);
  const query = input.query?.trim().toLowerCase();
  const matches = data.records.filter(
    (row) =>
      (input.record === undefined || input.record === row.record) &&
      (!query ||
        row.title.toLowerCase().includes(query) ||
        JSON.stringify(row.source).toLowerCase().includes(query)),
  );
  const records = yield* Effect.forEach(
    matches.slice(0, 5),
    ({ record, title, source, molecule }) =>
      Effect.gen(function* () {
        const base = { record, title: title.slice(0, 160), source };
        if (!molecule) return base;
        const result = yield* Effect.result(calculate(molecule));
        return result._tag === "Success"
          ? { ...base, computed: result.success.computed }
          : { ...base, error: result.failure.message };
      }),
  );
  return {
    path: input.path,
    revision,
    viewer: data.viewer,
    total: data.records.length,
    matched: matches.length,
    records,
    ...(matches.length > records.length
      ? { notice: "First five matches. Narrow the query or pass an original record number." }
      : {}),
  };
});

export const layer = McpToolAccess.toLayer(AiddToolkit, {
  aidd_capabilities: McpToolAccess.readsAsCaller(({ language }) =>
    Effect.succeed(capabilities(language === "zh")),
  ),
  aidd_compound: McpToolAccess.readsAsCaller(({ smiles, includeMol }) =>
    calculate({ format: "smi", source: smiles.trim() }, includeMol),
  ),
  aidd_inspect: McpToolAccess.readsAsCaller((input) =>
    Effect.gen(function* () {
      if (
        isHostPath(input.path) ||
        (!scientificViewer(input.path) && !/\.(csv|tsv)$/i.test(input.path))
      )
        return yield* invalid("Use a relative project path to a supported science file.");
      const caller = yield* McpInvocationContext.requireThreadScope(
        yield* McpInvocationContext.McpInvocationContext,
        "aidd_inspect",
      );
      const cwd = yield* threadWorkspaceRoot(caller.thread.threadId);
      if (!cwd) return yield* invalid("Open a project before inspecting a file.");
      const workspace = yield* WorkspaceFileSystem.WorkspaceFileSystem;
      const file = yield* workspace
        .readFile({ cwd, relativePath: input.path }, { workspaceOnly: true })
        .pipe(Effect.mapError(() => invalid("Cannot read this file within the current project.")));
      if (file.truncated)
        return yield* invalid("The file exceeds the 1 MiB preview limit. Use a smaller file.");
      return yield* inspectContents(input, file.contents);
    }),
  ),
});
