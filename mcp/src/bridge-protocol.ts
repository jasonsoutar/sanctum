import { homedir } from "os";
import { join } from "path";

// ── Directory & paths ──────────────────────────────────────────────
export const DAEMON_DIR = join(homedir(), ".chrome-mcp");
export const SOCKET_PATH = join(DAEMON_DIR, "bridge.sock");
export const PID_FILE = join(DAEMON_DIR, "bridge.pid");
export const LOG_FILE = join(DAEMON_DIR, "daemon.log");
export const BRIDGE_PORT = 17321;

// ── Timeouts ───────────────────────────────────────────────────────
export const REQUEST_TIMEOUT_MS = 15000;
export const CONNECT_WAIT_MS = 10000;
export const CONNECT_POLL_MS = 250;
export const HEARTBEAT_MS = 5000;

// ── Message types ──────────────────────────────────────────────────

/** MCP client → daemon: execute something on the Chrome extension. */
export interface BridgeRequest {
  type: "request";
  id: number;
  method: string;
  params?: unknown;
}

/** Daemon → MCP client: response to a BridgeRequest. */
export interface BridgeResponse {
  type: "response";
  id: number;
  result?: unknown;
  error?: string;
}

/** Daemon → MCP client: extension connection status change. */
export interface BridgeStatusEvent {
  type: "status";
  extensionConnected: boolean;
}

export type DaemonMessage = BridgeResponse | BridgeStatusEvent;
export type ClientMessage = BridgeRequest;

// ── Newline-delimited JSON framing ─────────────────────────────────

export function encodeMessage(msg: unknown): string {
  return JSON.stringify(msg) + "\n";
}
