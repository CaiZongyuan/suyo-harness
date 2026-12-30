import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import { msg, type M } from "gt-i18n";

// Keep file recognition independent of renderer bundles and of the preview browser.
const viewers = [
  { kind: "compound", extensions: ["smi", "smiles", "mol", "sdf"] },
  { kind: "protein", extensions: ["pdb", "ent"] },
  { kind: "genome", extensions: ["bed", "gff", "gff3", "gb", "gbk", "genbank"] },
  { kind: "network", extensions: ["cyjs"] },
] as const;
export type ScientificViewerKind = (typeof viewers)[number]["kind"];
export function scientificViewer(path: string | null) {
  if (!path) return undefined;
  const extension = /\.([^./\\]+)$/.exec(path)?.[1]?.toLowerCase();
  return viewers.find((viewer) => viewer.extensions.some((ext) => ext === extension));
}

export const networkErrors = {
  invalid: msg("Invalid network. Check the JSON and element IDs in the source."),
  empty: msg("This network has no nodes."),
  duplicate: msg("Each node and edge needs a unique ID."),
  endpoint: msg("An edge refers to a missing node."),
  limit: msg(
    "Network preview supports up to 1,000 nodes and 3,000 edges. Open the source to inspect this file.",
  ),
};

export const networkLabels = {
  title: msg("Network"),
  nodes: msg("Nodes"),
  edges: msg("Edges"),
  node: msg("Node"),
  edge: msg("Edge"),
  incoming: msg("Incoming"),
  outgoing: msg("Outgoing"),
  undirected: msg("Undirected"),
  source: msg("Source"),
  target: msg("Target"),
  search: msg("Find a node or edge"),
  fit: msg("Fit graph"),
  plus: msg("Zoom in"),
  minus: msg("Zoom out"),
  labels: msg("Labels"),
  hint: msg("Select a node or edge to inspect it."),
  cite: msg("Quote selection"),
  added: msg("Quoted in draft"),
  clear: msg("Clear selection"),
  changed: msg("The file changed. Select again to quote the new version."),
  noMatch: msg("No matches"),
};

interface NetworkElement {
  readonly id: string;
  readonly label: string;
  readonly attributes: ReadonlyArray<readonly [string, string]>;
}
export type NetworkPoint = { readonly x: number; readonly y: number };
export interface NetworkNode extends NetworkElement {
  readonly kind: "node";
  readonly position: NetworkPoint | null;
  readonly group: string;
  incoming: number;
  outgoing: number;
  undirected: number;
}
export interface NetworkEdge extends NetworkElement {
  readonly kind: "edge";
  readonly source: string;
  readonly target: string;
  readonly directed: boolean;
}
export type NetworkItem = NetworkNode | NetworkEdge;
export interface Network {
  readonly revision: string;
  readonly nodes: readonly NetworkNode[];
  readonly edges: readonly NetworkEdge[];
  readonly byId: ReadonlyMap<string, NetworkItem>;
}
type NetworkResult = { readonly graph: Network } | { readonly error: keyof typeof networkErrors };
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
function elementId(raw: unknown) {
  if (typeof raw === "number" && Number.isSafeInteger(raw)) return String(raw);
  return typeof raw === "string" &&
    raw.trim() &&
    raw.length <= 256 &&
    !/[\u0000-\u001f\u007f]/.test(raw)
    ? raw
    : null;
}
function scalar(value: unknown) {
  return typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
    ? String(value)
    : "";
}
function elementData(id: string, data: Record<string, unknown>): NetworkElement {
  const label =
    scalar(data.label) ||
    scalar(data.name) ||
    scalar(data.shared_name) ||
    scalar(data["shared name"]) ||
    id;
  const attributes = Object.entries(data).flatMap(([key, value]) => {
    if (key === "id" || key === "source" || key === "target") return [];
    const text = scalar(value);
    return text ? [[key, text] as const] : [];
  });
  return { id, label, attributes };
}

/** Parse data only. Never pass file-defined styles, layouts, classes or actions to a renderer. */
export function parseNetwork(contents: string): NetworkResult {
  let document: unknown;
  try {
    document = JSON.parse(contents.replace(/^\uFEFF/, ""));
  } catch {
    return { error: "invalid" };
  }
  const elements = isObject(document) ? (document.elements ?? document) : document;
  const nodes: NetworkNode[] = [];
  const edges: NetworkEdge[] = [];
  const byId = new Map<string, NetworkItem>();
  const batches: Array<{ kind: "node" | "edge" | "mixed"; items: readonly unknown[] }> = [];
  if (Array.isArray(elements)) batches.push({ kind: "mixed", items: elements });
  else if (
    isObject(elements) &&
    Array.isArray(elements.nodes) &&
    (elements.edges === undefined || Array.isArray(elements.edges))
  ) {
    batches.push(
      { kind: "node", items: elements.nodes },
      { kind: "edge", items: elements.edges ?? [] },
    );
  } else return { error: "invalid" };
  for (const batch of batches) {
    for (const entry of batch.items) {
      if (!isObject(entry) || !isObject(entry.data)) return { error: "invalid" };
      const data = entry.data;
      const id = elementId(data.id);
      if (id === null) return { error: "invalid" };
      if (byId.has(id)) return { error: "duplicate" };
      const hasEndpoint = "source" in data || "target" in data;
      const edge =
        batch.kind === "edge" ||
        (batch.kind === "mixed" &&
          (entry.group === "edges" || (entry.group === undefined && hasEndpoint)));
      if (entry.group !== undefined && entry.group !== (edge ? "edges" : "nodes"))
        return { error: "invalid" };
      if (edge) {
        const source = elementId(data.source),
          target = elementId(data.target);
        if (source === null || target === null) return { error: "endpoint" };
        const directed =
          data.directed ?? entry.directed ?? (isObject(document) ? document.directed : undefined);
        const item: NetworkEdge = {
          ...elementData(id, data),
          kind: "edge",
          source,
          target,
          directed: directed !== false && directed !== 0 && directed !== "false",
        };
        edges.push(item);
        byId.set(id, item);
      } else {
        const p = entry.position;
        const position =
          isObject(p) &&
          typeof p.x === "number" &&
          Number.isFinite(p.x) &&
          typeof p.y === "number" &&
          Number.isFinite(p.y)
            ? { x: p.x, y: p.y }
            : null;
        const item: NetworkNode = {
          ...elementData(id, data),
          kind: "node",
          position,
          group: scalar(data.group) || scalar(data.cluster) || scalar(data.type),
          incoming: 0,
          outgoing: 0,
          undirected: 0,
        };
        nodes.push(item);
        byId.set(id, item);
      }
      if (nodes.length > 1000 || edges.length > 3000) return { error: "limit" };
    }
  }
  if (!nodes.length) return { error: "empty" };
  for (const edge of edges) {
    const source = byId.get(edge.source),
      target = byId.get(edge.target);
    if (source?.kind !== "node" || target?.kind !== "node") return { error: "endpoint" };
    if (edge.directed) {
      source.outgoing++;
      target.incoming++;
    } else {
      source.undirected++;
      if (source !== target) target.undirected++;
    }
  }
  return { graph: { nodes, edges, byId, revision: fileContentRevision(contents) } };
}

export function networkMatches(graph: Network, query: string) {
  const value = query.trim();
  const exact = graph.byId.get(value);
  const term = value.toLowerCase();
  const matches = [...graph.nodes, ...graph.edges].filter(
    (item) =>
      item !== exact &&
      (item.id.toLowerCase().includes(term) || item.label.toLowerCase().includes(term)),
  );
  if (exact) matches.unshift(exact);
  return matches;
}

/** Keep source coordinates proportional. For unpositioned files use deterministic rings by degree. */
export function networkPositions(nodes: readonly NetworkNode[]) {
  const positions = new Map<string, NetworkPoint>();
  const xs = nodes.map((n) => n.position?.x ?? 0),
    ys = nodes.map((n) => n.position?.y ?? 0);
  const minX = Math.min(...xs),
    minY = Math.min(...ys);
  const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY);
  if (nodes.every((n) => n.position) && Number.isFinite(span) && span > 0) {
    const size = Math.max(320, Math.sqrt(nodes.length) * 78);
    for (const node of nodes) {
      positions.set(node.id, {
        x: ((node.position!.x - minX) / span) * size,
        y: ((node.position!.y - minY) / span) * size,
      });
    }
    return positions;
  }
  const degree = (n: NetworkNode) => n.incoming + n.outgoing + n.undirected;
  const sorted = [...nodes].sort((a, b) => degree(b) - degree(a) || a.id.localeCompare(b.id));
  if (sorted.length === 1 || (sorted.length > 1 && degree(sorted[0]!) > degree(sorted[1]!)))
    positions.set(sorted.shift()!.id, { x: 0, y: 0 });
  let offset = 0;
  for (let ring = 1; offset < sorted.length; ring++) {
    const count = Math.min(8 * ring, sorted.length - offset);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * 2 * Math.PI - Math.PI / 2;
      positions.set(sorted[offset + i]!.id, {
        x: 125 * ring * Math.cos(angle),
        y: 125 * ring * Math.sin(angle),
      });
    }
    offset += count;
  }
  return positions;
}

export function quoteValue(value: string) {
  // Keep file-defined markup and line breaks inside the single inline quotation.
  return JSON.stringify(value)
    .slice(1, -1)
    .replaceAll("`", "\\u0060")
    .replaceAll("[", "\\u005b")
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e");
}

/** A readable draft with a short content fingerprint. It does not resolve a historical file. */
export function networkQuote(path: string, graph: Network, item: NetworkItem, m: M) {
  const fields = [m(networkLabels[item.kind])];
  if (item.label !== item.id) fields.push(quoteValue(item.label.slice(0, 160)));
  fields.push(`ID ${quoteValue(item.id)}`);
  if (item.kind === "edge") {
    fields.push(
      `${quoteValue(item.source)} ${item.directed ? "→" : "─"} ${quoteValue(item.target)}`,
    );
  } else {
    fields.push(
      `${m(networkLabels.incoming)} ${item.incoming}`,
      `${m(networkLabels.outgoing)} ${item.outgoing}`,
    );
    if (item.undirected) fields.push(`${m(networkLabels.undirected)} ${item.undirected}`);
  }
  const digest = graph.revision.slice(graph.revision.indexOf(":") + 1);
  fields.push(`SHA-256 ${digest.slice(0, 16)}…`);
  return `${serializeComposerFileLink(path)} \`${fields.join(" · ")}\` `;
}
