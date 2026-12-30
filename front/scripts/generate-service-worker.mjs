import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const variant = String(process.argv[2] || "main")
  .trim()
  .toLowerCase();
const outputDir = path.resolve(
  process.argv[3] || (variant === "main" ? "dist/main" : `dist/${variant}`)
);

function buildId() {
  if (process.env.PWA_BUILD_ID) return process.env.PWA_BUILD_ID;

  let revision = "nogit";
  try {
    revision = execFileSync("git", ["rev-parse", "--short=10", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    // Git is optional; retain the deterministic no-git fallback for source archives.
  }

  return `${revision}-${Date.now().toString(36)}`;
}

const id = buildId();
const templatePath = path.resolve("public/service-worker.js");
const source = readFileSync(templatePath, "utf8")
  .replaceAll("__PWA_VARIANT__", variant === "main" ? "" : variant)
  .replaceAll("__PWA_BUILD_ID__", id);

mkdirSync(outputDir, { recursive: true });
for (const page of ["offline.html", "offWork.html"]) {
  copyFileSync(path.resolve(page), path.join(outputDir, page));
}
writeFileSync(path.join(outputDir, "service-worker.js"), source);

console.log(`✅ ${variant} service worker generated (${id})`);
