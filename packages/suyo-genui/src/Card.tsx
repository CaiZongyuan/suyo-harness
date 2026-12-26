// oxlint-disable react/no-array-index-key -- Blocks and cells are immutable and the whole panel is keyed by its source.
import { useId, useRef, useState, type ReactNode } from "react";
import {
  parseDocument,
  submission,
  type FieldSpec,
  type ParsedDocument,
  type Values,
} from "./protocol.ts";
import "./card.css";

export interface Reply {
  readonly messageId: string;
  readonly send: ((text: string) => Promise<void>) | undefined;
}

function Control({
  field,
  value,
  change,
}: {
  field: FieldSpec;
  value: string | number;
  change: (v: string | number) => void;
}) {
  const id = useId();
  if (field.type === "radio")
    return (
      <fieldset>
        <legend>{field.label}</legend>
        <div className="suyo-options">
          {field.options.map((option) => (
            <label key={option}>
              <input
                type="radio"
                name={id}
                checked={value === option}
                onChange={() => change(option)}
              />
              {option}
            </label>
          ))}
        </div>
      </fieldset>
    );
  return (
    <label htmlFor={id}>
      <span>
        {field.label}
        {field.type === "slider" && <output htmlFor={id}>{value}</output>}
      </span>
      {field.type === "text" ? (
        <input
          id={id}
          type="text"
          maxLength={600}
          value={value}
          onChange={(e) => change(e.currentTarget.value)}
        />
      ) : "options" in field ? (
        <select id={id} value={value} onChange={(e) => change(e.currentTarget.value)}>
          {field.options.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          type={field.type === "slider" ? "range" : "number"}
          min={field.min}
          max={field.max}
          step={field.step}
          value={value}
          onChange={(e) =>
            change(e.currentTarget.value === "" ? "" : e.currentTarget.valueAsNumber)
          }
        />
      )}
    </label>
  );
}

function Panel({ spec, reply }: { spec: ParsedDocument; reply: Reply }) {
  const { document, fields } = spec;
  const [values, setValues] = useState<Values>(() =>
    Object.fromEntries(fields.map((f) => [f.key, f.value])),
  );
  const [phase, setPhase] = useState<"edit" | "review" | "sending" | "sent" | "failed">("edit");
  const pending = useRef(false);
  const event = submission(spec, reply.messageId, values);
  const confirm = async () => {
    if (!event || !reply.send || pending.current || (phase !== "review" && phase !== "failed"))
      return;
    pending.current = true;
    setPhase("sending");
    try {
      await reply.send(JSON.stringify(event));
      setPhase("sent");
    } catch {
      setPhase("failed");
    } finally {
      pending.current = false;
    }
  };
  return (
    <section className="suyo-ui" aria-label={document.title}>
      <header>{document.title}</header>
      {document.blocks.map((block, index) => {
        switch (block.type) {
          case "card":
            return (
              <div key={index}>
                <strong>{block.title}</strong>
                <div className="suyo-text">{block.text}</div>
              </div>
            );
          case "table":
            return (
              <div key={index} className="suyo-grid">
                <table>
                  <caption>{block.title}</caption>
                  <thead>
                    <tr>
                      {block.columns.map((title, i) => (
                        <th scope="col" key={i}>
                          {title}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, i) => (
                      <tr key={i}>
                        {row.map((cell, j) => (
                          <td key={j}>{cell === null ? "N/A" : String(cell)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "chart": {
            const min = Math.min(0, ...block.data.map((d) => d.value));
            const max = Math.max(0, ...block.data.map((d) => d.value));
            const span = max - min || 1;
            return (
              <figure key={index}>
                <figcaption>{block.title}</figcaption>
                {block.data.map(({ label, value }, i) => (
                  <div className="suyo-bar" key={i}>
                    <span>{label}</span>
                    <div aria-hidden="true">
                      <i
                        style={{
                          insetInlineStart: `${((Math.min(0, value) - min) / span) * 100}%`,
                          width: `${(Math.abs(value) / span) * 100}%`,
                        }}
                      />
                      <b style={{ insetInlineStart: `${(-min / span) * 100}%` }} />
                    </div>
                    <span>{value}</span>
                  </div>
                ))}
              </figure>
            );
          }
          case "form":
            return (
              <fieldset
                className="suyo-fields"
                disabled={phase !== "edit" || !reply.send}
                key={index}
              >
                {block.fields.map((field) => (
                  <Control
                    field={field}
                    key={field.key}
                    value={values[field.key] ?? field.value}
                    change={(value) => setValues((current) => ({ ...current, [field.key]: value }))}
                  />
                ))}
              </fieldset>
            );
        }
      })}
      {fields.length > 0 && (
        <footer aria-live="polite">
          {!reply.send ? (
            "Read only"
          ) : phase === "sent" ? (
            "Sent to this thread"
          ) : phase === "sending" ? (
            "Sending…"
          ) : phase === "edit" ? (
            <>
              {!event && <span>Check the parameter ranges.</span>}
              <button type="button" disabled={!event} onClick={() => setPhase("review")}>
                Review parameters
              </button>
            </>
          ) : (
            <>
              <div className="suyo-text">
                {phase === "failed"
                  ? "Delivery failed. Check the thread before retrying."
                  : "Send these values to this thread?"}
              </div>
              <code>{JSON.stringify(values)}</code>
              <button type="button" className="suyo-secondary" onClick={() => setPhase("edit")}>
                Edit
              </button>
              <button type="button" onClick={() => void confirm()}>
                Confirm and send
              </button>
            </>
          )}
        </footer>
      )}
    </section>
  );
}

export function Card({
  code,
  reply,
  fallback,
}: {
  code: string;
  reply: Reply;
  fallback: ReactNode;
}) {
  const spec = parseDocument(code);
  if (!spec) return fallback;
  return <Panel key={reply.messageId + code} spec={spec} reply={reply} />;
}
