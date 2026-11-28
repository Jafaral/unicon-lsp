// Open the same ULSP session the extension opens, and stop there.
// Feature coverage lives in the Unicon tree (tests/ulsp). This checks that
// the command line in src/extension.ts can initialize, sync a document,
// answer hover, and shut down.
//
// The socket session always runs: ulsp -s --socket 7979, and this script
// connects, which is what the socket setting does. The stdio session runs
// only when `ulsp -h` lists --stdio (the extension's default; the language
// client adds that flag). A build from before that flag is skipped.
// ULSP names the binary. ULSP_TRANSPORT=stdio|socket runs only one of them.

import { spawn } from "node:child_process";
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ulsp = process.env.ULSP || "ulsp";
const logLevel = "7";
const port = 7979;
const initializeTimeoutMs = 60000;

const source = [
    "procedure main()",
    "   write(\"hello\")",
    "end",
    "",
].join("\n");

class Frames {
    constructor() {
        this.buf = Buffer.alloc(0);
        this.msgs = [];
    }

    push(chunk) {
        this.buf = Buffer.concat([this.buf, chunk]);
        for (;;) {
            const split = this.buf.indexOf("\r\n\r\n");
            if (split < 0) return;
            const header = this.buf.slice(0, split).toString("utf8");
            const match = header.match(/Content-Length:\s*(\d+)/i);
            if (!match) throw new Error("ULSP header has no Content-Length: " + header);
            const length = Number(match[1]);
            const start = split + 4;
            if (this.buf.length < start + length) return;
            const body = this.buf.slice(start, start + length).toString("utf8");
            this.buf = this.buf.slice(start + length);
            this.msgs.push(JSON.parse(body));
        }
    }
}

function encode(message) {
    const body = Buffer.from(JSON.stringify(message));
    const header = Buffer.from("Content-Length: " + body.length + "\r\n\r\n");
    return Buffer.concat([header, body]);
}

function isTrue(value) {
    return value === true || value === "__true__";
}

function ulspHelp() {
    return new Promise((resolve, reject) => {
        const child = spawn(ulsp, ["-h"], { stdio: ["ignore", "pipe", "pipe"] });
        let text = "";
        child.stdout.on("data", (chunk) => { text += chunk; });
        child.stderr.on("data", (chunk) => { text += chunk; });
        child.on("error", reject);
        const timer = setTimeout(() => {
            child.kill();
            reject(new Error("ulsp -h did not exit"));
        }, 15000);
        child.on("close", () => {
            clearTimeout(timer);
            resolve(text);
        });
    });
}

function waitFor(frames, id, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    return new Promise((resolve, reject) => {
        const timer = setInterval(() => {
            const index = frames.msgs.findIndex((message) => message.id === id);
            if (index >= 0) {
                clearInterval(timer);
                resolve(frames.msgs.splice(index, 1)[0]);
                return;
            }
            if (Date.now() >= deadline) {
                clearInterval(timer);
                reject(new Error("no response to request " + id));
            }
        }, 20);
    });
}

function connectSocket() {
    const deadline = Date.now() + initializeTimeoutMs;
    return new Promise((resolve, reject) => {
        const attempt = () => {
            const socket = net.connect({ host: "127.0.0.1", port: port });
            socket.once("connect", () => resolve(socket));
            socket.once("error", () => {
                socket.destroy();
                if (Date.now() >= deadline) reject(new Error("could not connect to ulsp on port " + port));
                else setTimeout(attempt, 200);
            });
        };
        attempt();
    });
}

async function runSession(useStdio) {
    const label = useStdio ? "stdio" : "socket";
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ulsp-session-"));
    const file = path.join(dir, "hello.icn");
    fs.writeFileSync(file, source);
    const uri = "file://" + file.split(path.sep).join("/");

    const args = useStdio
        ? ["--stdio", "--loglevel", logLevel]
        : ["-s", "--socket", String(port), "--loglevel", logLevel];
    console.log("starting:", ulsp, args.join(" "));

    // stdio carries the protocol on the child's stdout. The socket transport
    // keeps stdout for logs, so inherit it or a full pipe stalls the server.
    const child = spawn(ulsp, args, {
        stdio: useStdio ? ["pipe", "pipe", "inherit"] : ["ignore", "inherit", "inherit"],
    });
    const frames = new Frames();
    let stream;
    const exited = new Promise((resolve) => child.once("close", resolve));
    child.on("error", (error) => {
        console.error(error);
        process.exit(1);
    });

    try {
        if (useStdio) {
            stream = child.stdin;
            child.stdout.on("data", (chunk) => frames.push(chunk));
        } else {
            stream = await connectSocket();
            stream.on("data", (chunk) => frames.push(chunk));
        }

        let nextId = 0;
        const request = async (method, params, timeoutMs) => {
            const id = ++nextId;
            stream.write(encode({ jsonrpc: "2.0", id: id, method: method, params: params }));
            const message = await waitFor(frames, id, timeoutMs);
            if (message.error) {
                throw new Error(method + " failed: " + JSON.stringify(message.error));
            }
            return message.result;
        };
        const notify = (method, params) => {
            stream.write(encode({ jsonrpc: "2.0", method: method, params: params }));
        };

        const root = "file://" + dir.split(path.sep).join("/");
        const initialized = await request("initialize", {
            processId: process.pid,
            rootUri: root,
            capabilities: {
                textDocument: {
                    hover: { dynamicRegistration: false },
                    definition: { dynamicRegistration: false },
                    rename: { prepareSupport: true },
                },
            },
        }, initializeTimeoutMs);
        const capabilities = initialized && initialized.capabilities;
        if (!capabilities || !isTrue(capabilities.hoverProvider) || !isTrue(capabilities.definitionProvider)) {
            throw new Error("initialize did not offer hover and definition: " + JSON.stringify(initialized));
        }
        notify("initialized", {});

        const textDocument = { uri: uri, languageId: "unicon", version: 1, text: source };
        notify("textDocument/didOpen", { textDocument: textDocument });
        notify("textDocument/didChange", {
            textDocument: { uri: uri, version: 2 },
            contentChanges: [{ text: source }],
        });

        await request("textDocument/hover", {
            textDocument: { uri: uri },
            position: { line: 1, character: 3 },
        }, initializeTimeoutMs);

        await request("shutdown", null, initializeTimeoutMs);
        notify("exit", null);

        const code = await Promise.race([
            exited,
            new Promise((resolve) => setTimeout(() => resolve("timeout"), 10000)),
        ]);
        if (code === "timeout") throw new Error("ulsp did not exit after the exit notification");
        console.log("ulsp session ok (" + label + ")");
    } catch (error) {
        throw new Error(label + ": " + (error.message || error));
    } finally {
        if (stream && stream !== child.stdout) stream.destroy();
        if (child.exitCode === null && !child.killed) child.kill();
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

async function main() {
    const forced = process.env.ULSP_TRANSPORT;
    if (forced && forced !== "stdio" && forced !== "socket") {
        throw new Error("ULSP_TRANSPORT must be stdio or socket");
    }
    let runStdio = !forced || forced === "stdio";
    const runSocket = !forced || forced === "socket";
    if (runStdio) {
        const help = await ulspHelp();
        if (!help.includes("--stdio")) {
            console.log("skipping --stdio; ulsp help does not list it");
            runStdio = false;
        }
    }
    if (runStdio) await runSession(true);
    if (runSocket) await runSession(false);
}

main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
});
