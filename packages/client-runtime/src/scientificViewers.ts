import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import type { Network, NetworkNode, NetworkItem, NetworkPoint } from "@t3tools/shared/networkData";
import { msg, type M } from "gt-i18n";

export { scientificViewer, type ScientificViewerKind } from "@t3tools/shared/scientificFiles";
export {
  parseNetwork,
  type Network,
  type NetworkPoint,
  type NetworkNode,
  type NetworkEdge,
  type NetworkItem,
} from "@t3tools/shared/networkData";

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
