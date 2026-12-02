// Asteroid Alley — make.fun entry program (program/v1).
// Copies POST.json from this repository to the output directory.
// That is all the program has to do: the house reads the post itself.
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoDir = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// Read POST.json first so a broken post file fails loudly instead of
// silently copying a bad file into the output.
const postPath = join(repoDir, "POST.json");
const post = JSON.parse(readFileSync(postPath, "utf8")) as { url?: unknown };
if (typeof post.url !== "string" || !/^https?:\/\//.test(post.url)) {
  throw new Error(`POST.json has no usable url: ${JSON.stringify(post)}`);
}

mkdirSync(outDir, { recursive: true });
copyFileSync(postPath, join(outDir, "POST.json"));
console.log(`POST.json copied to ${join(outDir, "POST.json")} (${post.url})`);
