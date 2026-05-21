import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createServer, Server, Socket } from "net";
import { tmpdir } from "os";
import { join } from "path";
import { unlinkSync, existsSync, mkdirSync, writeFileSync } from "fs";

// Override constants before importing bridge.ts.
// vi.mock is hoisted, so we cannot reference outer variables — inline everything.
vi.mock("./bridge-protocol.js", async (importOriginal) => {
  const orig = await importOriginal<typeof import("./bridge-protocol.js")>();
  const os = await import("os");
  const path = await import("path");
  return {
    ...orig,
    SOCKET_PATH: path.join(os.tmpdir(), `bridge-test-${process.pid}.sock`),
    PID_FILE: path.join(os.tmpdir(), `bridge-test-${process.pid}.pid`),
    DAEMON_DIR: os.tmpdir(),
    CONNECT_WAIT_MS: 500,
    CONNECT_POLL_MS: 50,
  };
});

import type { BridgeRequest, BridgeResponse, BridgeStatusEvent } from "./bridge-protocol.js";
import { encodeMessage } from "./bridge-protocol.js";

const TEST_SOCK = join(tmpdir(), `bridge-test-${process.pid}.sock`);

// Import after mocks are set up
const { startBridge, isExtensionConnected, sendToExtension, waitForConnection } =
  await import("./bridge.js");

describe("bridge client", () => {
  let mockDaemon: Server | null = null;
  let daemonClients: Socket[] = [];

  function startMockDaemon(opts?: { sendConnected?: boolean; autoRespond?: boolean }): Promise<void> {
    const sendConnected = opts?.sendConnected ?? true;
    const autoRespond = opts?.autoRespond ?? true;
    return new Promise((resolve) => {
      mockDaemon = createServer((client) => {
        daemonClients.push(client);
        const status: BridgeStatusEvent = {
          type: "status",
          extensionConnected: sendConnected,
        };
        client.write(encodeMessage(status));

        if (autoRespond) {
          let buffer = "";
          client.on("data", (chunk) => {
            buffer += chunk.toString();
            let idx: number;
            while ((idx = buffer.indexOf("\n")) !== -1) {
              const line = buffer.slice(0, idx);
              buffer = buffer.slice(idx + 1);
              if (!line.trim()) continue;
              try {
                const msg = JSON.parse(line) as BridgeRequest;
                if (msg.type === "request") {
                  const resp: BridgeResponse = {
                    type: "response",
                    id: msg.id,
                    result: { echo: msg.method },
                  };
                  client.write(encodeMessage(resp));
                }
              } catch { /* ignore */ }
            }
          });
        }
      });
      if (existsSync(TEST_SOCK)) {
        try { unlinkSync(TEST_SOCK); } catch { /* ignore */ }
      }
      mockDaemon.listen(TEST_SOCK, () => resolve());
    });
  }

  // Write a fake PID file pointing at our own PID so isDaemonRunning() returns true
  beforeEach(() => {
    const pidFile = join(tmpdir(), `bridge-test-${process.pid}.pid`);
    mkdirSync(tmpdir(), { recursive: true });
    writeFileSync(pidFile, String(process.pid));
  });

  afterEach(() => {
    for (const c of daemonClients) c.destroy();
    daemonClients = [];
    if (mockDaemon) {
      mockDaemon.close();
      mockDaemon = null;
    }
    if (existsSync(TEST_SOCK)) {
      try { unlinkSync(TEST_SOCK); } catch { /* ignore */ }
    }
  });

  it("reports disconnected when not connected to daemon", () => {
    expect(isExtensionConnected()).toBe(false);
  });

  it("waitForConnection returns false after timeout when daemon says extension is not connected", async () => {
    await startMockDaemon({ sendConnected: false });
    await startBridge();
    const result = await waitForConnection();
    expect(result).toBe(false);
  }, 5000);

  it("connects to daemon and reports extension connected", async () => {
    await startMockDaemon({ sendConnected: true });
    await startBridge();
    // Give a moment for the status message to arrive
    await new Promise((r) => setTimeout(r, 50));
    expect(isExtensionConnected()).toBe(true);
  });

  it("sends request and receives response via daemon", async () => {
    await startMockDaemon({ sendConnected: true });
    await startBridge();
    await new Promise((r) => setTimeout(r, 50));

    const result = await sendToExtension("getTabs");
    expect(result).toEqual({ echo: "getTabs" });
  });

  it("rejects pending requests when daemon disconnects", async () => {
    // Use a non-responding daemon so the request stays pending
    await startMockDaemon({ sendConnected: true, autoRespond: false });
    await startBridge();
    await new Promise((r) => setTimeout(r, 50));

    const promise = sendToExtension("getTabs");

    // Small delay then destroy connection
    await new Promise((r) => setTimeout(r, 20));
    for (const c of daemonClients) c.destroy();
    daemonClients = [];

    await expect(promise).rejects.toThrow();
  }, 5000);

  it("rejects on error response from daemon", async () => {
    // Start a daemon that returns errors
    await new Promise<void>((resolve) => {
      mockDaemon = createServer((client) => {
        daemonClients.push(client);
        const status: BridgeStatusEvent = { type: "status", extensionConnected: true };
        client.write(encodeMessage(status));

        let buffer = "";
        client.on("data", (chunk) => {
          buffer += chunk.toString();
          let idx: number;
          while ((idx = buffer.indexOf("\n")) !== -1) {
            const line = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 1);
            if (!line.trim()) continue;
            try {
              const msg = JSON.parse(line) as BridgeRequest;
              if (msg.type === "request") {
                const resp: BridgeResponse = {
                  type: "response",
                  id: msg.id,
                  error: "Something went wrong",
                };
                client.write(encodeMessage(resp));
              }
            } catch { /* ignore */ }
          }
        });
      });
      if (existsSync(TEST_SOCK)) {
        try { unlinkSync(TEST_SOCK); } catch { /* ignore */ }
      }
      mockDaemon.listen(TEST_SOCK, () => resolve());
    });

    await startBridge();
    await new Promise((r) => setTimeout(r, 50));

    await expect(sendToExtension("badMethod")).rejects.toThrow("Something went wrong");
  });
});
