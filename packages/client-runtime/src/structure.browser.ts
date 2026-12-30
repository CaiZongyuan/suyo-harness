// One isolated browsing context per file. The desktop iframe and both native WebViews own
// their WebGL context, library listeners and document lifetime together.
import { createViewer, type AtomSpec, type GLViewer } from "3dmol";
import { Molecule } from "openchemlib";
import type { StructureData, StructureInput } from "./structurePreview.ts";

const input: StructureInput = JSON.parse(document.getElementById("study")!.textContent!);
const { data, labels, allowQuote } = input;
const dark = input.dark ?? matchMedia("(prefers-color-scheme: dark)").matches;
document.documentElement.classList.toggle("dark", dark);
document.title = labels[data.kind];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}
function button(label: string, action: () => void, text = label) {
  const node = el("button", text);
  node.setAttribute("aria-label", label);
  node.title = label;
  node.onclick = action;
  return node;
}
const style = el(
  "style",
  `
  :root { color-scheme:light; --ink:#302b24;--page:#faf8f3;--paper:#fffefa;--line:#ded6c6;--muted:#726857;--gold:#875f1b;--soft:#f3ecda;--green:#356955;--blue:#527ca6 }
  :root.dark { color-scheme:dark; --ink:#f1ecdf;--page:#211e19;--paper:#2b2720;--line:#50493c;--muted:#b9af9a;--gold:#e7bd74;--soft:#443721;--green:#85cfac;--blue:#94bce4 }
  * {box-sizing:border-box}
  body {margin:0; background:var(--page);color:var(--ink);font:14px/1.45 system-ui,sans-serif; padding:14px;display:flex;flex-direction:column;gap:12px;min-height:100vh;font-variant-numeric:tabular-nums}
  header,nav,section,footer {display:flex;flex-wrap:wrap;align-items:center;gap:6px}
  header {justify-content:space-between;font-size:13px;color:var(--muted)}
  header b {font-size:16px;color:var(--ink)}
  button,input,select {border:1px solid var(--line);border-radius:9px;background:var(--paper);color:inherit;min-height:34px;min-width:0;padding:6px 10px;font:inherit}
  button {cursor:pointer;font-weight:560} button:hover,button[aria-pressed=true] {background:var(--soft);color:var(--gold);border-color:var(--gold)}
  button:focus-visible,select:focus-visible,input:focus-visible {outline:2px solid var(--gold);outline-offset:1px}
  button:disabled {opacity:.4;cursor:default}
  input {flex:1 1 120px}select {flex:2 1 155px;max-width:100%;text-overflow:ellipsis}
  main {position:relative;display:grid;place-items:center;overflow:hidden;isolation:isolate;min-height:225px;height:clamp(225px,44vh,560px);flex:1 0 auto;border-radius:14px;border:1px solid var(--line);background:var(--paper)}
  main img {display:block;position:absolute;width:91%;height:87%;object-fit:contain;transform-origin:center;user-select:none}
  .dark main img {filter:invert(1) hue-rotate(180deg) brightness(1.35)}
  nav {font-size:13px}nav button {min-width:34px}
  footer {justify-content:space-between}footer strong {flex:1;min-width:110px;overflow-wrap:anywhere;font-size:15px}
  footer button,footer button:hover {background:var(--gold);color:var(--paper);border-color:transparent}
  dl {margin:0;border:1px solid var(--line);border-radius:12px;background:var(--paper);overflow:hidden;font-size:13px}
  dl div {display:flex;gap:12px;justify-content:space-between;padding:8px 12px;overflow-wrap:anywhere}
  dl div+div {border-top:1px solid var(--line)}dt {color:var(--muted)} dd {margin:0;text-align:right;white-space:pre-wrap}
  p {color:var(--muted);margin:0;padding:8px 12px} [hidden]{display:none!important}
  .tracks {position:absolute;inset:0;overflow:auto;padding:14px 10px;display:flex;flex-direction:column;gap:4px}
  .track {position:relative;flex:none;width:100%;min-height:48px;display:block;text-align:left;font-size:12px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding:4px 8px 17px;border-color:transparent}
  .track i {position:absolute;bottom:6px;height:9px;min-width:3px;background:var(--green);border-radius:2px}
  .track[aria-pressed=true] i {background:var(--gold)}
  .axis {display:flex;justify-content:space-between;color:var(--muted);gap:6px;font-size:12px;border-bottom:1px solid var(--line);position:sticky;top:-14px;z-index:1;padding:6px 0;background:var(--paper)}
  @media(pointer:coarse) { button,input,select {min-height:42px} input {font-size:16px} }
`,
);
document.head.append(style);
const header = el("header");
const position = el("span");
header.append(el("b", labels[data.kind]), position);
const recordPicker = el("section");
const search = el("input");
search.type = "search";
search.placeholder = labels.search;
search.setAttribute("aria-label", labels.search);
const picker = el("select");
picker.setAttribute("aria-label", labels[data.kind]);
recordPicker.append(search, picker);
recordPicker.hidden = data.rows.length === 1;
const tools = el("nav");
const stage = el("main");
const footer = el("footer");
const name = el("strong");
const details = el("dl");
const quote = button(labels.cite, () => {
  if (!allowQuote || quote.disabled) return;
  const native = (window as Window & { ReactNativeWebView?: { postMessage: (id: string) => void } })
    .ReactNativeWebView;
  if (native) {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- React Native's bridge takes a single string, not a Window target.
    native.postMessage(String(selected));
    quote.textContent = labels.added;
  } else {
    window.parent.postMessage({ type: "suyo-structure-quote", id: String(selected) }, "*");
  }
});
quote.hidden = !allowQuote;
footer.append(name, quote);
document.body.append(header, recordPicker, tools, stage, footer, details);
let selected = input.previous?.index ?? 0;
function remember(camera?: number[], sticks?: boolean) {
  if (window.parent === window) return;
  window.parent.postMessage(
    { type: "suyo-structure-position", index: selected, camera, sticks },
    "*",
  );
}
function detail(key: string, value: string | number) {
  const row = el("div");
  row.append(el("dt", key), el("dd", String(value)));
  details.append(row);
}
function populate() {
  const term = search.value.toLowerCase().trim();
  picker.replaceChildren();
  for (const [index, record] of data.rows.entries()) {
    if (term && !record.title.toLowerCase().includes(term) && term !== String(index + 1)) continue;
    picker.add(new Option(`${index + 1} · ${record.title.slice(0, 140)}`, String(index)));
  }
  picker.disabled = !picker.length;
  if (!picker.length) picker.add(new Option(labels.noMatch, ""));
  else if (Array.from(picker.options).some((opt) => opt.value === String(selected)))
    picker.value = String(selected);
}
search.oninput = () => {
  populate();
  if (!picker.disabled) show(Number(picker.value));
};
search.onkeydown = (event) => {
  if (event.key === "Escape") {
    search.value = "";
    populate();
  }
};
picker.onchange = () => show(Number(picker.value));
function fromScene(index: number) {
  search.value = "";
  selected = index;
  populate();
  show(index);
}
function viewControls(zoom: (factor: number) => void, fit: () => void) {
  tools.append(
    button(labels.minus, () => zoom(0.8), "−"),
    button(labels.plus, () => zoom(1.25), "+"),
    button(labels.fit, fit),
  );
}

function compound(row: Extract<StructureData, { kind: "compound" }>["rows"][number]) {
  if (!row.source) throw new Error("Missing molecule");
  if ((row.format === "smi" && row.source.length > 1024) || row.source.length > 180000)
    throw new RangeError();
  const molecule =
    row.format === "smi" ? Molecule.fromSmiles(row.source) : Molecule.fromMolfile(row.source);
  if (!molecule.getAllAtoms()) throw new Error("Empty molecule");
  if (molecule.getAllAtoms() > 500) throw new RangeError();
  if (row.format === "sdf") molecule.inventCoordinates();
  molecule.validate();
  const formula = molecule.getMolecularFormula();
  const smiles = molecule.toIsomericSmiles();
  const image = el("img");
  image.alt = smiles;
  image.draggable = false;
  const svg = molecule.toSVG(960, 640, "compound", {
    autoCrop: true,
    autoCropMargin: 12,
    strokeWidth: 1.5,
  });
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  stage.replaceChildren(image);
  tools.replaceChildren();
  let scale = 1;
  function setScale(next: number) {
    scale = Math.min(4, Math.max(0.5, next));
    image.style.transform = `scale(${scale})`;
  }
  viewControls(
    (factor) => setScale(scale * factor),
    () => setScale(1),
  );
  detail(labels.formula, formula.formula);
  detail(labels.mass, `${formula.relativeWeight.toFixed(3)} g/mol`);
  let implicitH = 0;
  for (let index = 0; index < molecule.getAllAtoms(); index++) {
    implicitH += molecule.getImplicitHydrogens(index);
  }
  detail(
    labels.atoms,
    implicitH ? `${molecule.getAllAtoms()} + ${implicitH} H` : molecule.getAllAtoms(),
  );
  detail(labels.bonds, molecule.getAllBonds() + implicitH);
  detail("SMILES", smiles);
  for (const [key, value] of row.properties) detail(key, value);
}

function protein(model: Extract<StructureData, { kind: "protein" }>) {
  let viewer: GLViewer | undefined;
  const rowBySerial = new Map<number, number>();
  for (const [index, row] of model.rows.entries()) {
    for (const id of row.serials) rowBySerial.set(id, index);
  }
  const selectedAtoms = {
    predicate: (atom: AtomSpec) => rowBySerial.get(atom.serial!) === selected,
  };
  let asSticks = input.previous?.sticks ?? (model.rows.length < 4 || !model.pdb.includes(" CA "));
  const cartoon = button(labels.cartoon, () => {
    asSticks = false;
    paint();
  });
  const sticks = button(labels.sticks, () => {
    asSticks = true;
    paint();
  });
  function paint() {
    if (!viewer) return;
    sticks.setAttribute("aria-pressed", String(asSticks));
    cartoon.setAttribute("aria-pressed", String(!asSticks));
    viewer.setStyle(
      {},
      asSticks
        ? { stick: { radius: 0.17, colorscheme: "cyanCarbon" } }
        : { cartoon: { color: "spectrum" } },
    );
    viewer.setStyle(
      { hetflag: true },
      { stick: { radius: 0.22, colorscheme: "greenCarbon" }, sphere: { scale: 0.21 } },
    );
    viewer.setStyle({ resn: "HOH" }, {});
    viewer.setStyle(selectedAtoms, {
      stick: { radius: 0.26, color: "#cb8930" },
      sphere: { scale: 0.29, color: "#cb8930" },
    });
    viewer.render();
  }
  try {
    viewer = createViewer(stage, {
      backgroundColor: dark ? "#2b2720" : "#fffefa",
      antialias: true,
    });
    viewer.addModel(model.pdb, "pdb", { keepH: true });
    if (!viewer.selectedAtoms({}).length) throw new Error("Missing coordinates");
    viewer.setClickable({}, true, (atom: AtomSpec) => {
      const index = rowBySerial.get(atom.serial!);
      if (index !== undefined) fromScene(index);
    });
    tools.append(
      cartoon,
      sticks,
      button(labels.focus, () => viewer?.zoomTo(selectedAtoms).render()),
    );
    function fit() {
      // 3Dmol frames the vertical field of view. Keep both ends visible in narrow side panels.
      const aspect = stage.clientWidth / Math.max(1, stage.clientHeight);
      viewer
        ?.zoomTo()
        .zoom(0.92 * Math.min(1, aspect))
        .render();
    }
    viewControls((factor) => viewer?.zoom(factor).render(), fit);
    let restore = input.previous?.camera;
    viewer.setViewChangeCallback((camera: number[]) => remember(camera, asSticks));
    new ResizeObserver(() => {
      if (!stage.clientWidth || !stage.clientHeight) return;
      viewer?.resize();
      fit();
      if (restore) {
        viewer?.setView(restore);
        restore = undefined;
      }
    }).observe(stage);
  } catch {
    viewer = undefined;
    stage.replaceChildren(el("p", labels.missing3d));
  }
  return () => {
    const row = model.rows[selected]!;
    paint();
    if (model.model) detail("MODEL", model.model);
    detail(labels.chain, row.chain || "·");
    detail(row.hetero ? labels.hetero : labels.residue, `${row.name} ${row.number}`);
    detail(labels.atoms, row.serials.length);
  };
}

function annotations(model: Extract<StructureData, { kind: "genome" }>) {
  const track = el("div");
  track.className = "tracks";
  stage.append(track);
  let span = 0;
  function paint() {
    const focus = model.rows[selected]!;
    const same = model.rows.filter((row) => row.chromosome === focus.chromosome);
    const middle = (focus.start + focus.end) / 2;
    const start = span
      ? Math.max(1, Math.floor(middle - span / 2))
      : Math.min(...same.map((row) => row.start));
    const end = span ? start + span - 1 : Math.max(...same.map((row) => row.end));
    const width = end - start + 1;
    const axis = el("div");
    axis.className = "axis";
    axis.append(
      el("span", start.toLocaleString()),
      el("b", focus.chromosome),
      el("span", end.toLocaleString()),
    );
    track.replaceChildren(axis);
    let active: HTMLButtonElement | undefined;
    for (const [index, row] of model.rows.entries()) {
      if (row.chromosome !== focus.chromosome || row.end < start || row.start > end) continue;
      const label = `${row.title} · ${row.type} (${row.strand})`;
      const item = button(label, () => fromScene(index));
      item.className = "track";
      item.setAttribute("aria-pressed", String(index === selected));
      if (index === selected) active = item;
      for (const segment of row.segments ?? [row]) {
        if (segment.end < start || segment.start > end) continue;
        const bar = el("i");
        const first = Math.max(segment.start, start);
        bar.style.left = `${(100 * (first - start)) / width}%`;
        bar.style.width = `${(100 * (Math.min(segment.end, end) - first + 1)) / width}%`;
        if (row.strand === "+" || row.strand === "-") {
          bar.style.clipPath = "polygon(0 0, 92% 0, 100% 50%, 92% 100%, 0 100%)";
          if (row.strand === "-") bar.style.transform = "scaleX(-1)";
        }
        item.append(bar);
      }
      track.append(item);
    }
    if (active) track.scrollTop = Math.max(0, active.offsetTop - track.clientHeight / 2);
    tools.replaceChildren();
    viewControls(
      (factor) => {
        span = Math.max(1, Math.min(Number.MAX_SAFE_INTEGER, Math.round(width / factor)));
        paint();
      },
      () => {
        span = 0;
        paint();
      },
    );
  }
  return () => {
    const row = model.rows[selected]!;
    span = 0;
    paint();
    detail(labels.feature, row.type);
    detail(labels.region, `${row.chromosome}:${row.location ?? `${row.start}–${row.end}`}`);
    detail(labels.strand, row.strand);
    detail(
      "bp",
      (row.segments ?? [row]).reduce((length, part) => length + part.end - part.start + 1, 0),
    );
  };
}

const render =
  data.kind === "protein"
    ? protein(data)
    : data.kind === "genome"
      ? annotations(data)
      : () => compound(data.rows[selected]!);
function show(index: number) {
  const row = data.rows[index];
  if (!row) return;
  selected = index;
  position.textContent = `${selected + 1} / ${data.rows.length}`;
  name.textContent = row.title;
  details.replaceChildren();
  quote.textContent = labels.cite;
  quote.disabled = false;
  try {
    render();
    if (data.kind !== "protein") remember();
  } catch (error) {
    quote.disabled = true;
    tools.replaceChildren();
    stage.replaceChildren(el("p", error instanceof RangeError ? labels.limit : labels.invalid));
  }
}
populate();
show(selected);
