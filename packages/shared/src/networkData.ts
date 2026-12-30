import { fileContentRevision } from "./fileContentRevision.ts";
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
type NetworkResult =
  | { readonly graph: Network }
  | { readonly error: "invalid" | "empty" | "duplicate" | "endpoint" | "limit" };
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
