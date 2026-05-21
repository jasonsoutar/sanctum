# Chrome MCP POC

A minimal, local-only MCP (Model Context Protocol) server that gives AI agents
controlled access to webpages open in your Chrome browser. It reuses your
existing sessions (cookies, logins, extensions) and restricts access to a
configurable whitelist of URL patterns.

## Architecture

```
Session 1 (MCP) ──┐                              ┌── Chrome Extension
                   ├── Unix Socket ──→ Bridge Daemon ──→ WS :17321 ──→│
Session 2 (MCP) ──┘   ~/.chrome-mcp/    (stays    └── (auto-reconnects)
                       bridge.sock       alive)
```

A standalone **bridge daemon** owns port 17321 and persists across MCP sessions.
Each MCP server connects to it via Unix domain socket. This means starting a
second AI session no longer kills the first one's connection.

| Component | Location | Language |
|-----------|----------|----------|
| MCP server (client) | `src/` → compiled to `dist/` | TypeScript (Node.js) |
| Bridge daemon | `src/bridge-daemon.ts` → `dist/bridge-daemon.js` | TypeScript (Node.js) |
| Chrome extension | `extension/` | Vanilla JavaScript |
| Whitelist config | `whitelist.json` | JSON |

## Prerequisites

- **Node.js** ≥ 18
- **Chrome** or Chromium-based browser
- An MCP-compatible AI client (Augment, Claude Desktop, etc.)

## Quick Start

### 1. Install and build

```bash
npm install
npm run build
```

### 2. Load the Chrome extension

1. Open `chrome://extensions/` in Chrome.
2. Enable **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked** and select the `extension/` directory.
4. The extension icon should appear with a blue square. The badge will show
   **OFF** (red) until the MCP server is running.

### 3. Configure the whitelist

Edit `whitelist.json` in the project root:

```json
{
  "allowedPatterns": [
    "https://developer.mozilla.org/*",
    "https://docs.github.com/*",
    "https://stackoverflow.com/*",
    "https://en.wikipedia.org/*"
  ]
}
```

- Use `*` as a glob wildcard (translates to `.*` internally).
- Only tabs whose URLs match at least one pattern are visible to the AI agent.
- The server reads this file on startup. Restart the server after editing.

### 4. Add to your MCP client

Add this entry to your MCP client configuration:

```json
{
  "mcpServers": {
    "chrome-mcp": {
      "command": "node",
      "args": ["/absolute/path/to/sanctum/mcp/dist/server.js"]
    }
  }
}
```

Replace the path with the actual absolute path to `dist/server.js` on your
machine.

### 5. Verify

1. Open or restart your MCP client — it will spawn the server via stdio.
2. The Chrome extension auto-connects to the WebSocket bridge on port **17321**.
3. The extension badge should switch to **ON** (green).
4. Ask the AI to "list my open tabs" to confirm everything works.

## Available Tools

| Tool | Parameters | Description |
|------|------------|-------------|
| `list_tabs` | _(none)_ | List all open Chrome tabs that match the whitelist. Returns tab id, title, URL, and active status. |
| `get_page_content` | `tabId: number` | Extract the visible text content (`innerText`) from a whitelisted tab. |
| `navigate` | `url: string`, `tabId?: number` | Navigate to a whitelisted URL. Opens a new tab if `tabId` is omitted. |
| `screenshot` | `tabId: number` | Capture a PNG screenshot of a whitelisted tab (returns base64 image). |
| `click_element` | `tabId: number`, `selector: string` | Click a DOM element matching the CSS selector. |
| `fill_input` | `tabId: number`, `selector: string`, `value: string` | Set the value of an input/textarea and dispatch `input`+`change` events. |
| `get_interactive_elements` | `tabId: number` | List up to 200 interactive elements (links, buttons, inputs, selects, textareas) with suggested CSS selectors. |

Every tool that targets a tab verifies the tab's URL against the whitelist
before executing.

## Project Structure

```
mcp/
├── src/
│   ├── server.ts          # Entry point — wires MCP server, bridge, whitelist
│   ├── bridge.ts          # Unix socket client — connects to bridge daemon
│   ├── bridge-daemon.ts   # Standalone daemon — WS server + Unix socket server
│   ├── bridge-protocol.ts # Shared message types, constants, framing
│   ├── tools.ts           # MCP tool definitions and handlers
│   ├── whitelist.ts       # Loads whitelist.json, glob-to-regex matching
│   ├── bridge.test.ts     # Bridge client tests (mock Unix socket)
│   ├── tools.test.ts      # Tool whitelist enforcement and response tests
│   └── whitelist.test.ts  # URL pattern matching tests
├── extension/
│   ├── manifest.json      # Chrome Manifest V3
│   ├── background.js      # Service worker — WebSocket client, Chrome API calls
│   ├── popup.html/js      # Status popup with reconnect button
│   └── icon*.png          # Extension icons
├── whitelist.json         # Allowed URL patterns
├── package.json
└── tsconfig.json
```

## Development

```bash
npm run dev          # Watch mode — recompiles on save
npm test             # Run all tests (vitest)
npm run test:watch   # Run tests in watch mode
npm run build        # One-off production build
npm run daemon       # Manually start the bridge daemon (usually auto-spawned)
```

Daemon logs are written to `~/.chrome-mcp/daemon.log`. Bridge client logs go
to the MCP server's stderr (visible in your MCP client's log output).

## How It Works

1. The MCP client (your AI tool) spawns the server as a child process and
   communicates over **stdio** using the MCP protocol.
2. On startup, the server reads `whitelist.json` and calls `startBridge()`,
   which spawns the **bridge daemon** (if not already running) and connects
   to it via a Unix domain socket at `~/.chrome-mcp/bridge.sock`.
3. The bridge daemon opens a **WebSocket server** on port 17321. The Chrome
   extension's service worker connects to it and auto-reconnects every 3s.
4. When the AI calls a tool, the MCP server sends a request over the Unix
   socket. The daemon remaps the ID and forwards it to the extension over
   WebSocket. The extension executes the Chrome API call and sends the
   result back through the same chain.
5. The server checks every request against the whitelist before forwarding it
   to the extension. Non-matching URLs are rejected immediately.
6. The daemon persists across MCP sessions — multiple AI clients can share
   the same extension connection without conflict.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|-------------|-----|
| Extension badge shows **OFF** (red) | MCP server is not running | Start or restart your MCP client so it spawns the server |
| "Chrome extension is not connected" | Extension not loaded, or wrong port | Reload the extension; check nothing else is using port 17321 |
| "URL is not whitelisted" | URL not in `whitelist.json` | Add a matching pattern and restart the server |
| Tool returns empty content | Page hasn't fully loaded, or is a `chrome://` page | Wait for the page to load; `chrome://` pages can't be scripted |
| Screenshot is blank | Tab was not visible when captured | The tool switches to the tab first, but very fast page loads may need a retry |

## Security Notes

- **Local only.** The WebSocket server binds to `127.0.0.1`. Nothing is
  exposed to the network.
- **Whitelist enforced server-side.** Even if the extension is compromised, the
  MCP server rejects requests for non-whitelisted URLs.
- **No data leaves your machine.** The MCP protocol runs over stdio to a local
  process. What your AI client does with the data depends on the client.

## License

MIT
