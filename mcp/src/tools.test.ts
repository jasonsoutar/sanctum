import { describe, it, expect, vi, beforeEach } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { setPatterns } from "./whitelist.js";

// Mock the bridge module
vi.mock("./bridge.js", () => ({
  isExtensionConnected: vi.fn(),
  sendToExtension: vi.fn(),
}));

import { isExtensionConnected, sendToExtension } from "./bridge.js";
import { registerTools } from "./tools.js";

const mockIsConnected = vi.mocked(isExtensionConnected);
const mockSendToExtension = vi.mocked(sendToExtension);

// Helper: create a server and extract a tool handler
function getToolHandler(toolName: string) {
  const server = new McpServer({ name: "test", version: "0.0.1" });
  registerTools(server);

  const tool = (server as any)._registeredTools?.[toolName];
  if (!tool) {
    throw new Error(`Tool "${toolName}" not registered. Available: ${Object.keys((server as any)._registeredTools || {}).join(", ")}`);
  }
  // The handler signature is (params, extra) => Promise<result>
  return tool.handler;
}

describe("tools", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setPatterns(["https://allowed.com/*", "https://docs.example.org/*"]);
  });

  describe("list_tabs", () => {
    it("returns error when extension is not connected", async () => {
      mockIsConnected.mockReturnValue(false);
      const handler = await getToolHandler("list_tabs");
      const result = await handler({});
      expect(result.content[0].text).toContain("not connected");
    });

    it("filters tabs by whitelist", async () => {
      mockIsConnected.mockReturnValue(true);
      mockSendToExtension.mockResolvedValue([
        { id: 1, url: "https://allowed.com/page", title: "Allowed", active: true, windowId: 1 },
        { id: 2, url: "https://blocked.com/page", title: "Blocked", active: false, windowId: 1 },
        { id: 3, url: "https://docs.example.org/api", title: "Docs", active: false, windowId: 1 },
      ]);

      const handler = await getToolHandler("list_tabs");
      const result = await handler({});
      const parsed = JSON.parse(result.content[0].text);
      expect(parsed).toHaveLength(2);
      expect(parsed[0].id).toBe(1);
      expect(parsed[1].id).toBe(3);
    });

    it("returns message when no tabs match whitelist", async () => {
      mockIsConnected.mockReturnValue(true);
      mockSendToExtension.mockResolvedValue([
        { id: 1, url: "https://blocked.com/page", title: "Blocked", active: true, windowId: 1 },
      ]);

      const handler = await getToolHandler("list_tabs");
      const result = await handler({});
      expect(result.content[0].text).toContain("No open tabs match");
    });
  });

  describe("navigate", () => {
    it("rejects navigation to non-whitelisted URL", async () => {
      mockIsConnected.mockReturnValue(true);
      const handler = await getToolHandler("navigate");
      const result = await handler({ url: "https://evil.com/phish", tabId: undefined });
      expect(result.content[0].text).toContain("not whitelisted");
    });

    it("allows navigation to whitelisted URL", async () => {
      mockIsConnected.mockReturnValue(true);
      mockSendToExtension.mockResolvedValue({ tabId: 5, url: "https://allowed.com/page" });

      const handler = await getToolHandler("navigate");
      const result = await handler({ url: "https://allowed.com/page", tabId: undefined });
      expect(result.content[0].text).toContain("Navigated tab 5");
    });
  });

  describe("get_page_content", () => {
    it("rejects when tab URL is not whitelisted", async () => {
      mockIsConnected.mockReturnValue(true);
      mockSendToExtension.mockResolvedValue([
        { id: 1, url: "https://blocked.com/page", title: "B", active: true, windowId: 1 },
      ]);

      const handler = await getToolHandler("get_page_content");
      const result = await handler({ tabId: 1 });
      expect(result.content[0].text).toContain("not whitelisted");
    });

    it("returns content for whitelisted tab", async () => {
      mockIsConnected.mockReturnValue(true);
      mockSendToExtension
        .mockResolvedValueOnce([
          { id: 1, url: "https://allowed.com/page", title: "A", active: true, windowId: 1 },
        ])
        .mockResolvedValueOnce({ content: "Hello world" });

      const handler = await getToolHandler("get_page_content");
      const result = await handler({ tabId: 1 });
      expect(result.content[0].text).toBe("Hello world");
    });

    it("returns error for non-existent tab", async () => {
      mockIsConnected.mockReturnValue(true);
      mockSendToExtension.mockResolvedValue([]);

      const handler = await getToolHandler("get_page_content");
      const result = await handler({ tabId: 999 });
      expect(result.content[0].text).toContain("not found");
    });
  });

  describe("screenshot", () => {
    it("rejects screenshot of non-whitelisted tab", async () => {
      mockIsConnected.mockReturnValue(true);
      mockSendToExtension.mockResolvedValue([
        { id: 1, url: "https://blocked.com/page", title: "B", active: true, windowId: 1 },
      ]);

      const handler = await getToolHandler("screenshot");
      const result = await handler({ tabId: 1 });
      expect(result.content[0].text).toContain("not whitelisted");
    });

    it("returns image content for whitelisted tab", async () => {
      mockIsConnected.mockReturnValue(true);
      mockSendToExtension
        .mockResolvedValueOnce([
          { id: 1, url: "https://allowed.com/page", title: "A", active: true, windowId: 1 },
        ])
        .mockResolvedValueOnce({ dataUrl: "data:image/png;base64,abc123" });

      const handler = await getToolHandler("screenshot");
      const result = await handler({ tabId: 1 });
      expect(result.content[0].type).toBe("image");
      expect(result.content[0].data).toBe("abc123");
    });
  });

  describe("click_element", () => {
    it("rejects click on non-whitelisted tab", async () => {
      mockIsConnected.mockReturnValue(true);
      mockSendToExtension.mockResolvedValue([
        { id: 1, url: "https://blocked.com/", title: "B", active: true, windowId: 1 },
      ]);

      const handler = await getToolHandler("click_element");
      const result = await handler({ tabId: 1, selector: "#btn" });
      expect(result.content[0].text).toContain("not whitelisted");
    });
  });

  describe("fill_input", () => {
    it("rejects fill on non-whitelisted tab", async () => {
      mockIsConnected.mockReturnValue(true);
      mockSendToExtension.mockResolvedValue([
        { id: 1, url: "https://blocked.com/", title: "B", active: true, windowId: 1 },
      ]);

      const handler = await getToolHandler("fill_input");
      const result = await handler({ tabId: 1, selector: "#input", value: "test" });
      expect(result.content[0].text).toContain("not whitelisted");
    });
  });
});
