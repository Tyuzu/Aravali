import { spawn } from "node:child_process";

const variant = String(process.argv[2] || "")
  .trim()
  .toLowerCase();

if (!["farms", "baitos", "events", "places", "social"].includes(variant)) {
  console.error("Usage: node scripts/build-variant.mjs <farms|baitos|events|places|social>");
  process.exit(1);
}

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
        VITE_APP_VARIANT: variant,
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
  console.log(`Built ${variant} frontend into dist-${variant}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
