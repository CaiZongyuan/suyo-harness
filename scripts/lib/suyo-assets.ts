import * as NodeServices from "@effect/platform-node/NodeServices";
import { product } from "@suyo/product";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import sharp from "sharp";
import type { Plugin } from "vite-plus";
import { encodePngIco, WINDOWS_ICON_SIZES } from "./icon-export.ts";

class ProductIconError extends Schema.TaggedError<ProductIconError>()("ProductIconError", {
  size: Schema.Number,
  cause: Schema.Defect(),
}) {}

const manifestCodec = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown));

// Keep native icons out of the web payload and official mobile domain associations out of the fork.
const generateAssets = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* path.fromFileUrl(new URL("../../", import.meta.url));
  const output = path.join(root, "packages/suyo-product/generated");
  const web = path.join(output, "web");
  yield* fs.makeDirectory(web, { recursive: true });
  const image =
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 64 64">
    <rect width="64" height="64" rx="14" fill="${product.theme.background}"/>
    <path d="${product.mark}" fill="${product.theme.accent}"/>
  </svg>`);
  const render = (size: number) =>
    Effect.tryPromise({
      try: () => sharp(image).resize(size, size).png().toBuffer(),
      catch: (cause) => new ProductIconError({ size, cause }),
    });
  const icons = yield* Effect.forEach(WINDOWS_ICON_SIZES, (size) =>
    Effect.map(render(size), (contents) => ({ size, contents })),
  );
  yield* fs.writeFile(path.join(output, "icon.ico"), encodePngIco(icons));
  yield* fs.writeFile(path.join(output, "icon.png"), yield* render(1024));
  yield* fs.writeFile(
    path.join(web, "favicon.ico"),
    encodePngIco(icons.filter(({ size }) => size <= 48)),
  );
  const files = {
    "favicon-16x16.png": 16,
    "favicon-32x32.png": 32,
    "apple-touch-icon.png": 180,
    "icon-192x192.png": 192,
    "icon-512x512.png": 512,
  };
  for (const [name, size] of Object.entries(files)) {
    yield* fs.writeFile(path.join(web, name), yield* render(size));
  }
  const manifest = yield* Schema.decodeEffect(manifestCodec)(
    yield* fs.readFileString(path.join(root, "apps/web/public/manifest.webmanifest")),
  );
  yield* fs.writeFileString(
    path.join(web, "manifest.webmanifest"),
    yield* Schema.encodeEffect(manifestCodec)({
      ...manifest,
      name: product.name,
      short_name: product.name,
      id: `/${product.slug}`,
      description: product.description,
      background_color: product.theme.background,
      theme_color: product.theme.background,
    }),
  );
  yield* fs.copyFile(path.join(root, "LICENSE"), path.join(web, "LICENSE.txt"));
  return web;
});

export function suyoAssetsPlugin(): Plugin {
  return {
    name: "suyo:assets",
    async config() {
      const publicDir = await Effect.runPromise(Effect.provide(generateAssets, NodeServices.layer));
      return { publicDir };
    },
  };
}
