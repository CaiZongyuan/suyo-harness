import type { M } from "gt-i18n";
import {
  networkLabels,
  networkErrors,
  networkPositions,
  networkQuote,
  parseNetwork,
} from "./scientificViewers.ts";

// Both native shells have an offline WebView. Send only an element ID back to the host;
// the draft is always built from the original, validated selection in the native process.
type NetworkDocument =
  | { readonly error: string }
  | {
      readonly html: string;
      readonly revision: string;
      readonly quote: (id: string) => string | null;
    };

export function mobileNetwork(
  contents: string,
  path: string,
  m: M,
  allowQuote: boolean,
): NetworkDocument {
  const parsed = parseNetwork(contents);
  if ("error" in parsed) return { error: m(networkErrors[parsed.error]) };
  const { graph } = parsed;
  const positions = networkPositions(graph.nodes);
  const data = {
    nodes: graph.nodes.map((n) => ({ ...n, ...positions.get(n.id) })),
    edges: graph.edges,
    labels: Object.fromEntries(
      Object.entries(networkLabels).map(([key, value]) => [key, m(value)]),
    ),
    allowQuote,
  };
  const json = JSON.stringify(data).replaceAll("<", "\\u003c");
  return {
    revision: graph.revision,
    html: String.raw`<!doctype html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"
    />
    <style>
      * {
        box-sizing: border-box;
      }
      body {
        margin: 0;
        padding: 12px;
        color: #2a2620;
        background: #fbfaf6;
        font: 14px system-ui;
        --key: #82601c;
        --edge: #d7cdbb;
        --node: #397964;
        --paper: #fbfaf6;
      }
      @media (prefers-color-scheme: dark) {
        body {
          color: #efeae0;
          background: #292420;
          --key: #d2ac66;
          --edge: #625948;
          --node: #85cfaf;
          --paper: #292420;
        }
      }
      header,
      nav {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }
      header {
        justify-content: space-between;
      }
      button,
      input {
        font: inherit;
        color: inherit;
        padding: 8px 10px;
        background: var(--paper);
        border: 1px solid var(--edge);
        border-radius: 9px;
        min-height: 38px;
      }
      input {
        width: 100%;
        margin: 8px 0;
      }
      button[aria-pressed="true"],
      #quote {
        color: var(--paper);
        background: var(--key);
      }
      canvas {
        display: block;
        width: 100%;
        height: clamp(230px, 47vh, 540px);
        border: 1px solid var(--edge);
        border-radius: 12px;
        touch-action: none;
      }
      #matches {
        max-height: 135px;
        overflow: auto;
      }
      #matches button {
        display: block;
        width: 100%;
        overflow-wrap: anywhere;
        text-align: start;
      }
      #caption {
        font-weight: 600;
        overflow-wrap: anywhere;
      }
      #detail {
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        line-height: 1.6;
      }
    </style>
  </head>
  <body>
    <header>
      <span id="size"></span>
      <nav>
        <button id="minus">−</button><button id="plus">+</button><button id="fit"></button
        ><button id="labels"></button>
      </nav>
    </header>
    <input id="search" type="search" />
    <div id="matches"></div>
    <canvas id="graph"></canvas>
    <p id="caption" role="status"></p>
    <nav><button id="quote" hidden></button><button id="clear" hidden></button></nav>
    <p id="detail"></p>
    <script type="application/json" id="data">
      ${json}
    </script>
    <script>
      const el = (id) => document.getElementById(id);
      const { nodes, edges, labels, allowQuote } = JSON.parse(el("data").textContent);
      const canvas = el("graph"),
        ctx = canvas.getContext("2d");
      const all = nodes.concat(edges),
        byId = new Map(all.map((n) => [n.id, n]));
      const colors = getComputedStyle(document.body);
      let scale = 1,
        dx = 0,
        dy = 0,
        selected = null,
        names = nodes.length <= 80,
        drag;
      for (const id of ["fit", "labels", "quote", "clear"])
        el(id).textContent = labels[id === "quote" ? "cite" : id];
      for (const id of ["minus", "plus"]) el(id).setAttribute("aria-label", labels[id]);
      canvas.setAttribute("aria-label", labels.title);
      el("size").textContent =
        labels.nodes + " " + nodes.length + " · " + labels.edges + " " + edges.length;
      el("search").placeholder = labels.search;
      const pos = (n) => ({ x: n.x * scale + dx, y: n.y * scale + dy });
      function fit() {
        const xs = nodes.map((n) => n.x),
          ys = nodes.map((n) => n.y);
        const left = Math.min(...xs),
          right = Math.max(...xs),
          top = Math.min(...ys),
          bottom = Math.max(...ys);
        scale = Math.min(
          (canvas.clientWidth - 68) / Math.max(1, right - left),
          (canvas.clientHeight - 68) / Math.max(1, bottom - top),
          2,
        );
        dx = (canvas.clientWidth - (left + right) * scale) / 2;
        dy = (canvas.clientHeight - (top + bottom) * scale) / 2;
        draw();
      }
      function draw() {
        const dpr = Math.min(2, devicePixelRatio || 1);
        if (
          canvas.width !== canvas.clientWidth * dpr ||
          canvas.height !== canvas.clientHeight * dpr
        ) {
          canvas.width = canvas.clientWidth * dpr;
          canvas.height = canvas.clientHeight * dpr;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
        const key = colors.getPropertyValue("--key"),
          lineColor = colors.getPropertyValue("--edge"),
          nodeColor = colors.getPropertyValue("--node");
        for (const edge of edges) {
          const a = pos(byId.get(edge.source)),
            b = pos(byId.get(edge.target));
          ctx.lineWidth = selected === edge ? 3 : 1.6;
          ctx.strokeStyle = selected === edge ? key : lineColor;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          if (edge.directed) {
            const angle = Math.atan2(b.y - a.y, b.x - a.x);
            ctx.save();
            ctx.translate(b.x, b.y);
            ctx.rotate(angle);
            ctx.beginPath();
            ctx.moveTo(-17, -4);
            ctx.lineTo(-10, 0);
            ctx.lineTo(-17, 4);
            ctx.stroke();
            ctx.restore();
          }
        }
        ctx.font = "12px system-ui";
        ctx.textAlign = "center";
        for (const node of nodes) {
          const p = pos(node);
          ctx.beginPath();
          ctx.arc(p.x, p.y, selected === node ? 13 : 9, 0, Math.PI * 2);
          ctx.fillStyle = selected === node ? key : nodeColor;
          ctx.fill();
          if (names || selected === node) {
            ctx.fillStyle = colors.color;
            ctx.fillText(node.label.slice(0, 36), p.x, p.y + 26, 110);
          }
        }
        el("labels").setAttribute("aria-pressed", String(names));
      }
      function choose(item) {
        selected = item;
        el("caption").textContent = item ? labels[item.kind] + " · " + item.label : labels.hint;
        el("clear").hidden = !item;
        el("quote").hidden = !item || !allowQuote;
        el("quote").textContent = labels.cite;
        const info =
          item?.kind === "node"
            ? [
                [labels.incoming, item.incoming],
                [labels.outgoing, item.outgoing],
                [labels.undirected, item.undirected],
              ]
            : item
              ? [
                  [labels.source, item.source],
                  [labels.target, item.target],
                ]
              : [];
        el("detail").textContent = item
          ? [["ID", item.id], ...info, ...item.attributes].map((pair) => pair.join("  ")).join("\n")
          : "";
        draw();
      }
      function zoom(k) {
        if (scale * k > 10 || scale * k < 0.01) return;
        const x = canvas.clientWidth / 2,
          y = canvas.clientHeight / 2;
        dx = x + (dx - x) * k;
        dy = y + (dy - y) * k;
        scale *= k;
        draw();
      }
      el("minus").onclick = () => zoom(0.8);
      el("plus").onclick = () => zoom(1.25);
      el("fit").onclick = fit;
      el("labels").onclick = () => {
        names = !names;
        draw();
      };
      el("clear").onclick = () => choose(null);
      el("quote").onclick = () => {
        if (selected && allowQuote) {
          window.ReactNativeWebView.postMessage(selected.id);
          el("quote").textContent = labels.added;
        }
      };
      el("search").oninput = () => {
        const term = el("search").value.trim().toLowerCase(),
          list = el("matches");
        list.replaceChildren();
        if (!term) return;
        const exact = byId.get(el("search").value.trim());
        const matches = all.filter(
          (n) =>
            n !== exact &&
            (n.label.toLowerCase().includes(term) || n.id.toLowerCase().includes(term)),
        );
        if (exact) matches.unshift(exact);
        for (const n of matches.slice(0, 50)) {
          const button = document.createElement("button");
          button.textContent = labels[n.kind] + " · " + n.label + " (" + n.id + ")";
          button.onclick = () => {
            list.replaceChildren();
            el("search").value = "";
            fit();
            choose(n);
          };
          list.append(button);
        }
        if (!list.childElementCount) list.textContent = labels.noMatch;
      };
      el("search").onkeydown = (event) => {
        if (event.isComposing) return;
        if (event.key === "Enter") el("matches").querySelector("button")?.click();
        if (event.key === "Escape") {
          el("search").value = "";
          el("matches").replaceChildren();
        }
      };
      function hit(x, y) {
        const node = nodes.find((n) => {
          const p = pos(n);
          return Math.hypot(x - p.x, y - p.y) < 16;
        });
        return (
          node ||
          edges.find((e) => {
            const a = pos(byId.get(e.source)),
              b = pos(byId.get(e.target));
            const vx = b.x - a.x,
              vy = b.y - a.y;
            const t = Math.min(
              1,
              Math.max(0, ((x - a.x) * vx + (y - a.y) * vy) / (vx * vx + vy * vy || 1)),
            );
            return Math.hypot(a.x + t * vx - x, a.y + t * vy - y) < 9;
          })
        );
      }
      canvas.onpointerdown = (e) => {
        canvas.setPointerCapture(e.pointerId);
        drag = { x: e.offsetX, y: e.offsetY, item: hit(e.offsetX, e.offsetY), moved: false };
      };
      canvas.onpointermove = (e) => {
        if (!drag) return;
        const x = e.offsetX - drag.x,
          y = e.offsetY - drag.y;
        if (!drag.moved && Math.hypot(x, y) < 5) return;
        drag.moved = true;
        if (drag.item?.kind === "node") {
          drag.item.x += x / scale;
          drag.item.y += y / scale;
        } else {
          dx += x;
          dy += y;
        }
        drag.x = e.offsetX;
        drag.y = e.offsetY;
        draw();
      };
      canvas.onpointerup = () => {
        if (drag && !drag.moved) choose(drag.item);
        drag = null;
      };
      canvas.onpointercancel = () => {
        drag = null;
      };
      new ResizeObserver(fit).observe(canvas);
      matchMedia("(prefers-color-scheme: dark)").addEventListener("change", draw);
      fit();
      choose(null);
    </script>
  </body>
</html>`,
    quote: (id: string) => {
      const item = graph.byId.get(id);
      return allowQuote && item ? networkQuote(path, graph, item, m) : null;
    },
  };
}
