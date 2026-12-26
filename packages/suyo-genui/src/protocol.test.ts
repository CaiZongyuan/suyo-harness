import { describe, expect, it } from "vite-plus/test";
import { parseDocument, submission } from "./protocol.ts";

const slider = {
  type: "slider",
  key: "rate",
  label: "Rate",
  min: 0,
  max: 1,
  step: 0.1,
  value: 0.3,
};
const choice = { type: "select", key: "group", label: "Group", options: ["A", "B"], value: "A" };
const form = { type: "form", fields: [slider, choice] };
const doc = { version: 1, id: "fit", title: "Analysis", blocks: [form] };

describe("SUYO assistant UI", () => {
  it("uses the host message and validates every submitted field", () => {
    const parsed = parseDocument(JSON.stringify(doc))!;
    expect(submission(parsed, "original", { rate: 0.2, group: "B" })).toMatchObject({
      type: "suyo.ui.submit",
      messageId: "original",
      id: "fit",
    });
    for (const values of [
      { rate: 0.35, group: "B" },
      { rate: 10, group: "A" },
      { rate: 0.2, group: "C" },
      { rate: 0.1, group: "A", command: "run" },
      { rate: NaN, group: "A" },
    ])
      expect(submission(parsed, "original", values)).toBeNull();
  });
  it("rejects unknown controls, invalid bounds, ambiguous input and excess properties", () => {
    const invalid = [
      { type: "script" },
      { ...form, onClick: "alert()" },
      { ...form, fields: [slider, slider] },
      { ...form, fields: [{ ...slider, step: 0 }] },
      { ...form, fields: [{ ...choice, key: "constructor" }] },
      { ...form, fields: [{ ...choice, value: "C" }] },
      { type: "table", title: "Rows", columns: ["sample"], rows: [[1, 2]] },
    ];
    for (const block of invalid)
      expect(parseDocument(JSON.stringify({ ...doc, blocks: [block] }))).toBeNull();
    expect(parseDocument(JSON.stringify({ ...doc, blocks: [form, form] }))).toBeNull();
    expect(parseDocument(JSON.stringify({ ...doc, version: 2 }))).toBeNull();
    expect(parseDocument("{")).toBeNull();
    expect(parseDocument(" ".repeat(33000) + JSON.stringify(doc))).toBeNull();
  });
});
