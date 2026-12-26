---
name: suyo-ui
description: Present a bounded interactive chart, table or confirmed parameter form in a SUYO conversation.
---

Use a closed `suyo-ui` fenced JSON block in an assistant message. Keep explanatory text outside the fence. Give each form a short stable identifier.

```suyo-ui
{"version":1,"id":"fit","title":"Calibration","blocks":[{"type":"card","title":"Dataset","text":"Two batches"},{"type":"chart","title":"Signal","data":[{"label":"A","value":12},{"label":"B","value":18}]},{"type":"table","title":"Samples","columns":["Batch","Count"],"rows":[["A",12],["B",18]]},{"type":"form","fields":[{"type":"slider","key":"limit","label":"Threshold","min":0,"max":100,"step":1,"value":40},{"type":"radio","key":"metric","label":"Metric","options":["Mean","Median"],"value":"Mean"},{"type":"select","key":"batch","label":"Batch","options":["A","B"],"value":"B"}]}]}
```

The root has exactly version, id, title and blocks. Use only card, table, chart and at most one form. Labels are plain strings up to 120 characters. Use up to 12 blocks, 10 columns, 100 rows, 60 chart points, 16 fields and 30 unique options. Keys start with a letter and use up to 48 ASCII letters, digits, _ or -. A number field has the slider shape with type number. A text field has type text, key, label and a string value. Pick evenly divisible ranges and valid defaults. Keep the document below 32 KiB. Omit scripts, markup, tool calls, links, secrets and event handlers.

Wait for an explicit user message with type `suyo.ui.submit`, version 1, id, messageId and values. Match the requested id and verify the values against the requested options. The event carries parameters only. Apply normal tool approval and confirmation rules. When a client displays the raw JSON, accept a plain text answer.
