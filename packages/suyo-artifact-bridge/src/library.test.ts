import { expect, it } from "vite-plus/test";
import { artifactRecord } from "./library.ts";
const item = {
  url: "open-artifacts://artifact/art_abc",
  owner: "suyo:thread:1",
  type: "docs",
  title: "Lab report",
  root: "private path",
  view_url: "http://127.0.0.1:4800/a/art_abc",
  updatedAt: "2026-12-26",
  token: "private",
};
it("returns only portable metadata for local SUYO artifacts", () => {
  expect(artifactRecord(item, 4800)).toEqual({
    id: "art_abc",
    title: "Lab report",
    kind: "docs",
    updatedAt: "2026-12-26",
    changed: false,
    threadId: "thread:1",
  });
  for (const invalid of [
    { owner: "claude:thread:1" },
    { owner: "suyo:" },
    { view_url: "http://127.0.0.1:4801/a/art_abc" },
    { view_url: "https://example.com/a/art_abc" },
    { view_url: item.view_url + "?token=secret" },
    { url: "open-artifacts://artifact/../private" },
  ])
    expect(artifactRecord({ ...item, ...invalid }, 4800)).toBeNull();
});
