import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import { parseStructure, type StructureData } from "@t3tools/shared/scientificFiles";
export {
  hasCompoundTable,
  parseStructure,
  type StructureData,
} from "@t3tools/shared/scientificFiles";
import { isHostPath } from "@t3tools/shared/path";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import { msg, type M } from "gt-i18n";
import { networkLabels, quoteValue } from "./scientificViewers.ts";

export const structureLabels = {
  compound: msg("Compound"),
  protein: msg("Protein structure"),
  genome: msg("Genome annotations"),
  structures: msg("Molecular structures"),
};
const labels = {
  ...structureLabels,
  edit: msg("Edit structure"),
  copy: msg("Save MOL copy"),
  cancel: msg("Cancel"),
  discard: msg("Discard edits"),
  fileName: msg("File name"),
  saving: msg("Saving..."),
  saved: msg("Copy saved"),
  conflict: msg("File already exists. Choose another name."),
  badName: msg("Enter a file name ending in .mol without a folder path."),
  failed: msg("Could not save the copy. Your edits are still here."),
  invalidEdit: msg("Check the edited structure before saving."),
  selectedAtoms: msg("Selected atoms"),
  unsaved: msg("Unsaved changes"),
  computed: msg("Calculated properties"),
  original: msg("Source properties"),
  records: msg("Records"),
  name: msg("Name"),
  formula: msg("Molecular formula"),
  mass: msg("Molar mass"),
  atoms: msg("Atoms"),
  bonds: msg("Bonds"),
  residue: msg("Residue"),
  chain: msg("Chain"),
  hetero: msg("Hetero group"),
  cartoon: msg("Cartoon"),
  sticks: msg("Sticks"),
  focus: msg("Focus selection"),
  fit: msg("Fit view"),
  strand: msg("Strand"),
  region: msg("Region"),
  feature: msg("Feature"),
  search: msg("Find a record"),
  invalid: msg("Cannot display this record. Check the file format in the source."),
  limit: msg("This file exceeds the interactive preview limit. Open the source to inspect it."),
  missing3d: msg("3D rendering is unavailable. You can still inspect the records below."),
  cite: networkLabels.cite,
  added: networkLabels.added,
  noMatch: networkLabels.noMatch,
  plus: networkLabels.plus,
  minus: networkLabels.minus,
};

export interface StructurePosition {
  revision: string;
  index: number;
  camera?: number[];
  sticks?: boolean;
  draft?: { mol: string; fileName: string };
}
export interface StructureInput {
  data: StructureData;
  labels: Record<keyof typeof labels, string>;
  allowQuote: boolean;
  dark: boolean | null;
  previous: StructurePosition | null;
  revision: string;
  copyStem: string | null;
}

export function structureDocument(
  path: string,
  contents: string,
  m: M,
  script: string,
  allowQuote: boolean,
  dark: boolean | null = null,
  saved?: StructurePosition,
  canSave = false,
) {
  const data = parseStructure(path, contents);
  if ("error" in data) return { error: m(labels[data.error]) } as const;
  const translated = Object.fromEntries(
    Object.entries(labels).map(([key, value]) => [key, m(value)]),
  ) as StructureInput["labels"];
  const revision = fileContentRevision(contents);
  const previous = saved?.revision === revision && data.rows[saved.index] ? saved : null;
  const copyStem =
    canSave && data.kind === "compound" && !isHostPath(path)
      ? path
          .slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1)
          .replace(/\.[^.]+$/, "")
          .replace(/[^\p{L}\p{N}_-]/gu, "-")
          .slice(0, 60) || "compound"
      : null;
  const input: StructureInput = {
    data,
    labels: translated,
    allowQuote,
    dark,
    previous,
    revision,
    copyStem,
  };
  const json = JSON.stringify(input).replaceAll("<", "\\u003c");
  // Both browser and native clients load the same locally bundled document. Only the
  // fixed script can run. Embedded files are JSON data, never source for an HTML fragment.
  const html = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
</head><body><script id="study" type="application/json">${json}</script>
<script>${script.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
  function quote(id: string, atoms?: string) {
    if (!allowQuote || !/^\d+$/.test(id)) return null;
    const index = Number(id);
    const row = input.data.rows[index];
    if (!row) return null;
    if ("source" in row && !row.source) return null;
    const fields = [
      translated[input.data.kind],
      `#${index + 1}`,
      quoteValue(row.title.slice(0, 160)),
    ];
    if (input.data.kind === "protein" && input.data.model) fields.push(`MODEL ${input.data.model}`);
    if ("chromosome" in row)
      fields.push(
        quoteValue(
          `${row.chromosome}:${row.location ?? `${row.start}–${row.end}`} (${row.strand})`.slice(
            0,
            280,
          ),
        ),
      );
    if ("format" in row && row.format === "smi" && row.title !== row.source)
      fields.push(quoteValue(row.source.slice(0, 160)));
    if ("serials" in row) fields.push(`${translated.atoms} ${row.serials.length}`);
    if ("properties" in row) {
      const identity = row.properties.find(
        ([key, value]) => value && /^(compound[ _-]?id|id|pubchem[ _-]?cid|cid)$/i.test(key.trim()),
      );
      if (identity) fields.push(quoteValue(identity.join(" ").slice(0, 120)));
      if (atoms) {
        if (atoms.length > 5000 || !/^[A-Z][a-z]?#\d{1,3}(, [A-Z][a-z]?#\d{1,3})*$/.test(atoms))
          return null;
        fields.push(`${translated.selectedAtoms} (OCL) ${atoms}`);
      }
    }
    fields.push(`SHA-256 ${revision.split(":")[1]!.slice(0, 16)}…`);
    return `${serializeComposerFileLink(path)} \`${fields.join(" · ")}\` `;
  }
  return {
    html,
    revision,
    quote,
    count: data.rows.length,
    title: translated[data.kind],
    canSave: copyStem !== null,
  } as const;
}
