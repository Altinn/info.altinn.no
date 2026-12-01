// Astro turns every file under src/pages/ into a route, test files included. A test
// there gets bundled into the worker with vitest, and Cloudflare then rejects the
// deploy (error 10021). Keep tests next to the code they test, outside src/pages/.
import { readdirSync } from "node:fs";

const testFiles = readdirSync("src/pages", { recursive: true })
  .filter((file) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(file));

if (testFiles.length > 0) {
  console.error("Test files under src/pages/ would be deployed as routes:");
  for (const file of testFiles) console.error(`  src/pages/${file}`);
  process.exit(1);
}
