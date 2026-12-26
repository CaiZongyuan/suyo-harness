import * as NodeChildProcess from "node:child_process";
import * as NodeUtil from "node:util";
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

const [command, ...args] = process.argv.slice(2);
const base = NodePath.resolve(
  process.env.SUYO_HOME || process.env.T3CODE_HOME || NodePath.join(NodeOS.homedir(), ".suyo"),
);
const state = NodePath.join(base, "userdata");
const home = NodePath.join(state, "open-artifacts");
const entry = NodeModule.createRequire(import.meta.url).resolve(
  "@openartifactsai/cli/scripts/open-artifacts.mjs",
);
const mcpArgs = [entry, "mcp", "--harness", "suyo", "--session-env", "T3CODE_THREAD_ID"];
const env = { OPEN_ARTIFACTS_HOME: home, DO_NOT_TRACK: "1" };
const server = { command: process.execPath, args: mcpArgs, env };
const serverName = "suyo-artifacts";

// A running server owns settings writes. Its Tools page can also use the printed configuration.
function install() {
  NodeFS.mkdirSync(state, { recursive: true });
  const file = NodePath.join(state, "settings.json");
  const lock = NodePath.join(state, "suyo-artifacts.lock");
  const temporary = file + ".suyo-" + process.pid;
  NodeFS.writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
  try {
    const read = () => (NodeFS.existsSync(file) ? NodeFS.readFileSync(file, "utf8") : undefined);
    const source = read();
    const settings = JSON.parse(source ?? "{}");
    for (const value of [settings, settings?.mcpServers ?? {}]) {
      if (!value || typeof value !== "object" || Array.isArray(value))
        throw new Error("Invalid settings file");
    }
    const servers = settings.mcpServers ?? {};
    const existing = servers[serverName];
    const normalized = {
      type: "stdio",
      ...server,
      env: Object.entries(env).map(([name, value]) => ({ name, value, sensitive: false })),
    };
    if (
      NodeUtil.isDeepStrictEqual(existing, server) ||
      (existing?.enabled && NodeUtil.isDeepStrictEqual(existing.transport, normalized))
    )
      return;
    if (Object.hasOwn(servers, serverName))
      throw new Error("Review the existing suyo-artifacts entry in Settings > Tools");
    const runtime = NodePath.join(state, "server-runtime.json");
    if (NodeFS.existsSync(runtime)) {
      const { pid } = JSON.parse(NodeFS.readFileSync(runtime, "utf8"));
      if (!Number.isSafeInteger(pid) || pid < 1) throw new Error("Verify the server is stopped");
      try {
        process.kill(pid, 0);
        throw new Error("Stop this SUYO environment or add the config snippet in Settings > Tools");
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
    }
    settings.mcpServers = { ...servers, [serverName]: server };
    NodeFS.writeFileSync(temporary, JSON.stringify(settings, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
    try {
      if (read() !== source) throw new Error("Settings changed. Retry after closing SUYO.");
      NodeFS.renameSync(temporary, file);
    } finally {
      if (NodeFS.existsSync(temporary)) NodeFS.unlinkSync(temporary);
    }
  } finally {
    NodeFS.unlinkSync(lock);
  }
}

if (command === "config") {
  console.log(JSON.stringify({ mcpServers: { [serverName]: server } }, null, 2));
} else if (command === "install") {
  install();
  console.log("SUYO Open Artifacts MCP configured in", state);
} else {
  const cliArgs = command ? [command, ...args] : ["--help"];
  const child = NodeChildProcess.spawn(
    process.execPath,
    command === "mcp" ? mcpArgs : [entry, ...cliArgs],
    {
      env: {
        ...process.env,
        ...env,
        OPEN_ARTIFACTS_HARNESS: "suyo",
        OPEN_ARTIFACTS_SESSION: process.env.T3CODE_THREAD_ID || "",
      },
      stdio: "inherit",
      windowsHide: true,
    },
  );
  child.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
}
