import { HarnessClient } from "@openartifactsai/harness-kit";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ArtifactLibrary } from "@t3tools/contracts/environmentHttp";
import type {
  OrchestrationV2ThreadLinkMetadata,
  OrchestrationV2ThreadShell,
} from "@t3tools/contracts/orchestrationV2";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

const Endpoint = Schema.Struct({
  url: Schema.String,
  port: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 65535 })),
});
const Listing = Schema.Struct({
  artifacts: Schema.Array(Schema.Unknown),
  total: Schema.optionalKey(Schema.Int),
});
const parseRecord = Schema.decodeUnknownOption(
  Schema.Struct({
    url: Schema.String,
    title: Schema.String,
    type: Schema.String,
    owner: Schema.String,
    view_url: Schema.String,
    updatedAt: Schema.String,
    changed: Schema.optionalKey(Schema.Boolean),
  }),
);
const parseThread = Schema.decodeUnknownOption(ThreadId);
class LibraryUnavailable extends Schema.TaggedError<LibraryUnavailable>()(
  "LibraryUnavailable",
  {},
) {}

// A registered home belongs to one environment. Never derive a host, path or credential from a message.
export function artifactRecord(value: unknown, port: number) {
  const record = Option.getOrNull(parseRecord(value));
  if (!record || !record.owner.startsWith("suyo:")) return null;
  const threadId = Option.getOrNull(parseThread(record.owner.slice(5)));
  const id = /^open-artifacts:\/\/artifact\/(art_[a-zA-Z0-9_-]{1,96})$/.exec(record.url)?.[1];
  if (!threadId || !id || record.view_url !== `http://127.0.0.1:${port}/a/${id}`) return null;
  return {
    id,
    threadId,
    title: record.title.slice(0, 240),
    kind: record.type.slice(0, 64),
    updatedAt: record.updatedAt.slice(0, 40),
    changed: record.changed === true,
  };
}

type Owner = Pick<OrchestrationV2ThreadShell, "id" | "projectId" | "title" | "deletedAt">;
const decodeEndpoint = Schema.decodeEffect(Schema.fromJsonString(Endpoint));
const decodeListing = Schema.decodeUnknownEffect(Listing);

export const projectLibrary = Effect.fn("suyo.projectLibrary")(
  function* <E>(
    stateDir: string,
    thread: Owner,
    lookup: (
      ids: readonly ThreadId[],
    ) => Effect.Effect<Record<ThreadId, OrchestrationV2ThreadLinkMetadata>, E>,
  ) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const home = path.join(stateDir, "open-artifacts");
    const state = yield* fs.readFileString(path.join(home, "daemon.json"));
    const endpoint = yield* decodeEndpoint(state);
    if (endpoint.url !== `http://127.0.0.1:${endpoint.port}`)
      return yield* new LibraryUnavailable();
    // Do not attach a session: the agent's next tool call must still receive its pending comments.
    const client = new HarnessClient({ harness: "suyo", autoStart: false, daemon: { home } });
    const reply = yield* Effect.tryPromise({
      try: async () => {
        await client.connect();
        if (client.state?.url !== endpoint.url) throw new LibraryUnavailable();
        return client.callTool("Artifact", { action: "list", scope: "all" });
      },
      catch: () => new LibraryUnavailable(),
    }).pipe(Effect.timeout("5 seconds"), Effect.ensuring(Effect.sync(() => client.close())));
    const listing = yield* decodeListing(reply);
    const records = listing.artifacts.slice(0, 250).flatMap((value) => {
      const record = artifactRecord(value, endpoint.port);
      return record ? [record] : [];
    });
    const ids = [...new Set(records.map((record) => record.threadId))];
    const owners = yield* lookup(ids);
    const items = records.flatMap((record) => {
      const owner = Object.hasOwn(owners, record.threadId) ? owners[record.threadId] : undefined;
      return owner?.projectId === thread.projectId ? [{ ...record, threadTitle: owner.title }] : [];
    });
    return {
      available: true,
      port: endpoint.port,
      items,
      truncated:
        (listing.total ?? listing.artifacts.length) > 250 ||
        (listing.total ?? 0) > listing.artifacts.length,
    } satisfies ArtifactLibrary;
  },
  Effect.orElseSucceed((): ArtifactLibrary => ({
    available: false,
    port: null,
    items: [],
    truncated: false,
  })),
);
