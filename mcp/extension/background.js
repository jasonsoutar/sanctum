// Chrome MCP Bridge - Background Service Worker
// Connects to the MCP server's WebSocket bridge and handles requests.

const BRIDGE_URL = "ws://127.0.0.1:17321";
const RECONNECT_ALARM = "mcp-reconnect";
const FAST_RECONNECT_MS = 2000;  // 2s retry while service worker is awake
const FAST_RECONNECT_MAX = 15;   // try fast reconnect up to 15 times (~30s)
let ws = null;
let connected = false;
let fastReconnectCount = 0;
let fastReconnectTimer = null;

function connect() {
  if (ws && (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN)) {
    return;
  }

  try {
    ws = new WebSocket(BRIDGE_URL);
  } catch (err) {
    console.error("[mcp-bridge] Failed to create WebSocket:", err);
    scheduleReconnect();
    return;
  }

  ws.onopen = () => {
    connected = true;
    fastReconnectCount = 0;
    if (fastReconnectTimer) { clearTimeout(fastReconnectTimer); fastReconnectTimer = null; }
    console.log("[mcp-bridge] Connected to MCP server");
    updateBadge("ON", "#4CAF50");
    // Don't clear the alarm — it serves as a safety net to wake the service
    // worker if the heartbeat stops and Chrome terminates us. The alarm
    // handler checks connection state before doing anything expensive.
  };

  ws.onclose = () => {
    connected = false;
    ws = null;
    console.log("[mcp-bridge] Disconnected from MCP server");
    updateBadge("OFF", "#F44336");
    scheduleReconnect();
  };

  ws.onerror = (err) => {
    console.error("[mcp-bridge] WebSocket error:", err);
  };

  ws.onmessage = async (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      console.error("[mcp-bridge] Invalid message:", event.data);
      return;
    }

    // Ignore heartbeat messages — they just keep the service worker alive
    if (msg.type === "heartbeat") return;

    try {
      const result = await handleRequest(msg.method, msg.params);
      ws.send(JSON.stringify({ id: msg.id, result }));
    } catch (err) {
      ws.send(JSON.stringify({ id: msg.id, error: err.message || String(err) }));
    }
  };
}

function scheduleReconnect() {
  // While the service worker is alive (e.g. just disconnected after
  // receiving heartbeat pings), use fast setTimeout-based retries.
  // Once those are exhausted, fall back to chrome.alarms which survive
  // service worker termination but fire at ~30s minimum intervals.
  if (fastReconnectCount < FAST_RECONNECT_MAX) {
    fastReconnectCount++;
    fastReconnectTimer = setTimeout(() => {
      fastReconnectTimer = null;
      connect();
    }, FAST_RECONNECT_MS);
  } else {
    chrome.alarms.create(RECONNECT_ALARM, { periodInMinutes: 0.5 });
  }
}

// Alarm listener — wakes the service worker and retries connection.
// This fires even while connected (we keep the alarm running), but
// connect() is a no-op if already connected.
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === RECONNECT_ALARM) {
    if (!connected) {
      fastReconnectCount = 0;
      connect();
    }
  }
});

function updateBadge(text, color) {
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color });
}

// --- Request Handlers ---

async function handleRequest(method, params) {
  switch (method) {
    case "getTabs":
      return handleGetTabs();
    case "getPageContent":
      return handleGetPageContent(params);
    case "navigate":
      return handleNavigate(params);
    case "screenshot":
      return handleScreenshot(params);
    case "clickElement":
      return handleClickElement(params);
    case "fillInput":
      return handleFillInput(params);
    case "getInteractiveElements":
      return handleGetInteractiveElements(params);
    default:
      throw new Error(`Unknown method: ${method}`);
  }
}

async function handleGetTabs() {
  const tabs = await chrome.tabs.query({});
  return tabs.map((t) => ({
    id: t.id,
    url: t.url || "",
    title: t.title || "",
    active: t.active,
    windowId: t.windowId,
  }));
}

async function handleGetPageContent(params) {
  const { tabId } = params;
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => document.body.innerText,
  });
  return { content: results[0]?.result || "" };
}

async function handleNavigate(params) {
  const { url, tabId } = params;
  if (tabId) {
    await chrome.tabs.update(tabId, { url });
    return { tabId, url };
  } else {
    const tab = await chrome.tabs.create({ url });
    return { tabId: tab.id, url };
  }
}

async function handleScreenshot(params) {
  const { tabId } = params;
  // Switch to the tab's window and make it active first
  const tab = await chrome.tabs.get(tabId);
  await chrome.windows.update(tab.windowId, { focused: true });
  await chrome.tabs.update(tabId, { active: true });
  // Small delay for the tab to render
  await new Promise((r) => setTimeout(r, 300));
  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
    format: "png",
  });
  return { dataUrl };
}

async function handleClickElement(params) {
  const { tabId, selector } = params;
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: (sel) => {
      const el = document.querySelector(sel);
      if (!el) throw new Error(`Element not found: ${sel}`);
      el.click();
      return true;
    },
    args: [selector],
  });
  if (results[0]?.error) throw new Error(results[0].error.message);
  return { clicked: true };
}

async function handleFillInput(params) {
  const { tabId, selector, value } = params;
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: (sel, val) => {
      const el = document.querySelector(sel);
      if (!el) throw new Error(`Element not found: ${sel}`);
      el.focus();
      el.value = val;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    },
    args: [selector, value],
  });
  if (results[0]?.error) throw new Error(results[0].error.message);
  return { filled: true };
}

async function handleGetInteractiveElements(params) {
  const { tabId } = params;
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const selectors = "a[href], button, input, select, textarea, [role='button'], [onclick]";
      const elements = document.querySelectorAll(selectors);
      return Array.from(elements).slice(0, 200).map((el, i) => ({
        index: i,
        tag: el.tagName.toLowerCase(),
        type: el.getAttribute("type") || undefined,
        text: (el.textContent || "").trim().substring(0, 100),
        href: el.getAttribute("href") || undefined,
        name: el.getAttribute("name") || undefined,
        id: el.id || undefined,
        placeholder: el.getAttribute("placeholder") || undefined,
        selector: el.id ? `#${el.id}` : el.name ? `[name="${el.name}"]` : undefined,
      }));
    },
  });
  return results[0]?.result || [];
}

// Listen for reconnect messages from popup
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "reconnect") {
    if (ws) {
      try { ws.close(); } catch {}
    }
    ws = null;
    connected = false;
    connect();
  }
});

// Ensure the reconnect alarm is always running. This is the safety net that
// wakes the service worker even if it was terminated while the server was down.
// Chrome enforces a minimum interval of ~30s for MV3 alarms.
chrome.alarms.create(RECONNECT_ALARM, { periodInMinutes: 0.5 });

// Connect immediately when the service worker starts
connect();

// Also connect on explicit Chrome events that wake the service worker
chrome.runtime.onInstalled.addListener(() => connect());
chrome.runtime.onStartup.addListener(() => connect());
