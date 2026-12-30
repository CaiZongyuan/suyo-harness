import type { ProjectWriteFileInput, ProjectWriteFileResult } from "@t3tools/contracts/project";
import { isHostPath } from "@t3tools/shared/path";
import { squashAtomCommandFailure, type AtomCommandResult } from "./state/runtime.ts";
import type { StructurePosition } from "./structurePreview.ts";

interface Preview {
  revision: string;
  count?: number;
  canSave?: boolean;
  quote: (id: string, atoms?: string) => string | null;
}
interface Host {
  path: string;
  cwd: string;
  quote: (text: string) => void;
  write: (
    input: ProjectWriteFileInput,
  ) => Promise<AtomCommandResult<ProjectWriteFileResult, unknown>>;
  reply: (message: unknown) => void;
  open: (path: string) => void;
  remember: (position: StructurePosition) => void;
}

// The host owns the parent folder. A document may propose a single MOL basename only.
export function moleculeCopyPath(source: string, name: string) {
  if (isHostPath(source) || /(^|[\\/])\.\.([\\/]|$)/.test(source)) return null;
  if (
    !/^[\p{L}\p{N}_-][\p{L}\p{N}._ ()-]{0,97}\.mol$/iu.test(name) ||
    /^(?:con|prn|aux|nul|com\d|lpt\d)\./i.test(name)
  )
    return null;
  return source.slice(0, Math.max(source.lastIndexOf("/"), source.lastIndexOf("\\")) + 1) + name;
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function parse(message: unknown): unknown {
  if (typeof message !== "string") return message;
  if (message.length > 400_000) return null;
  try {
    return JSON.parse(message);
  } catch {
    return null;
  }
}

export async function handleStructureAction(doc: Preview, raw: unknown, host: Host) {
  // Network previews use bare IDs, including IDs that look like JSON.
  if (doc.count === undefined) {
    if (typeof raw === "string") {
      const text = doc.quote(raw);
      if (text) host.quote(text);
    }
    return;
  }
  const message = parse(raw);
  if (!object(message) || message.revision !== doc.revision) return;
  const { type, index } = message;
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= doc.count)
    return;
  if (type === "suyo-structure-position") {
    const { camera, sticks, draft } = message;
    const position: StructurePosition = { revision: doc.revision, index };
    if (
      Array.isArray(camera) &&
      camera.length === 8 &&
      camera.every(Number.isFinite) &&
      typeof sticks === "boolean"
    ) {
      position.camera = camera;
      position.sticks = sticks;
    }
    if (
      doc.canSave &&
      object(draft) &&
      typeof draft.mol === "string" &&
      draft.mol.length <= 180000 &&
      typeof draft.fileName === "string" &&
      draft.fileName.length <= 110
    ) {
      position.draft = { mol: draft.mol, fileName: draft.fileName };
    }
    host.remember(position);
    return;
  }
  if (type === "suyo-structure-quote") {
    if (message.atoms !== undefined && typeof message.atoms !== "string") return;
    const text = doc.quote(String(index), message.atoms);
    if (text) host.quote(text);
    return;
  }
  if (type !== "suyo-structure-save" || !doc.canSave) return;
  const { fileName, contents, requestId } = message;
  const reply = (status: string) =>
    host.reply({ type: "suyo-structure-result", requestId, status, revision: doc.revision });
  const relativePath = typeof fileName === "string" && moleculeCopyPath(host.path, fileName);
  if (!relativePath) return reply("badName");
  if (
    typeof contents !== "string" ||
    contents.length > 180000 ||
    !/^.*\n.*\n.*\n.*V3000\s*\nM  V30 BEGIN CTAB\n/.test(contents) ||
    !contents.endsWith("M  END\n") ||
    contents.includes("$$$$")
  )
    return reply("invalidEdit");
  const result = await host
    .write({ cwd: host.cwd, relativePath, contents, ifRevisions: "absent" })
    .catch(() => null);
  if (result?._tag === "Success") {
    reply("saved");
    host.remember({ revision: doc.revision, index });
    host.open(result.value.relativePath);
    return;
  }
  const error = result && squashAtomCommandFailure(result);
  reply(object(error) && error.failure === "changed_on_disk" ? "conflict" : "failed");
}

// The preview may unmount while a neighboring file or the same file's source is open.
const positions = new Map<string, StructurePosition>();
export function structurePosition(scope: string | null) {
  return scope === null ? undefined : positions.get(scope);
}
export function rememberStructure(scope: string | null, position: StructurePosition) {
  if (scope === null) return;
  positions.delete(scope);
  positions.set(scope, position);
  const first = positions.keys().next();
  if (positions.size > 40 && !first.done) positions.delete(first.value);
}
