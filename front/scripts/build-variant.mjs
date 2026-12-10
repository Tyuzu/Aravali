import { spawn } from "node:child_process";

const variant = String(process.argv[2] || "")
  .trim()
  .toLowerCase();

const supportedVariants = [
  "farms",
  "baitos",
  "events",
  "places",
  "social",
  "chat",
  "chats",
  "delivery",
  "admin",
  "reporting",
  "pay",
  "music",
  "maps",
];

if (!supportedVariants.includes(variant)) {
  console.error(`Usage: node scripts/build-variant.mjs <${supportedVariants.join("|")}>`);
  process.exit(1);
}

const outputVariant = variant === "chat" ? "chats" : variant;

const npm = process.platform === "win32" ? "npm.cmd" : "npm";

/**
 * @param {string} command
 * @param {readonly string[]} args
 * @returns {Promise<void>}
 */
function run(command, args) {
  /** @type {Promise<void>} */
  const promise = new Promise((resolve, reject) => {
    const child = spawn(command, [...args], {
      stdio: "inherit",
      shell: process.platform === "win32",
      env: {
        ...process.env,
        VITE_APP_VARIANT: outputVariant,
      },
    });

    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${command} ${args.join(" ")} exited with code ${code}`));
      }
    });
  });

  return promise;
}

try {
  await run(npm, ["run", "generate-sitemap"]);
  await run(npm, ["exec", "--", "vite", "build", "--mode", "production"]);
  await run(process.execPath, [
    "--experimental-strip-types",
    "scripts/generate-manifest.ts",
    outputVariant,
    `dist/${outputVariant}`,
  ]);
  console.log(`Built ${variant} frontend into dist/${outputVariant}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
