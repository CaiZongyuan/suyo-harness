import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../../../project/ProjectService.ts";
import * as WorkspaceFileSystem from "../../../workspace/WorkspaceFileSystem.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const common = {
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [McpInvocationContext.McpInvocationContext],
};

const Capabilities = Tool.make("aidd_capabilities", {
  ...common,
  description:
    "SUYO AIDD tools and interactive viewers. Use for questions about available research tools (科研工具).",
  parameters: Schema.Struct({ language: Schema.optional(Schema.Literals(["zh", "en"])) }),
  success: Schema.Struct({
    product: Schema.String,
    tools: Schema.Array(Schema.Struct({ name: Schema.String, purpose: Schema.String })),
    viewers: Schema.Array(
      Schema.Struct({ formats: Schema.Array(Schema.String), actions: Schema.String }),
    ),
    example: Schema.String,
  }),
});

const Computed = Schema.Struct({
  formula: Schema.String,
  molarMassGPerMol: Schema.Number,
  smiles: Schema.String,
  explicitAtoms: Schema.Int,
  implicitH: Schema.Int,
  bonds: Schema.Int,
});

const Compound = Tool.make("aidd_compound", {
  ...common,
  description:
    "Calculate a small molecule's formula, molar mass (g/mol), isomeric SMILES and atom/bond counts locally. includeMol returns 2D MOL text for a file tool to save. 小分子化合物、分子式、摩尔质量。",
  parameters: Schema.Struct({
    smiles: Schema.NonEmptyString.check(Schema.isMaxLength(1024)),
    includeMol: Schema.optional(Schema.Boolean),
  }),
  success: Schema.Struct({
    engine: Schema.String,
    computed: Computed,
    mol: Schema.optional(Schema.String),
  }),
});

const Inspect = Tool.make("aidd_inspect", {
  ...common,
  description:
    "Inspect a relative workspace path (≤1 MiB). MOL/SDF/SMILES or CSV/TSV with one SMILES column, PDB residues, BED/GFF/GenBank features, CYJS nodes/edges. Filter by query or select original 1-based record. revision accepts a previous fingerprint. 结构文件、蛋白质、基因注释、网络图。",
  parameters: Schema.Struct({
    path: Schema.NonEmptyString.check(Schema.isMaxLength(4096)),
    record: Schema.optional(Schema.Int.check(Schema.isGreaterThan(0))),
    query: Schema.optional(Schema.NonEmptyString.check(Schema.isMaxLength(160))),
    revision: Schema.optional(Schema.NonEmptyString.check(Schema.isMaxLength(90))),
  }),
  success: Schema.Struct({
    path: Schema.String,
    revision: Schema.String,
    viewer: Schema.String,
    total: Schema.Int,
    matched: Schema.Int,
    records: Schema.Array(
      Schema.Struct({
        record: Schema.Int,
        title: Schema.String,
        source: Schema.Record(Schema.String, Schema.Unknown),
        computed: Schema.optional(Computed),
        error: Schema.optional(Schema.String),
      }),
    ),
    notice: Schema.optional(Schema.String),
  }),
  dependencies: [
    ...common.dependencies,
    ThreadManagementService.ThreadManagementService,
    ProjectService.ProjectService,
    WorkspaceFileSystem.WorkspaceFileSystem,
  ],
});

export const AiddToolkit = Toolkit.make(
  Capabilities.annotate(Tool.Readonly, true)
    .annotate(Tool.Destructive, false)
    .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients),
  Compound.annotate(Tool.Readonly, true)
    .annotate(Tool.Destructive, false)
    .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients),
  Inspect.annotate(Tool.Readonly, true)
    .annotate(Tool.Destructive, false)
    .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients),
);
