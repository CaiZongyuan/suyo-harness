// One isolated browsing context per file. The desktop iframe and both native WebViews own
// their WebGL context, library listeners and document lifetime together.
import { createViewer, type AtomSpec, type GLViewer } from "3dmol";
import { CanvasEditor, Molecule } from "openchemlib";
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
  main > img {display:block;position:absolute;width:91%;height:87%;object-fit:contain;transform-origin:center;user-select:none}
  .dark main > img {filter:invert(1) hue-rotate(180deg) brightness(1.35)}
  main.compounds {height:clamp(185px,29vh,380px);min-height:185px}
  main.editing {min-height:395px;height:52vh;background:white;color-scheme:light}
  .editor {position:absolute;inset:0;touch-action:none;color:#24221e}
  .save {display:flex;gap:6px;flex-wrap:wrap;align-items:center}
  .save button, nav .edit {background:var(--gold);color:var(--paper);border-color:transparent}
  nav .edit {margin-inline-start:auto}
  .notice {padding:0;color:var(--gold);font-size:13px;overflow-wrap:anywhere}
  .notice:empty {display:none}
  .records {min-width:0;overflow:auto;max-height:clamp(136px,20vh,215px);border:1px solid var(--line);border-radius:10px;background:var(--paper)}
  table {border-collapse:separate;border-spacing:0;width:100%;font-size:12px;text-align:start;white-space:nowrap}
  th {position:sticky;top:0;background:var(--page);color:var(--muted);text-align:start}
  th,td {padding:0 9px;border-bottom:1px solid var(--line);max-width:190px;overflow:hidden;text-overflow:ellipsis}
  td {height:32px} tr:last-child td {border-bottom:0}
  tr[aria-selected=true] {color:var(--gold);background:var(--soft)}
  tbody tr {cursor:pointer} tbody tr:hover {box-shadow:inset 3px 0 var(--green)}
  table button {background:none;color:inherit;border:0;padding:0;min-height:30px;max-width:100%;overflow:hidden;text-overflow:ellipsis}
  .group {padding:7px 12px;color:var(--muted);font-weight:600;font-size:12px;background:var(--page);border-bottom:1px solid var(--line)}
  .compound-details div {padding:6px 12px}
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
  @media(pointer:coarse) {
    button,input,select,nav button,table button {min-height:50px;min-width:50px}
    input {font-size:16px}
    .records {max-height:212px}
  }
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
const notice = el("p");
notice.className = "notice";
notice.setAttribute("role", "status");
const saveBar = el("div");
saveBar.className = "save";
saveBar.hidden = true;
const footer = el("footer");
const name = el("strong");
const details = el("dl");
let selected = input.previous?.index ?? 0;
let atomSelection = "";
function send(type: string, fields: Record<string, unknown> = {}) {
  const message = { type, revision: input.revision, index: selected, ...fields };
  const native = (window as Window & { ReactNativeWebView?: { postMessage: (id: string) => void } })
    .ReactNativeWebView;
  if (native) {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- React Native's bridge takes a single string, not a Window target.
    native.postMessage(JSON.stringify(message));
  } else {
    window.parent.postMessage(message, "*");
  }
}
const quote = button(labels.cite, () => {
  if (!allowQuote || quote.disabled) return;
  send("suyo-structure-quote", { atoms: atomSelection });
  quote.textContent = labels.added;
});
quote.hidden = !allowQuote;
footer.append(name, quote);
const records = el("div");
records.className = "records";
records.hidden = true;
document.body.append(header, recordPicker, records, tools, stage, saveBar, notice, footer, details);
function remember(camera?: number[], sticks?: boolean) {
  send("suyo-structure-position", { camera, sticks });
}
function detail(key: string, value: string | number) {
  const row = el("div");
  row.append(el("dt", key), el("dd", String(value)));
  details.append(row);
}
type Compound = Extract<StructureData, { kind: "compound" }>["rows"][number];
function compoundRecords(rows: Compound[]) {
  const keys = new Set<string>();
  for (const row of rows) {
    for (const [key] of row.properties) {
      if (!/^(name|compound[ _-]?name|title|名称|化合物)$/i.test(key.trim())) keys.add(key);
      if (keys.size >= 10) break;
    }
    if (keys.size >= 10) break;
  }
  const headers = ["#", labels.name, ...keys];
  if (rows[0]?.format === "smi") headers.push("SMILES");
  const cells = rows.map((row, index) => {
    const values = new Map(row.properties);
    const rowCells = [
      String(index + 1),
      row.title,
      ...Array.from(keys, (key) => values.get(key) ?? ""),
    ];
    if (row.format === "smi") rowCells.push(row.source);
    return rowCells;
  });
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  const numeric = headers.map((_, i) =>
    cells.every((row) => !row[i]?.trim() || Number.isFinite(Number(row[i]))),
  );
  let column = 0;
  let direction = 1;
  const table = el("table");
  table.setAttribute("aria-label", labels.records);
  const head = table.createTHead().insertRow();
  const body = table.createTBody();
  records.append(table);
  records.hidden = false;
  const headersByIndex = headers.map((label, i) => {
    const th = el("th");
    th.scope = "col";
    const sort = button(label, () => {
      direction = column === i ? -direction : 1;
      column = i;
      populate();
    });
    th.append(sort);
    head.append(th);
    return { th, sort, label };
  });
  function mark(index: number) {
    body.querySelector('[aria-selected="true"]')?.setAttribute("aria-selected", "false");
    const tr = body.querySelector<HTMLTableRowElement>(`tr[data-record="${index}"]`);
    if (!tr) return;
    tr.setAttribute("aria-selected", "true");
    const top = tr.getBoundingClientRect().top - records.getBoundingClientRect().top;
    if (top < head.offsetHeight || top + tr.offsetHeight > records.clientHeight)
      records.scrollTop += top - head.offsetHeight;
  }
  return {
    mark,
    matches(term: string) {
      const indices = cells.flatMap((values, index) =>
        !term || values.some((value) => value.toLowerCase().includes(term)) ? [index] : [],
      );
      indices.sort((a, b) => {
        const left = cells[a]![column]!;
        const right = cells[b]![column]!;
        if (!left.trim() || !right.trim())
          return Number(!left.trim()) - Number(!right.trim()) || a - b;
        const order = numeric[column]
          ? Number(left) - Number(right)
          : collator.compare(left, right);
        return direction * order || a - b;
      });
      for (const [i, { th, sort, label }] of headersByIndex.entries()) {
        th.setAttribute(
          "aria-sort",
          i !== column ? "none" : direction === 1 ? "ascending" : "descending",
        );
        sort.textContent = label + (i !== column ? "" : direction === 1 ? " ↑" : " ↓");
      }
      const fragment = document.createDocumentFragment();
      for (const index of indices) {
        const tr = el("tr");
        tr.dataset.record = String(index);
        tr.onclick = () => {
          picker.value = String(index);
          show(index);
        };
        for (const [i, value] of cells[index]!.entries()) {
          const cell = tr.insertCell();
          if (i === 1) cell.append(el("button", value));
          else cell.textContent = value;
          cell.title = value;
        }
        fragment.append(tr);
      }
      body.replaceChildren(fragment);
      mark(selected);
      return indices;
    },
  };
}
const grid = data.kind === "compound" && data.rows.length > 1 ? compoundRecords(data.rows) : null;
function populate() {
  const term = search.value.toLowerCase().trim();
  picker.replaceChildren();
  const indices =
    grid?.matches(term) ??
    data.rows.flatMap((record, index) =>
      !term || record.title.toLowerCase().includes(term) || term === String(index + 1)
        ? [index]
        : [],
    );
  for (const index of indices) {
    const record = data.rows[index]!;
    picker.add(new Option(`${index + 1} · ${record.title.slice(0, 140)}`, String(index)));
  }
  picker.disabled = !picker.length;
  for (const node of [tools, stage, footer, details]) node.hidden = picker.disabled;
  if (grid) records.hidden = picker.disabled;
  notice.textContent = picker.disabled ? labels.noMatch : "";
  if (picker.disabled) {
    position.textContent = `0 / ${data.rows.length}`;
    quote.disabled = true;
  }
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
    show(selected);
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

let resumeDraft = input.previous?.draft;
function compound(row: Compound) {
  if (!row.source) throw new Error("Missing molecule");
  if ((row.format === "smi" && row.source.length > 1024) || row.source.length > 180000)
    throw new RangeError();
  const molecule =
    row.format === "smi" ? Molecule.fromSmiles(row.source) : Molecule.fromMolfile(row.source);
  if (!molecule.getAllAtoms()) throw new Error("Empty molecule");
  if (molecule.getAllAtoms() > 500) throw new RangeError();
  if (row.format === "sdf") {
    const hasLayout = Array.from({ length: molecule.getAllAtoms() }, (_, index) => index).some(
      (index) =>
        molecule.getAtomX(index) !== molecule.getAtomX(0) ||
        molecule.getAtomY(index) !== molecule.getAtomY(0),
    );
    if (molecule.is3D() || !hasLayout) molecule.inventCoordinates();
  }
  molecule.validate();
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
  stage.className = "compounds";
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
  if (input.copyStem) {
    const edit = button(labels.edit, () => editCompound(molecule, row));
    edit.className = "edit";
    tools.append(edit);
  }
  properties(molecule, row);
  if (resumeDraft && input.copyStem) {
    const draft = resumeDraft;
    resumeDraft = undefined;
    editCompound(molecule, row, draft);
  }
}

function properties(molecule: Molecule, row: Compound, edited = false) {
  const formula = molecule.getMolecularFormula();
  const smiles = molecule.toIsomericSmiles();
  details.replaceChildren();
  details.className = "compound-details";
  if (row.properties.length || edited) {
    const heading = el("dt", labels.computed + " · OpenChemLib");
    heading.className = "group";
    details.append(heading);
  }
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
  if (row.properties.length && !edited) {
    const heading = el("dt", labels.original);
    heading.className = "group";
    details.append(heading);
    for (const [key, value] of row.properties) detail(key, value);
  }
}

function editCompound(
  original: Molecule,
  row: Compound,
  draft?: { mol: string; fileName: string },
) {
  const host = el("div");
  host.className = "editor";
  stage.className = "editing";
  stage.replaceChildren(host);
  const editor = new CanvasEditor(host, { initialMode: "molecule" });
  editor.setMolecule(draft ? Molecule.fromMolfile(draft.mol) : original.getCompactCopy());
  const fileName = el("input");
  fileName.setAttribute("aria-label", labels.fileName);
  fileName.maxLength = 102;
  fileName.value = draft?.fileName ?? `${input.copyStem}-${selected + 1}-copy.mol`;
  const discard = button(labels.cancel, () => finish());
  const save = button(labels.copy, saveCopy);
  const status = el("span");
  status.setAttribute("role", "status");
  let dirty = Boolean(draft);
  let requestId: string | undefined;
  tools.replaceChildren(discard, status);
  records.hidden = true;
  recordPicker.hidden = true;
  saveBar.replaceChildren(fileName, save);
  saveBar.hidden = false;
  function finish() {
    window.removeEventListener("message", receive);
    document.removeEventListener("message", receive);
    window.removeEventListener("pagehide", destroy);
    destroy();
    saveBar.hidden = true;
    saveBar.replaceChildren();
    recordPicker.hidden = data.rows.length === 1;
    records.hidden = !grid;
    notice.textContent = "";
    quote.hidden = !allowQuote;
    show(selected);
  }
  function destroy() {
    if (!editor.isDestroyed) editor.destroy();
  }
  function snapshot() {
    const copy = editor.getMolecule().getCompactCopy();
    copy.setName(fileName.value.trim().replace(/\.mol$/i, ""));
    return copy.toMolfileV3().replace(/\r\n?/g, "\n");
  }
  function persist() {
    if (dirty)
      send("suyo-structure-position", { draft: { mol: snapshot(), fileName: fileName.value } });
  }
  function update() {
    if (editor.isDestroyed || requestId) return;
    const molecule = editor.getMolecule();
    const selectedAtoms: string[] = [];
    for (let atom = 0; atom < molecule.getAllAtoms(); atom++) {
      if (molecule.isSelectedAtom(atom))
        selectedAtoms.push(`${molecule.getAtomLabel(atom)}#${atom + 1}`);
    }
    atomSelection = selectedAtoms.join(", ");
    quote.hidden = !allowQuote || dirty;
    quote.textContent = labels.cite;
    discard.textContent = dirty ? labels.discard : labels.cancel;
    discard.setAttribute("aria-label", discard.textContent);
    discard.title = discard.textContent;
    status.textContent = dirty ? labels.unsaved : "";
    notice.textContent = atomSelection ? `${labels.selectedAtoms} (OCL) · ${atomSelection}` : "";
    try {
      if (molecule.getAllAtoms() > 500) throw new RangeError();
      persist();
      if (!molecule.getAllAtoms()) throw new Error("Empty molecule");
      const copy = molecule.getCompactCopy();
      copy.validate();
      properties(copy, row, dirty);
      save.disabled = false;
    } catch (error) {
      details.replaceChildren();
      save.disabled = true;
      notice.textContent = error instanceof RangeError ? labels.limit : labels.invalidEdit;
    }
  }
  function saveCopy() {
    if (requestId || save.disabled) return;
    let contents: string;
    try {
      contents = snapshot();
      const copy = Molecule.fromMolfile(contents);
      copy.validate();
      if (
        !copy.getAllAtoms() ||
        copy.getIDCode() !== editor.getMolecule().getCompactCopy().getIDCode()
      )
        throw new Error("MOL round trip");
    } catch {
      notice.textContent = labels.invalidEdit;
      return;
    }
    requestId = String(performance.now());
    host.inert = true;
    discard.disabled = fileName.disabled = save.disabled = true;
    notice.textContent = labels.saving;
    send("suyo-structure-save", { requestId, contents, fileName: fileName.value.trim() });
  }
  function receive(event: Event) {
    if (!(event instanceof MessageEvent) || !requestId) return;
    let reply = event.data;
    if (typeof reply === "string") {
      try {
        reply = JSON.parse(reply);
      } catch {
        return;
      }
    }
    if (
      reply?.type !== "suyo-structure-result" ||
      reply.revision !== input.revision ||
      reply.requestId !== requestId
    )
      return;
    requestId = undefined;
    if (reply.status === "saved") {
      finish();
      notice.textContent = labels.saved;
      return;
    }
    host.inert = false;
    discard.disabled = fileName.disabled = save.disabled = false;
    notice.textContent =
      reply.status === "conflict"
        ? labels.conflict
        : reply.status === "badName"
          ? labels.badName
          : reply.status === "invalidEdit"
            ? labels.invalidEdit
            : labels.failed;
    fileName.focus();
  }
  window.addEventListener("pagehide", destroy);
  window.addEventListener("message", receive);
  document.addEventListener("message", receive);
  fileName.oninput = persist;
  editor.setOnChangeListener((event) => {
    if (event.type !== "molecule" && event.type !== "selection") return;
    if (event.type === "molecule" && event.isUserEvent) dirty = true;
    update();
  });
  update();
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
  grid?.mark(index);
  atomSelection = "";
  position.textContent = `${selected + 1} / ${data.rows.length}`;
  name.textContent = row.title;
  details.replaceChildren();
  quote.textContent = labels.cite;
  quote.disabled = false;
  try {
    render();
    if (data.kind !== "protein" && saveBar.hidden) remember();
  } catch (error) {
    quote.disabled = true;
    tools.replaceChildren();
    stage.replaceChildren(el("p", error instanceof RangeError ? labels.limit : labels.invalid));
  }
}
populate();
show(selected);
