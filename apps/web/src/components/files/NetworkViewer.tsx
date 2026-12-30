import {
  networkErrors,
  networkLabels,
  networkMatches,
  networkPositions,
  networkQuote,
  type Network,
  type NetworkItem,
  type NetworkPoint,
  type scientificViewer,
} from "@t3tools/client-runtime/scientific-viewers";
import cytoscape, { type Core } from "cytoscape";
import { useGT, useMessages } from "gt-react";
import { CrosshairIcon, MinusIcon, PlusIcon, QuoteIcon, TagsIcon, XIcon } from "lucide-react";
import { use, useEffect, useEffectEvent, useRef, useState } from "react";
import { useComposerHandleContext } from "~/composerHandleContext";
import { useTheme } from "~/hooks/useTheme";
import { observeResize } from "~/lib/observeResize";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { dismissChatOverlaysIn } from "../chat/dismissChatOverlaysIn";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { toastManager } from "../ui/toast";
import { createPositionMemory, PreviewPositionKey } from "./previewPosition";

interface Viewport {
  width: number;
  height: number;
  positions: Map<string, NetworkPoint>;
  zoom: number;
  pan: NetworkPoint;
}
interface SavedView {
  revision: string;
  selected: string | null;
  labels: boolean;
  viewport?: Viewport;
}
const views = createPositionMemory<SavedView>(16);
const light = ["#38745e", "#49759c", "#ae7834", "#9c556c", "#7562a2"];
const dark = ["#80c6ac", "#88b9e0", "#edbd76", "#e696ab", "#bda1ef"];

function fitGraph(cy: Core) {
  const padding = Math.min(32, cy.width() * 0.07, cy.height() * 0.1);
  cy.fit(undefined, padding);
  if (cy.zoom() > 1.7) cy.zoom(1.7).center();
}

function mountGraph(
  container: HTMLDivElement,
  graph: Network,
  night: boolean,
  saved: Viewport | undefined,
) {
  const palette = night ? dark : light;
  const ink = night ? "#efeae0" : "#2a2620";
  const paper = night ? "#292420" : "#fbfaf6";
  const accent = night ? "#f2c277" : "#91641e";
  const positions = saved?.positions ?? networkPositions(graph.nodes);
  const groups = new Map(
    [...new Set(graph.nodes.map((n) => n.group))]
      .sort()
      .map((name, i) => [name, palette[i % palette.length]!]),
  );
  // The engine only receives the display fields, never source style/action objects.
  const cy = cytoscape({
    container,
    boxSelectionEnabled: false,
    selectionType: "single",
    minZoom: 0.015,
    maxZoom: 8,
    layout: { name: "preset", fit: false },
    elements: {
      nodes: graph.nodes.map((node) => ({
        data: { id: node.id, caption: node.label.slice(0, 50), color: groups.get(node.group) },
        position: positions.get(node.id)!,
      })),
      edges: graph.edges.map((edge) => ({
        data: { id: edge.id, source: edge.source, target: edge.target },
        classes: edge.directed ? "directed" : "",
      })),
    },
    style: [
      {
        selector: "node",
        style: {
          width: 32,
          height: 32,
          "background-color": "data(color)",
          "border-color": paper,
          "border-width": 2,
          label: "data(caption)",
          color: ink,
          "font-size": 12,
          "font-family": "system-ui, sans-serif",
          "text-valign": "bottom",
          "text-margin-y": 5,
          "text-outline-color": paper,
          "text-outline-width": 2,
          "min-zoomed-font-size": 7,
        },
      },
      {
        selector: "edge",
        style: {
          width: 1.8,
          "curve-style": "bezier",
          "line-color": night ? "#928b7d" : "#aba390",
          "target-arrow-color": night ? "#928b7d" : "#aba390",
          "arrow-scale": 0.85,
        },
      },
      { selector: "edge.directed", style: { "target-arrow-shape": "triangle" } },
      { selector: ".quiet", style: { opacity: 0.23 } },
      { selector: "node.unlabelled", style: { label: "" } },
      {
        selector: "node:selected",
        style: {
          "border-color": accent,
          "border-width": 4,
          "font-weight": 700,
          label: "data(caption)",
        },
      },
      {
        selector: "edge:selected",
        style: { width: 4, "line-color": accent, "target-arrow-color": accent },
      },
    ],
  });
  if (saved && saved.width === container.clientWidth && saved.height === container.clientHeight) {
    cy.viewport({ zoom: saved.zoom, pan: saved.pan });
  } else {
    fitGraph(cy);
  }
  return cy;
}

function paintSelection(cy: Core, item: NetworkItem | undefined, labels: boolean) {
  cy.batch(() => {
    cy.nodes().toggleClass("unlabelled", !labels);
    cy.elements().removeClass("quiet").unselect();
    if (!item) return;
    const focus = cy.getElementById(item.id);
    const near =
      item.kind === "node" ? focus.closedNeighborhood() : focus.union(focus.connectedNodes());
    cy.elements().difference(near).addClass("quiet");
    focus.select();
  });
}

function NetworkCanvas({
  graph,
  path,
  scope,
}: {
  graph: Network;
  path: string;
  scope: string | null;
}) {
  const m = useMessages();
  const gt = useGT();
  const { resolvedTheme } = useTheme();
  const composer = useComposerHandleContext();
  const view = useOwnerWindow();
  const container = useRef<HTMLDivElement>(null);
  const engine = useRef<Core | null>(null);
  const [previous] = useState(() => views.get(scope));
  const [selected, setSelected] = useState(
    previous?.revision === graph.revision ? previous.selected : null,
  );
  const [labels, setLabels] = useState(
    previous?.revision === graph.revision ? previous.labels : graph.nodes.length <= 80,
  );
  const [query, setQuery] = useState("");
  const item = selected === null ? undefined : graph.byId.get(selected);
  const paintInitial = useEffectEvent((cy: Core) => paintSelection(cy, item, labels));
  const matches = query.trim() ? networkMatches(graph, query) : [];
  const changed = previous !== undefined && previous.revision !== graph.revision;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- own the imperative Cytoscape instance and release its canvases and listeners with the file tab
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const last = views.get(scope);
    const cy = mountGraph(
      el,
      graph,
      resolvedTheme === "dark",
      last?.revision === graph.revision ? last.viewport : undefined,
    );
    engine.current = cy;
    paintInitial(cy);
    cy.on("tap", (event) => setSelected(event.target === cy ? null : event.target.id()));
    let width = el.clientWidth;
    let height = el.clientHeight;
    const stop = observeResize(el, () => {
      if (!el.clientWidth || !el.clientHeight) return;
      if (width === el.clientWidth && height === el.clientHeight) return;
      width = el.clientWidth;
      height = el.clientHeight;
      cy.resize();
      fitGraph(cy);
    });
    return () => {
      stop();
      const positions = new Map<string, NetworkPoint>();
      cy.nodes().forEach((n) => {
        positions.set(n.id(), { ...n.position() });
      });
      views.set(scope, {
        revision: graph.revision,
        viewport: { width, height, positions, zoom: cy.zoom(), pan: { ...cy.pan() } },
        selected: cy.$(":selected")[0]?.id() ?? null,
        labels: !cy.nodes().first().hasClass("unlabelled"),
      });
      engine.current = null;
      cy.destroy();
    };
  }, [scope, graph, resolvedTheme]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- update the external graph after a search, keyboard action or tap
  useEffect(() => {
    if (engine.current) paintSelection(engine.current, item, labels);
    // A dialog can hand its file to a panel before the dialog has unmounted.
    views.set(scope, { revision: graph.revision, selected, labels });
  }, [scope, graph.revision, selected, item, labels]);

  function choose(entry: NetworkItem) {
    setSelected(entry.id);
    setQuery("");
    const cy = engine.current;
    if (!cy) return;
    const focus = cy.getElementById(entry.id);
    const bounds = focus.renderedBoundingBox();
    if (bounds.x1 < 0 || bounds.y1 < 0 || bounds.x2 > cy.width() || bounds.y2 > cy.height()) {
      cy.center(focus);
    }
  }
  function zoom(factor: number) {
    const cy = engine.current;
    if (cy)
      cy.zoom({
        level: cy.zoom() * factor,
        renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
      });
  }
  function cite(entry: NetworkItem) {
    const inserted = composer?.current?.insertTextAtEnd(networkQuote(path, graph, entry, m), {
      ensureLeadingBoundary: true,
    });
    if (!inserted) {
      toastManager.add({
        type: "error",
        title: gt`Unable to add to chat`,
        description: gt`The chat isn't ready to accept input right now.`,
      });
      return;
    }
    dismissChatOverlaysIn(view);
    toastManager.add({ type: "success", title: m(networkLabels.added) });
  }
  return (
    <section
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-auto p-3 text-sm"
      data-suyo-network=""
      data-selected={selected ?? undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
          <span>
            {m(networkLabels.nodes)} <b className="text-foreground">{graph.nodes.length}</b>
          </span>
          <span>
            {m(networkLabels.edges)} <b className="text-foreground">{graph.edges.length}</b>
          </span>
        </div>
        <div className="flex items-center gap-0.5">
          <Button
            size="icon-sm"
            variant={labels ? "secondary" : "ghost"}
            aria-label={m(networkLabels.labels)}
            aria-pressed={labels}
            onClick={() => setLabels(!labels)}
          >
            <TagsIcon />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={m(networkLabels.minus)}
            onClick={() => zoom(1 / 1.25)}
          >
            <MinusIcon />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={m(networkLabels.plus)}
            onClick={() => zoom(1.25)}
          >
            <PlusIcon />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={m(networkLabels.fit)}
            onClick={() => engine.current && fitGraph(engine.current)}
          >
            <CrosshairIcon />
          </Button>
        </div>
      </div>
      <div className="relative">
        <Input
          type="search"
          placeholder={m(networkLabels.search)}
          aria-label={m(networkLabels.search)}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter" && matches[0]) {
              event.preventDefault();
              choose(matches[0]);
            }
            if (event.key === "Escape" && query) {
              event.stopPropagation();
              setQuery("");
            }
          }}
        />
        {query.trim() && (
          <div className="absolute inset-x-0 top-full z-10 mt-1 max-h-52 overflow-auto rounded-xl border bg-popover p-1 shadow-lg">
            {matches.length === 0 && (
              <p className="p-2 text-xs text-muted-foreground">{m(networkLabels.noMatch)}</p>
            )}
            {matches.slice(0, 50).map((entry) => (
              <button
                type="button"
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg p-2 text-start text-xs hover:bg-muted focus-visible:bg-muted"
                key={entry.id}
                onClick={() => choose(entry)}
              >
                <span className="text-muted-foreground">{m(networkLabels[entry.kind])}</span>
                <span className="min-w-0 flex-1 truncate" dir="auto">
                  {entry.label}
                </span>
                <span className="max-w-1/3 truncate text-muted-foreground">{entry.id}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div
        ref={container}
        className="relative min-h-48 min-w-0 flex-1 overflow-hidden rounded-xl border bg-card"
        aria-label={m(networkLabels.title)}
        role="img"
      />
      {item ? (
        <div className="flex max-h-[42%] shrink-0 flex-col gap-2" data-network-inspector="">
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate font-semibold" dir="auto">
              {item.label}
            </span>
            {composer && (
              <Button size="sm" onClick={() => cite(item)}>
                <QuoteIcon />
                {m(networkLabels.cite)}
              </Button>
            )}
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={m(networkLabels.clear)}
              onClick={() => setSelected(null)}
            >
              <XIcon />
            </Button>
          </div>
          <dl className="min-h-0 divide-y overflow-auto rounded-xl border bg-card px-3 text-xs">
            <div className="flex justify-between gap-2 py-2">
              <dt className="text-muted-foreground">{m(networkLabels[item.kind])}</dt>
              <dd className="wrap-anywhere" dir="auto">
                {item.id}
              </dd>
            </div>
            {item.kind === "node" ? (
              <div className="flex flex-wrap gap-3 py-2 tabular-nums">
                <dt>{m(networkLabels.incoming)}</dt>
                <dd>{item.incoming}</dd>
                <dt>{m(networkLabels.outgoing)}</dt>
                <dd>{item.outgoing}</dd>
                {item.undirected > 0 && (
                  <>
                    <dt>{m(networkLabels.undirected)}</dt>
                    <dd>{item.undirected}</dd>
                  </>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 py-1">
                {[item.source, item.target].map((id, i) => (
                  <div className="min-w-0 flex-1" key={i === 0 ? "source" : "target"}>
                    <dt className="text-muted-foreground">
                      {m(i === 0 ? networkLabels.source : networkLabels.target)}
                    </dt>
                    <dd>
                      <Button
                        className="max-w-full"
                        size="xs"
                        variant="ghost"
                        onClick={() => choose(graph.byId.get(id)!)}
                      >
                        <span className="truncate">{id}</span>
                      </Button>
                    </dd>
                  </div>
                ))}
              </div>
            )}
            {item.attributes.map(([key, value]) => (
              <div className="flex justify-between gap-3 py-2 wrap-anywhere" key={key}>
                <dt className="text-muted-foreground" dir="auto">
                  {key}
                </dt>
                <dd className="text-end" dir="auto">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        <p role="status" className="text-xs text-muted-foreground">
          {m(changed ? networkLabels.changed : networkLabels.hint)}
        </p>
      )}
    </section>
  );
}

export default function NetworkViewer({
  contents,
  path,
  viewer,
}: {
  contents: string;
  path: string;
  viewer: NonNullable<ReturnType<typeof scientificViewer>>;
}) {
  const scope = use(PreviewPositionKey);
  const m = useMessages();
  const result = viewer.parse(contents);
  if ("error" in result)
    return (
      <p role="alert" className="p-5 text-sm text-muted-foreground">
        {m(networkErrors[result.error])}
      </p>
    );
  return (
    <NetworkCanvas
      key={JSON.stringify([scope, result.graph.revision])}
      graph={result.graph}
      path={path}
      scope={scope}
    />
  );
}
