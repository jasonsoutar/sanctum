#!/usr/bin/env node
/**
 * Standalone bridge daemon.
 *
 * - Owns port 17321 (WebSocket server for Chrome extension).
 * - Listens on a Unix domain socket for MCP server clients.
 * - Remaps request IDs so multiple MCP clients can coexist.
 */

import { WebSocketServer, WebSocket } from "ws";
import { createServer, Socket } from "net";
import { execSync } from "child_process";
import { mkdirSync, writeFileSync, unlinkSync, existsSync, appendFileSync } from "fs";
import {
  DAEMON_DIR, SOCKET_PATH, PID_FILE, LOG_FILE,
  BRIDGE_PORT, HEARTBEAT_MS, encodeMessage,
} from "./bridge-protocol.js";
import type { BridgeRequest, BridgeStatusEvent, BridgeResponse } from "./bridge-protocol.js";

// ── Logging ────────────────────────────────────────────────────────

function log(msg: string): void {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  try { appendFileSync(LOG_FILE, line); } catch { /* best-effort */ }
}

// ── State ──────────────────────────────────────────────────────────

let extensionSocket: WebSocket | null = null;
let heartbeatInterval: ReturnType<typeof setInterval> | null = null;
let nextDaemonId = 1;
const pendingMap = new Map<number, { client: Socket; originalId: number }>();
const clients = new Set<Socket>();

function isExtUp(): boolean {
  return extensionSocket !== null && extensionSocket.readyState === WebSocket.OPEN;
}

function broadcastStatus(): void {
  const encoded = encodeMessage({ type: "status", extensionConnected: isExtUp() } as BridgeStatusEvent);
  for (const c of clients) c.write(encoded);
}

// ── Extension (WebSocket) handler ──────────────────────────────────

function setupExtensionHandler(ws: WebSocket): void {
  extensionSocket = ws;
  log("Chrome extension connected");
  broadcastStatus();
  if (heartbeatInterval) clearInterval(heartbeatInterval);
  heartbeatInterval = setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "heartbeat" }));
  }, HEARTBEAT_MS);

  ws.on("message", (data) => {
    try {
      const msg = JSON.parse(data.toString());
      if (msg.id !== undefined && pendingMap.has(msg.id)) {
        const pending = pendingMap.get(msg.id)!;
        pendingMap.delete(msg.id);
        const resp: BridgeResponse = {
          type: "response", id: pending.originalId,
          ...(msg.error !== undefined ? { error: msg.error } : { result: msg.result }),
        };
        pending.client.write(encodeMessage(resp));
      }
    } catch (err) { log(`Failed to parse extension message: ${err}`); }
  });

  ws.on("close", () => {
    log("Chrome extension disconnected");
    extensionSocket = null;
    if (heartbeatInterval) { clearInterval(heartbeatInterval); heartbeatInterval = null; }
    for (const [daemonId, pending] of pendingMap) {
      pending.client.write(encodeMessage({ type: "response", id: pending.originalId, error: "Extension disconnected" } as BridgeResponse));
      pendingMap.delete(daemonId);
    }
    broadcastStatus();
  });
}

// ── MCP client (Unix socket) handler ───────────────────────────────

function handleClientData(client: Socket, line: string): void {
  try {
    const msg = JSON.parse(line) as BridgeRequest;
    if (msg.type !== "request") return;
    if (!isExtUp()) {
      client.write(encodeMessage({ type: "response", id: msg.id, error: "Extension not connected" } as BridgeResponse));
      return;
    }
    const daemonId = nextDaemonId++;
    pendingMap.set(daemonId, { client, originalId: msg.id });
    extensionSocket!.send(JSON.stringify({ id: daemonId, method: msg.method, params: msg.params }));
  } catch (err) { log(`Failed to handle client message: ${err}`); }
}

function setupClient(client: Socket): void {
  log("MCP client connected");
  clients.add(client);
  client.write(encodeMessage({ type: "status", extensionConnected: isExtUp() } as BridgeStatusEvent));
  let buffer = "";
  client.on("data", (chunk) => {
    buffer += chunk.toString();
    let idx: number;
    while ((idx = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 1);
      if (line.trim()) handleClientData(client, line);
    }
  });
  client.on("close", () => {
    log("MCP client disconnected");
    clients.delete(client);
    for (const [id, p] of pendingMap) { if (p.client === client) pendingMap.delete(id); }
  });
  client.on("error", (err) => { log(`MCP client error: ${err}`); clients.delete(client); });
}

// ── Startup ────────────────────────────────────────────────────────

/** Kill any process holding our port (stale old-style bridges). */
function killPortHolder(): void {
  try {
    const out = execSync(`lsof -ti :${BRIDGE_PORT}`, { encoding: "utf-8" }).trim();
    if (!out) return;
    for (const pid of out.split("\n").map((p) => p.trim()).filter(Boolean)) {
      if (pid === String(process.pid)) continue;
      log(`Killing stale process ${pid} on port ${BRIDGE_PORT}`);
      try { process.kill(Number(pid), "SIGTERM"); } catch { /* already gone */ }
    }
  } catch { /* lsof returns non-zero when no matches */ }
}

function tryListen(): Promise<WebSocketServer> {
  return new Promise((resolve, reject) => {
    const wss = new WebSocketServer({ port: BRIDGE_PORT, host: "127.0.0.1" });
    wss.on("listening", () => { log(`WebSocket server listening on port ${BRIDGE_PORT}`); resolve(wss); });
    wss.on("error", (err: NodeJS.ErrnoException) => { wss.close(); reject(err); });
    wss.on("connection", (ws) => setupExtensionHandler(ws));
  });
}

async function startWss(): Promise<WebSocketServer> {
  try {
    return await tryListen();
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === "EADDRINUSE") {
      log(`Port ${BRIDGE_PORT} in use, killing stale process...`);
      killPortHolder();
      await new Promise((r) => setTimeout(r, 1000));
      return tryListen();
    }
    throw err;
  }
}

async function start(): Promise<void> {
  mkdirSync(DAEMON_DIR, { recursive: true });
  if (existsSync(SOCKET_PATH)) { try { unlinkSync(SOCKET_PATH); } catch { /* ignore */ } }
  writeFileSync(PID_FILE, String(process.pid));
  log(`Daemon starting (pid ${process.pid})`);

  const wss = await startWss();

  const uds = createServer((client) => setupClient(client));
  uds.listen(SOCKET_PATH, () => log(`Unix socket listening on ${SOCKET_PATH}`));

  const shutdown = () => {
    log("Daemon shutting down");
    if (heartbeatInterval) clearInterval(heartbeatInterval);
    wss.close(); uds.close();
    for (const c of clients) c.destroy();
    try { unlinkSync(SOCKET_PATH); } catch { /* ignore */ }
    try { unlinkSync(PID_FILE); } catch { /* ignore */ }
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start();
