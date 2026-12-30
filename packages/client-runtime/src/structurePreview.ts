import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import { msg, type M } from "gt-i18n";
import { networkLabels, quoteValue, scientificViewer } from "./scientificViewers.ts";

export const structureLabels = {
  compound: msg("Compound"),
  protein: msg("Protein structure"),
  genome: msg("Genome annotations"),
};
const labels = {
  ...structureLabels,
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

interface Compound {
  title: string;
  format: "smi" | "sdf";
  source: string;
  properties: [string, string][];
}
interface Residue {
  title: string;
  name: string;
  chain: string;
  number: string;
  hetero: boolean;
  serials: number[];
}
interface Feature {
  title: string;
  chromosome: string;
  type: string;
  start: number;
  end: number;
  strand: string;
  location?: string;
  segments?: { start: number; end: number }[];
}
export type StructureData =
  | { kind: "compound"; rows: Compound[] }
  | { kind: "protein"; rows: Residue[]; pdb: string; model: string }
  | { kind: "genome"; rows: Feature[] };
export interface StructurePosition {
  revision: string;
  index: number;
  camera?: number[];
  sticks?: boolean;
}
export interface StructureInput {
  data: StructureData;
  labels: Record<keyof typeof labels, string>;
  allowQuote: boolean;
  dark: boolean | null;
  previous: StructurePosition | null;
}

type Result = StructureData | { error: "invalid" | "limit" };

function compounds(text: string, smiles: boolean): Result {
  const rows: Compound[] = [];
  if (smiles) {
    for (const line of text.split("\n")) {
      const match = /^(\S+)(?:\s+(.+))?$/.exec(line.trim());
      if (!match || match[1]!.startsWith("#") || /^smiles$/i.test(match[1]!)) continue;
      const source = match[1]!;
      rows.push({ title: match[2] || source, source, format: "smi", properties: [] });
      if (rows.length > 2000) return { error: "limit" };
    }
  } else {
    // A blank title is a valid first line of a molfile. Never trim its header.
    for (const record of text.split(/^\${4}[ \t]*(?:\n|$)/m)) {
      if (!record.trim()) continue;
      const lines = record.split("\n");
      const end = lines.findIndex((line) => /^M  END\s*$/.test(line));
      const properties: Compound["properties"] = [];
      if (end >= 0) {
        for (let i = end + 1; i < lines.length; i++) {
          const key = /^>\s*<([^>]+)>/.exec(lines[i]!)?.[1];
          if (!key) continue;
          const start = ++i;
          while (i < lines.length && lines[i]!.trim()) i++;
          properties.push([key, lines.slice(start, i).join("\n")]);
        }
      }
      const title =
        lines[0]?.trim() ||
        properties.find(([key]) => /^(name|id)$/i.test(key))?.[1] ||
        `#${rows.length + 1}`;
      rows.push({
        title,
        format: "sdf",
        source: end < 0 ? "" : lines.slice(0, end + 1).join("\n") + "\n",
        properties,
      });
      if (rows.length > 2000) return { error: "limit" };
    }
  }
  return rows.length ? { kind: "compound", rows } : { error: "invalid" };
}

function protein(text: string): Result {
  const residues = new Map<string, Residue>();
  const serials = new Set<number>();
  const lines: string[] = [];
  for (const line of text.split("\n")) {
    const tag = line.slice(0, 6).trim();
    if (tag === "ENDMDL" || tag === "END") break;
    if (["HELIX", "SHEET", "TER", "CONECT"].includes(tag)) lines.push(line);
    if (tag !== "ATOM" && tag !== "HETATM") continue;
    if (line[16] !== " " && line[16] !== "A") continue;
    const serial = Number(line.slice(6, 11));
    const name = line.slice(17, 20).trim();
    const chain = line.slice(21, 22).trim();
    const number = line.slice(22, 27).trim();
    const hetero = tag === "HETATM";
    const coords = [30, 38, 46].map((offset) => line.slice(offset, offset + 8).trim());
    if (
      !name ||
      !/^-?\d+[A-Za-z]?$/.test(number) ||
      !/^\d+$/.test(line.slice(6, 11).trim()) ||
      serial <= 0 ||
      serials.has(serial) ||
      coords.some((value) => !value || !Number.isFinite(Number(value)))
    )
      return { error: "invalid" };
    if (serials.size >= 12000) return { error: "limit" };
    serials.add(serial);
    lines.push(line);
    const key = JSON.stringify([chain, number, name, hetero]);
    const row = residues.get(key) ?? {
      title: `${chain || "·"} / ${name} ${number}`,
      chain,
      number,
      name,
      hetero,
      serials: [],
    };
    row.serials.push(serial);
    residues.set(key, row);
  }
  if (!residues.size) return { error: "invalid" };
  const model = /^MODEL +([0-9]+)/m.exec(text)?.[1] ?? "";
  return { kind: "protein", pdb: lines.join("\n"), model, rows: Array.from(residues.values()) };
}

// GenBank feature tables can span lines. Keep joined segments separate, and never
// interpret an external accession or an unknown location as a local interval.
function genBank(text: string): Result {
  const rows: Feature[] = [];
  for (const record of text.split(/^\/\/[ \t]*$/m)) {
    if (!record.trim()) continue;
    const locus = /^LOCUS\s+(\S+)\s+(\d+)\s+bp\b/im.exec(record);
    const table = record.split(/^FEATURES[^\n]*\n/m)[1]?.split(/^(?:ORIGIN|CONTIG)\b/m)[0];
    if (!locus || !table) return { error: "invalid" };
    for (const block of table.split(/(?=^ {5}\S)/m)) {
      if (!block.trim()) continue;
      const type = block.slice(5, 21).trim();
      if (type === "source") continue;
      const location = block
        .slice(21)
        .split(/^ {21}\//m, 1)[0]!
        .replace(/\s/g, "");
      const reverse = /^complement\((.+)\)$/.exec(location);
      const region = reverse?.[1] ?? location;
      const pieces = /^join\((.+)\)$/.exec(region)?.[1]?.split(",") ?? [region];
      if (pieces.length > 500) return { error: "limit" };
      const segments = [];
      for (const piece of pieces) {
        const range = /^[<>]?(\d+)(?:\.\.[<>]?(\d+))?$/.exec(piece);
        if (!range) return { error: "invalid" };
        const start = Number(range[1]);
        const end = Number(range[2] ?? range[1]);
        if (start < 1 || !Number.isSafeInteger(end) || end < start || end > Number(locus[2]))
          return { error: "invalid" };
        segments.push({ start, end });
      }
      const title =
        /^ {21}\/(?:gene|label|locus_tag|product)="?([^"\n]+)/m.exec(block)?.[1] ?? type;
      rows.push({
        chromosome: locus[1]!,
        title,
        type,
        segments,
        location,
        strand: reverse ? "-" : "+",
        start: Math.min(...segments.map((s) => s.start)),
        end: Math.max(...segments.map((s) => s.end)),
      });
      if (rows.length > 5000) return { error: "limit" };
    }
  }
  return rows.length ? { kind: "genome", rows } : { error: "invalid" };
}

function features(text: string, bed: boolean): Result {
  const rows: Feature[] = [];
  for (const line of text.split("\n")) {
    if (line.startsWith("##FASTA")) break;
    if (!line.trim() || line.startsWith("#") || (bed && /^(browser|track) /.test(line))) continue;
    const cols = line.split("\t");
    const chromosome = cols[0];
    const left = cols[bed ? 1 : 3];
    const right = cols[bed ? 2 : 4];
    if (
      !chromosome ||
      (!bed && cols.length !== 9) ||
      !left ||
      !right ||
      !/^\d+$/.test(left) ||
      !/^\d+$/.test(right)
    )
      return { error: "invalid" };
    // BED uses zero-based, half-open intervals. GFF and the UI are one-based, inclusive.
    const start = Number(left) + (bed ? 1 : 0);
    const end = Number(right);
    const strand = cols[bed ? 5 : 6] || ".";
    if (
      start < 1 ||
      end < start ||
      !Number.isSafeInteger(end) ||
      !["+", "-", ".", "?"].includes(strand)
    )
      return { error: "invalid" };
    const type = bed ? "BED" : cols[2]!;
    const id = bed
      ? cols[3]
      : (/(?:^|;)Name=([^;]+)/.exec(cols[8]!)?.[1] ?? /(?:^|;)ID=([^;]+)/.exec(cols[8]!)?.[1]);
    const title = id && id !== "." ? id : `${chromosome}:${start}–${end}`;
    rows.push({ title, chromosome, start, end, type, strand });
    if (rows.length > 5000) return { error: "limit" };
  }
  return rows.length ? { kind: "genome", rows } : { error: "invalid" };
}

export function parseStructure(path: string, contents: string): Result {
  if (contents.length > 1_048_576) return { error: "limit" };
  const text = contents.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  switch (scientificViewer(path)?.kind) {
    case "compound":
      return compounds(text, /\.(smi|smiles)$/i.test(path));
    case "protein":
      return protein(text);
    case "genome":
      if (/\.(gb|gbk|genbank)$/i.test(path)) return genBank(text);
      return features(text, /\.bed$/i.test(path));
    default:
      return { error: "invalid" };
  }
}

export function structureDocument(
  path: string,
  contents: string,
  m: M,
  script: string,
  allowQuote: boolean,
  dark: boolean | null = null,
  saved?: StructurePosition,
) {
  const data = parseStructure(path, contents);
  if ("error" in data) return { error: m(labels[data.error]) } as const;
  const translated = Object.fromEntries(
    Object.entries(labels).map(([key, value]) => [key, m(value)]),
  ) as StructureInput["labels"];
  const revision = fileContentRevision(contents);
  const previous = saved?.revision === revision && data.rows[saved.index] ? saved : null;
  const input: StructureInput = { data, labels: translated, allowQuote, dark, previous };
  const json = JSON.stringify(input).replaceAll("<", "\\u003c");
  // Both browser and native clients load the same locally bundled document. Only the
  // fixed script can run. Embedded files are JSON data, never source for an HTML fragment.
  const html = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
</head><body><script id="study" type="application/json">${json}</script>
<script>${script.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
  function quote(id: string) {
    if (!allowQuote || !/^\d+$/.test(id)) return null;
    const index = Number(id);
    const row = input.data.rows[index];
    if (!row) return null;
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
    fields.push(`SHA-256 ${revision.split(":")[1]!.slice(0, 16)}…`);
    return `${serializeComposerFileLink(path)} \`${fields.join(" · ")}\` `;
  }
  return { html, revision, quote, count: data.rows.length, title: translated[data.kind] } as const;
}
