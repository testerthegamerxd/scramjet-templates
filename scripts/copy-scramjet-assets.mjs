import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const assets = [
  ["node_modules/@mercuryworkshop/scramjet/dist/scramjet.js", "public/scramjet/scramjet.js"],
  ["node_modules/@mercuryworkshop/scramjet/dist/scramjet.wasm", "public/scramjet/scramjet.wasm"],
  ["node_modules/@mercuryworkshop/scramjet-controller/dist/controller.api.js", "public/controller/controller.api.js"],
  ["node_modules/@mercuryworkshop/scramjet-controller/dist/controller.sw.js", "public/controller/controller.sw.js"],
  ["node_modules/@mercuryworkshop/scramjet-controller/dist/controller.inject.js", "public/controller/controller.inject.js"],
  ["node_modules/@mercuryworkshop/epoxy-tls/full/epoxy.wasm", "public/assets/epoxy.wasm"],
];

for (const [source, destination] of assets) {
  const destinationPath = resolve(root, destination);
  mkdirSync(dirname(destinationPath), { recursive: true });
  copyFileSync(resolve(root, source), destinationPath);
}
