# AGENTS.md — Guidance for AI Agents Working on This Codebase

## Project Overview

This is a minimal MCP (Model Context Protocol) server that bridges AI agents to
a user's Chrome browser. It has three components:

1. **MCP server** (`src/`) — TypeScript, compiled to `dist/`, communicates with
   MCP clients via stdio and with the Chrome extension via WebSocket.
2. **Chrome extension** (`extension/`) — Manifest V3, vanilla JavaScript. Runs
   as a service worker connecting to the MCP server's WebSocket on port 17321.
3. **Whitelist config** (`whitelist.json`) — glob patterns controlling which
   URLs the AI is allowed to access.

## Build and Test

```bash
npm install          # install dependencies
npm run build        # compile TypeScript → dist/
npm test             # run all tests with vitest
npm run test:watch   # tests in watch mode
```

Always run `npm run build` after editing `.ts` files to verify the code
compiles. Always run `npm test` after making changes to confirm nothing is
broken.

## Code Conventions

- **Language**: All code, comments, docs, and commit messages must be in English.
- **Module system**: ES modules (`"type": "module"` in package.json). Use `.js`
  extensions in import paths even when importing `.ts` files (TypeScript's
  `Node16` module resolution requires this).
- **No frameworks in the extension**: The Chrome extension uses vanilla JS with
  no build step. Keep it that way.
- **Error handling**: Tools return error messages as `{ content: [{ type: "text",
  text: "Error: ..." }] }` rather than throwing. This keeps the MCP protocol
  conversation flowing.
- **Whitelist enforcement**: Every tool that accesses a tab must verify the
  tab's URL against the whitelist before executing. This check happens
  server-side in `src/tools.ts`, not in the extension.

## Architecture Rules

- The WebSocket bridge runs on port **17321** (hardcoded in both `src/bridge.ts`
  and `extension/background.js`). If you change it, change both.
- The MCP server communicates with clients via **stdio** only. Do not add HTTP
  or SSE transports.
- The extension auto-reconnects to the WebSocket every 3 seconds. Do not add
  manual connection management beyond what exists.
- `whitelist.json` is read once at server startup. Changes require a server
  restart.

## Key Files

| File | Purpose | Key exports / entry points |
|------|---------|---------------------------|
| `src/server.ts` | Entry point | `main()` — wires whitelist, bridge, MCP server |
| `src/bridge.ts` | WebSocket bridge | `startBridge()`, `sendToExtension()`, `isExtensionConnected()` |
| `src/tools.ts` | MCP tool definitions | `registerTools(server)` — registers all 7 tools |
| `src/whitelist.ts` | Whitelist logic | `loadWhitelist()`, `isUrlAllowed()`, `setPatterns()` |
| `extension/background.js` | Extension service worker | `handleRequest()` dispatches to Chrome APIs |
| `extension/popup.html` | Status UI | Shows connection state, reconnect button |
| `whitelist.json` | Config | Array of glob patterns |

## Adding a New Tool

1. Add the tool definition in `src/tools.ts` inside `registerTools()`. Follow
   the existing pattern:
   - Check `isExtensionConnected()` first.
   - For tab-targeting tools, fetch tabs via `sendToExtension("getTabs")`,
     find the target tab, and verify `isUrlAllowed(tab.url)`.
   - Return results as MCP content objects.
2. Add the corresponding handler in `extension/background.js`:
   - Add a case to the `handleRequest()` switch statement.
   - Implement the handler using Chrome extension APIs.
3. Add tests in `src/tools.test.ts` covering at minimum:
   - Rejection when extension is disconnected.
   - Rejection when the tab URL is not whitelisted.
   - Successful execution with mocked bridge responses.
4. Run `npm run build && npm test` to verify.

## Testing Approach

- **`src/whitelist.test.ts`** — Unit tests for glob pattern matching. Pure
  logic, no mocks needed (uses `setPatterns()` to inject test data).
- **`src/bridge.test.ts`** — Integration tests using real WebSocket
  connections. These bind to port 17321, so they cannot run in parallel with a
  live server. Tests include small delays to handle connection timing.
- **`src/tools.test.ts`** — Tests with mocked bridge (`vi.mock("./bridge.js")`).
  Access tool handlers via `(server as any)._registeredTools[toolName].handler`.

## Things to Avoid

- Do not add localisation or i18n. This is a single-user local tool.
- Do not add authentication. It runs on localhost only.
- Do not add a UI framework to the extension. Keep it vanilla JS.
- Do not add HTTP/SSE transports to the MCP server.
- Do not bypass whitelist checks. Every tool must validate URLs server-side.
