// Regenerate data/unicon.lsif, the LSIF database the extension ships.
//
//   node scripts/refresh-lsif.mjs <unicon-tree>
//
// <unicon-tree> is a built Unicon source tree. Its ulsp indexes the Unicon
// libraries (ulsp --build-lsif all) and writes uni/ulsp/unicon.lsif in that
// tree. This script moves that file to data/unicon.lsif and replaces the
// tree's own location with file:///unicon/ in URIs and with /unicon/ in
// the source paths that hovers show, so the shipped file does not depend
// on where it was built. The extension maps the root to the workspace
// folder when it loads the file.
//
// IPATH is left out of ulsp's environment, so only Unicon's own library
// directories are indexed, whatever the shell has set.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const shippedRoot = "file:///unicon/";
const shippedPath = "/unicon/";

const tree = process.argv[2] || process.env.UNICON;
if (!tree) {
    console.error("usage: node scripts/refresh-lsif.mjs <unicon-tree>");
    process.exit(2);
}
const uniconDir = path.resolve(tree);
const ulsp = path.join(uniconDir, "bin", process.platform === "win32" ? "ulsp.exe" : "ulsp");
if (!fs.existsSync(ulsp)) {
    console.error(`${ulsp} not found; build Unicon in ${uniconDir} first`);
    process.exit(1);
}

const generated = path.join(uniconDir, "uni", "ulsp", "unicon.lsif");
const here = path.dirname(fileURLToPath(import.meta.url));
const shipped = path.join(here, "..", "data", "unicon.lsif");

const env = { ...process.env };
delete env.IPATH;
env.PATH = path.join(uniconDir, "bin") + path.delimiter + (env.PATH || "");

fs.rmSync(generated, { force: true });
const run = spawnSync(ulsp, ["--build-lsif", "all"], { cwd: uniconDir, env, stdio: "inherit" });
if (run.error) {
    console.error(`${ulsp}: ${run.error.message}`);
    process.exit(1);
}
if (run.status !== 0 || !fs.existsSync(generated)) {
    console.error(`${ulsp} --build-lsif all failed (exit ${run.status})`);
    process.exit(1);
}

let content = fs.readFileSync(generated, "utf8");
const metaData = JSON.parse(content.slice(0, content.indexOf("\n")));
let root = metaData.projectRoot;
if (metaData.label !== "metaData" || !root) {
    console.error(`${generated}: the first line is not a metaData vertex with a projectRoot`);
    process.exit(1);
}
if (!root.endsWith("/")) root += "/";
content = content.split(root).join(shippedRoot);
// hovers show "**Source:** <tree>/uni/lib/x.icn"
let treePath = decodeURIComponent(root.replace(/^file:\/\//, "")).replace(/^\/+/, "");
if (!/^[A-Za-z]:/.test(treePath)) treePath = "/" + treePath;
content = content.split(treePath).join(shippedPath);

fs.writeFileSync(shipped, content);
fs.rmSync(generated);

const documents = content.match(/"label":"document"/g)?.length ?? 0;
console.log(`${shipped}: ${documents} documents, root ${shippedRoot} (was ${root})`);
