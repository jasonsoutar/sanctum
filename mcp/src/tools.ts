import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { sendToExtension, isExtensionConnected } from "./bridge.js";
import { isUrlAllowed, getAllowedPatterns } from "./whitelist.js";

interface TabInfo {
  id: number;
  url: string;
  title: string;
  active: boolean;
  windowId: number;
}

export function registerTools(server: McpServer): void {
  // --- list_tabs ---
  server.tool(
    "list_tabs",
    "List all open Chrome tabs that match the whitelist. Returns tab id, title, url, and active status.",
    {},
    async () => {
      if (!isExtensionConnected()) {
        return { content: [{ type: "text", text: "Error: Chrome extension is not connected." }] };
      }
      const tabs = (await sendToExtension("getTabs")) as TabInfo[];
      const filtered = tabs.filter((t) => isUrlAllowed(t.url));
      if (filtered.length === 0) {
        return {
          content: [{ type: "text", text: "No open tabs match the whitelist.\nAllowed patterns: " + getAllowedPatterns().join(", ") }],
        };
      }
      return {
        content: [{ type: "text", text: JSON.stringify(filtered, null, 2) }],
      };
    }
  );

  // --- get_page_content ---
  server.tool(
    "get_page_content",
    "Get the text content of a whitelisted Chrome tab. Provide the tab ID from list_tabs.",
    { tabId: z.number().describe("The tab ID to get content from") },
    async ({ tabId }) => {
      if (!isExtensionConnected()) {
        return { content: [{ type: "text", text: "Error: Chrome extension is not connected." }] };
      }
      // Verify the tab URL is whitelisted
      const tabs = (await sendToExtension("getTabs")) as TabInfo[];
      const tab = tabs.find((t) => t.id === tabId);
      if (!tab) {
        return { content: [{ type: "text", text: `Error: Tab ${tabId} not found.` }] };
      }
      if (!isUrlAllowed(tab.url)) {
        return { content: [{ type: "text", text: `Error: Tab URL ${tab.url} is not whitelisted.` }] };
      }
      const result = (await sendToExtension("getPageContent", { tabId })) as { content: string };
      return { content: [{ type: "text", text: result.content }] };
    }
  );

  // --- navigate ---
  server.tool(
    "navigate",
    "Navigate a Chrome tab to a URL. The URL must match the whitelist.",
    {
      url: z.string().url().describe("The URL to navigate to (must be whitelisted)"),
      tabId: z.number().optional().describe("Tab ID to navigate. If omitted, opens a new tab."),
    },
    async ({ url, tabId }) => {
      if (!isUrlAllowed(url)) {
        return {
          content: [{ type: "text", text: `Error: URL ${url} is not whitelisted.\nAllowed: ${getAllowedPatterns().join(", ")}` }],
        };
      }
      if (!isExtensionConnected()) {
        return { content: [{ type: "text", text: "Error: Chrome extension is not connected." }] };
      }
      const result = (await sendToExtension("navigate", { url, tabId })) as { tabId: number; url: string };
      return { content: [{ type: "text", text: `Navigated tab ${result.tabId} to ${result.url}` }] };
    }
  );

  // --- screenshot ---
  server.tool(
    "screenshot",
    "Take a screenshot of a whitelisted Chrome tab. Returns a base64-encoded PNG image.",
    { tabId: z.number().describe("The tab ID to screenshot") },
    async ({ tabId }) => {
      if (!isExtensionConnected()) {
        return { content: [{ type: "text", text: "Error: Chrome extension is not connected." }] };
      }
      const tabs = (await sendToExtension("getTabs")) as TabInfo[];
      const tab = tabs.find((t) => t.id === tabId);
      if (!tab) return { content: [{ type: "text", text: `Error: Tab ${tabId} not found.` }] };
      if (!isUrlAllowed(tab.url)) {
        return { content: [{ type: "text", text: `Error: Tab URL ${tab.url} is not whitelisted.` }] };
      }
      const result = (await sendToExtension("screenshot", { tabId })) as { dataUrl: string };
      // Strip data:image/png;base64, prefix
      const base64 = result.dataUrl.replace(/^data:image\/png;base64,/, "");
      return { content: [{ type: "image", data: base64, mimeType: "image/png" }] };
    }
  );

  // --- click_element ---
  server.tool(
    "click_element",
    "Click an element on a whitelisted Chrome tab using a CSS selector.",
    {
      tabId: z.number().describe("The tab ID"),
      selector: z.string().describe("CSS selector for the element to click"),
    },
    async ({ tabId, selector }) => {
      if (!isExtensionConnected()) {
        return { content: [{ type: "text", text: "Error: Chrome extension is not connected." }] };
      }
      const tabs = (await sendToExtension("getTabs")) as TabInfo[];
      const tab = tabs.find((t) => t.id === tabId);
      if (!tab) return { content: [{ type: "text", text: `Error: Tab ${tabId} not found.` }] };
      if (!isUrlAllowed(tab.url)) {
        return { content: [{ type: "text", text: `Error: Tab URL ${tab.url} is not whitelisted.` }] };
      }
      await sendToExtension("clickElement", { tabId, selector });
      return { content: [{ type: "text", text: `Clicked element matching "${selector}" on tab ${tabId}` }] };
    }
  );

  // --- fill_input ---
  server.tool(
    "fill_input",
    "Fill an input field on a whitelisted Chrome tab using a CSS selector.",
    {
      tabId: z.number().describe("The tab ID"),
      selector: z.string().describe("CSS selector for the input element"),
      value: z.string().describe("Value to fill into the input"),
    },
    async ({ tabId, selector, value }) => {
      if (!isExtensionConnected()) {
        return { content: [{ type: "text", text: "Error: Chrome extension is not connected." }] };
      }
      const tabs = (await sendToExtension("getTabs")) as TabInfo[];
      const tab = tabs.find((t) => t.id === tabId);
      if (!tab) return { content: [{ type: "text", text: `Error: Tab ${tabId} not found.` }] };
      if (!isUrlAllowed(tab.url)) {
        return { content: [{ type: "text", text: `Error: Tab URL ${tab.url} is not whitelisted.` }] };
      }
      await sendToExtension("fillInput", { tabId, selector, value });
      return { content: [{ type: "text", text: `Filled "${selector}" with value on tab ${tabId}` }] };
    }
  );

  // --- get_interactive_elements ---
  server.tool(
    "get_interactive_elements",
    "Get all interactive elements (links, buttons, inputs, selects, textareas) from a whitelisted tab. Useful for discovering what can be clicked or filled.",
    { tabId: z.number().describe("The tab ID") },
    async ({ tabId }) => {
      if (!isExtensionConnected()) {
        return { content: [{ type: "text", text: "Error: Chrome extension is not connected." }] };
      }
      const tabs = (await sendToExtension("getTabs")) as TabInfo[];
      const tab = tabs.find((t) => t.id === tabId);
      if (!tab) return { content: [{ type: "text", text: `Error: Tab ${tabId} not found.` }] };
      if (!isUrlAllowed(tab.url)) {
        return { content: [{ type: "text", text: `Error: Tab URL ${tab.url} is not whitelisted.` }] };
      }
      const result = await sendToExtension("getInteractiveElements", { tabId });
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    }
  );
}
