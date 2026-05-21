import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { startBridge } from "./bridge.js";
import { loadWhitelist } from "./whitelist.js";
import { registerTools } from "./tools.js";

async function main() {
  // Load whitelist config
  loadWhitelist();

  // Create and connect the MCP server FIRST so auggie's handshake succeeds
  // immediately. The bridge can start in the background.
  const server = new McpServer({
    name: "chrome-mcp-poc",
    version: "1.0.0",
  });

  // Register all tools
  registerTools(server);

  // Connect via stdio transport (must happen before startBridge so auggie
  // doesn't see "Connection closed")
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[server] MCP server connected via stdio");

  // Start WebSocket bridge for Chrome extension (non-fatal if it fails)
  await startBridge();
  console.error("[server] Chrome MCP POC server fully running");
}

main().catch((err) => {
  console.error("[server] Fatal error:", err);
  process.exit(1);
});
