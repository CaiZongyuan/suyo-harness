import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const Key = Schema.String.check(Schema.isPattern(/^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/));
const Label = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(120));
const Text = Schema.String.check(Schema.isMaxLength(600));
const Numeric = Schema.Number.check(
  Schema.isFinite(),
  Schema.isBetween({ minimum: -1e9, maximum: 1e9 }),
);
const Cell = Schema.Union([Text, Numeric, Schema.Boolean, Schema.Null]);
const Choice = Schema.Struct({
  type: Schema.Literals(["radio", "select"]),
  key: Key,
  label: Label,
  options: Schema.Array(Label).check(Schema.isMinLength(1), Schema.isMaxLength(30)),
  value: Label,
});
const Range = Schema.Struct({
  type: Schema.Literals(["slider", "number"]),
  key: Key,
  label: Label,
  value: Numeric,
  min: Numeric,
  max: Numeric,
  step: Numeric,
});
const Field = Schema.Union([
  Choice,
  Range,
  Schema.Struct({ type: Schema.Literal("text"), key: Key, label: Label, value: Text }),
]);
const Block = Schema.Union([
  Schema.Struct({ type: Schema.Literal("card"), title: Label, text: Text }),
  Schema.Struct({
    type: Schema.Literal("table"),
    title: Label,
    columns: Schema.Array(Label).check(Schema.isMinLength(1), Schema.isMaxLength(10)),
    rows: Schema.Array(Schema.Array(Cell).check(Schema.isMaxLength(10))).check(
      Schema.isMaxLength(100),
    ),
  }),
  Schema.Struct({
    type: Schema.Literal("chart"),
    title: Label,
    data: Schema.Array(Schema.Struct({ label: Label, value: Numeric })).check(
      Schema.isMinLength(1),
      Schema.isMaxLength(60),
    ),
  }),
  Schema.Struct({
    type: Schema.Literal("form"),
    fields: Schema.Array(Field).check(Schema.isMinLength(1), Schema.isMaxLength(16)),
  }),
]);
const Document = Schema.Struct({
  version: Schema.Literal(1),
  id: Key,
  title: Label,
  blocks: Schema.Array(Block).check(Schema.isMinLength(1), Schema.isMaxLength(12)),
});
const Event = Schema.Struct({
  type: Schema.Literal("suyo.ui.submit"),
  version: Schema.Literal(1),
  id: Key,
  messageId: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(512)),
  values: Schema.Record(Key, Schema.Union([Numeric, Text])),
});
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Document), {
  onExcessProperty: "error",
});
const validate = Schema.decodeUnknownOption(Event, { onExcessProperty: "error" });
export type DocumentSpec = typeof Document.Type;
export type FieldSpec = typeof Field.Type;
export type Values = Readonly<Record<string, string | number>>;

function validValue(field: FieldSpec, value: unknown): boolean {
  if (field.type === "text") return typeof value === "string" && value.length <= 600;
  if ("options" in field) return typeof value === "string" && field.options.includes(value);
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < field.min ||
    value > field.max
  )
    return false;
  const ticks = (value - field.min) / field.step;
  return Math.abs(ticks - Math.round(ticks)) < 1e-7;
}

export function parseDocument(code: string) {
  if (code.length > 32768) return null;
  const result = decode(code);
  if (Option.isNone(result)) return null;
  const document = result.value;
  const fields: FieldSpec[] = [];
  for (const block of document.blocks) {
    if (block.type === "table" && block.rows.some((row) => row.length !== block.columns.length))
      return null;
    if (block.type !== "form") continue;
    if (fields.length) return null;
    for (const field of block.fields) {
      if (
        Object.hasOwn(Object.prototype, field.key) ||
        field.key === "prototype" ||
        fields.some((item) => item.key === field.key)
      )
        return null;
      if ("options" in field && new Set(field.options).size !== field.options.length) return null;
      if (
        "min" in field &&
        (field.step <= 0 ||
          field.min >= field.max ||
          (field.max - field.min) / field.step > 1e6 ||
          !validValue(field, field.max))
      )
        return null;
      if (!validValue(field, field.value)) return null;
      fields.push(field);
    }
  }
  return { document, fields };
}

export type ParsedDocument = NonNullable<ReturnType<typeof parseDocument>>;

export function submission(spec: ParsedDocument, messageId: string, values: Values) {
  if (
    !spec.fields.length ||
    Object.keys(values).length !== spec.fields.length ||
    !spec.fields.every(
      (field) => Object.hasOwn(values, field.key) && validValue(field, values[field.key]),
    )
  )
    return null;
  return Option.getOrNull(
    validate({ type: "suyo.ui.submit", version: 1, id: spec.document.id, messageId, values }),
  );
}
