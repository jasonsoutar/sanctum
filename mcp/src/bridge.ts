/**
 * Bridge client — connects to the bridge daemon via Unix domain socket.
 *
 * Exports the same API surface as the old bridge.ts so that tools.ts and
 * server.ts continue to work unchanged.
 */

import { connect, Socket } from "net";
import { spawn } from "child_process";
import { existsSync, readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import {
  SOCKET_PATH,
  PID_FILE,
  DAEMON_DIR,
  REQUEST_TIMEOUT_MS,
  CONNECT_WAIT_MS,
  CONNECT_POLL_MS,
  encodeMessage,
} from "./bridge-protocol.js";
import type { BridgeRequest, DaemonMessage } from "./bridge-protocol.js";

type RequestResolver = {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
};

let socket: Socket | null = null;
let extensionConnected = false;
let requestId = 0;
const pendingRequests = new Map<number, RequestResolver>();

// ── Incoming message handling ──────────────────────────────────────

function handleDaemonMessage(msg: DaemonMessage): void {
  if (msg.type === "status") {
    console.error(`[bridge] Status from daemon: extensionConnected=${msg.extensionConnected}`);
    extensionConnected = msg.extensionConnected;
    return;
  }
  if (msg.type === "response") {
    console.error(`[bridge] Response from daemon: id=${msg.id} error=${msg.error ?? "none"}`);
    if (pendingRequests.has(msg.id)) {
      const pending = pendingRequests.get(msg.id)!;
      clearTimeout(pending.timer);
      pendingRequests.delete(msg.id);
      if (msg.error) {
        pending.reject(new Error(msg.error));
      } else {
        pending.resolve(msg.result);
      }
    }
  }
}

// ── Connection to daemon ───────────────────────────────────────────

function connectToDaemon(): Promise<void> {
  // Close any previous socket so its stale events don't interfere
  if (socket) {
    socket.removeAllListeners();
    socket.destroy();
    socket = null;
  }
  extensionConnected = false;

  return new Promise((resolve, reject) => {
    const sock = connect(SOCKET_PATH);
    let buffer = "";

    sock.on("connect", () => {
      socket = sock;
      console.error("[bridge] Connected to bridge daemon");
      resolve();
    });

    sock.on("data", (chunk) => {
      buffer += chunk.toString();
      let idx: number;
      while ((idx = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 1);
        if (line.trim()) {
          try {
            handleDaemonMessage(JSON.parse(line) as DaemonMessage);
          } catch (err) {
            console.error("[bridge] Failed to parse daemon message:", err);
          }
        }
      }
    });

    sock.on("close", () => {
      // Guard: only reset state if this is still the active socket
      if (socket !== sock) return;
      console.error("[bridge] Disconnected from bridge daemon");
      socket = null;
      extensionConnected = false;
      // Reject all pending
      for (const [id, pending] of pendingRequests) {
        clearTimeout(pending.timer);
        pending.reject(new Error("Bridge daemon disconnected"));
        pendingRequests.delete(id);
      }
    });

    sock.on("error", (err) => {
      if (!socket) reject(err); // only reject if we never connected
    });
  });
}

function isDaemonRunning(): boolean {
  if (!existsSync(PID_FILE)) return false;
  try {
    const pid = Number(readFileSync(PID_FILE, "utf-8").trim());
    process.kill(pid, 0); // signal 0 = existence check
    return true;
  } catch {
    return false;
  }
}

function spawnDaemon(): Promise<void> {
  return new Promise((resolve) => {
    const thisFile = fileURLToPath(import.meta.url);
    const daemonScript = join(dirname(thisFile), "bridge-daemon.js");

    const child = spawn(process.execPath, [daemonScript], {
      detached: true,
      stdio: "ignore",
      env: { ...process.env },
    });
    child.unref();
    console.error("[bridge] Spawned bridge daemon (pid", child.pid, ")");

    // Give the daemon a moment to create the socket
    setTimeout(resolve, 500);
  });
}

// ── Public API (same exports as before) ────────────────────────────

/**
 * Start the bridge client. Spawns the daemon if it isn't running, then
 * connects via Unix socket. Non-fatal — tools will report "not connected"
 * until the daemon is reachable.
 */
export async function startBridge(): Promise<void> {
  const daemonAlive = isDaemonRunning();
  console.error(`[bridge] startBridge: daemonAlive=${daemonAlive}, socketPath=${SOCKET_PATH}`);
  try {
    if (!daemonAlive) {
      console.error("[bridge] Daemon not running, spawning...");
      await spawnDaemon();
    }
    console.error("[bridge] Connecting to daemon...");
    await connectToDaemon();
    console.error(`[bridge] Connected. extensionConnected=${extensionConnected}`);
  } catch (err) {
    console.error("[bridge] Could not connect to daemon:", err);
    // Non-fatal
  }
}

export function isExtensionConnected(): boolean {
  return extensionConnected && socket !== null;
}

export function waitForConnection(): Promise<boolean> {
  if (isExtensionConnected()) return Promise.resolve(true);
  console.error(`[bridge] waitForConnection: polling for ${CONNECT_WAIT_MS}ms...`);
  return new Promise((resolve) => {
    const deadline = Date.now() + CONNECT_WAIT_MS;
    const poll = () => {
      if (isExtensionConnected()) {
        console.error("[bridge] waitForConnection: connected!");
        return resolve(true);
      }
      if (Date.now() >= deadline) {
        console.error("[bridge] waitForConnection: timed out");
        return resolve(false);
      }
      setTimeout(poll, CONNECT_POLL_MS);
    };
    poll();
  });
}

export async function sendToExtension(method: string, params?: unknown): Promise<unknown> {
  console.error(`[bridge] sendToExtension(${method}): extensionConnected=${extensionConnected}, socket=${socket !== null}`);
  if (!isExtensionConnected()) {
    console.error("[bridge] Extension not connected, waiting up to 10s...");
    const connected = await waitForConnection();
    if (!connected) {
      throw new Error(
        "Chrome extension is not connected. Make sure the extension is installed and the page is open."
      );
    }
    console.error("[bridge] Extension connected, proceeding.");
  }

  const id = ++requestId;
  const req: BridgeRequest = { type: "request", id, method, params };
  console.error(`[bridge] Sending request id=${id} method=${method}`);

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingRequests.delete(id);
      console.error(`[bridge] Request id=${id} method=${method} TIMED OUT`);
      reject(new Error(`Request ${method} timed out after ${REQUEST_TIMEOUT_MS}ms`));
    }, REQUEST_TIMEOUT_MS);

    pendingRequests.set(id, { resolve, reject, timer });
    socket!.write(encodeMessage(req));
  });
}
