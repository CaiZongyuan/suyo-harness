import paper from "./paper.json" with { type: "json" };

export { paper };

/** Only the splash roles are needed before the theme runtime mounts. */
export function applyPaperSplash(html: string) {
  const splash = ({ canvas, text, accent, chrome }: typeof paper.colors) => ({
    background: canvas,
    foreground: text,
    accent,
    chrome,
  });
  const paperSplash = { light: splash(paper.colors), dark: splash(paper.variants.dark) };
  return html
    .replace('"__PRODUCT_PAPER_ID__"', () => JSON.stringify(paper.id))
    .replace('"__PRODUCT_PAPER_SPLASH__"', () => JSON.stringify(paperSplash));
}
