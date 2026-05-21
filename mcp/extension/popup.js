// Check connection status via the badge text
async function checkStatus() {
  const dot = document.getElementById("statusDot");
  const text = document.getElementById("statusText");
  try {
    const badge = await chrome.action.getBadgeText({});
    if (badge === "ON") {
      dot.className = "dot on";
      text.textContent = "Connected";
    } else {
      dot.className = "dot off";
      text.textContent = "Disconnected";
    }
  } catch {
    dot.className = "dot off";
    text.textContent = "Unknown";
  }
}

document.getElementById("reconnectBtn").addEventListener("click", () => {
  // Send a message to background to reconnect
  chrome.runtime.sendMessage({ action: "reconnect" });
  setTimeout(checkStatus, 1000);
});

checkStatus();
setInterval(checkStatus, 2000);
