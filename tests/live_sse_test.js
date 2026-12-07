const path = require("path");
const puppeteer = require("puppeteer-core");
const { startStaticServer, stopStaticServer } = require("./static_server");

const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const webDirectory = path.resolve(__dirname, "..", "web");
const defaultServerBaseUrl = "http://47.102.199.230:7860";

/**
 * Sends one device heartbeat to the live server.
 * @param {string} serverBaseUrl
 * @param {string} deviceId
 * @returns {Promise<void>}
 */
async function sendHeartbeat(serverBaseUrl, deviceId) {
  const response = await fetch(
    `${serverBaseUrl}/api/v1/devices/${encodeURIComponent(deviceId)}/statuses`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        alive: true,
        timestamp: Math.floor(Date.now() / 1000),
      }),
    },
  );
  if (response.status !== 201) {
    throw new Error(`Heartbeat failed with HTTP ${response.status}`);
  }
}

/**
 * Verifies a real browser SSE subscription against the live server.
 * @returns {Promise<void>}
 */
async function main() {
  const serverBaseUrl =
    process.argv[2] || defaultServerBaseUrl;
  const deviceId = `final_sse_${Date.now()}`;
  await sendHeartbeat(serverBaseUrl, deviceId);
  const heartbeatTimer = setInterval(() => {
    void sendHeartbeat(serverBaseUrl, deviceId).catch(() => {});
  }, 3000);

  const { server, baseUrl } = await startStaticServer(webDirectory);
  const browser = await puppeteer.launch({
    executablePath: edgePath,
    headless: true,
    args: ["--no-first-run", "--disable-gpu"],
  });
  const pageErrors = [];

  try {
    const page = await browser.newPage();
    page.on("pageerror", error => pageErrors.push(error.message));
    await page.goto(`${baseUrl}/index.html`, { waitUntil: "networkidle0" });

    await page.evaluate(
      ({ serverUrl, testDeviceId }) => {
        document.getElementById("serverBaseUrlInput").value = serverUrl;
        document.getElementById("buttonSaveServerUrl").click();
        document.getElementById("manualDeviceIdInput").value = testDeviceId;
        document.getElementById("buttonSubscribeSse").click();
      },
      { serverUrl: serverBaseUrl, testDeviceId: deviceId },
    );

    await page.waitForFunction(
      () =>
        document
          .getElementById("sseStatusText")
          .textContent.includes("SSE 监听中"),
      { timeout: 15000 },
    );

    const result = await page.evaluate(() => ({
      statusText: document.getElementById("sseStatusText").textContent,
      deviceId: document.getElementById("currentDeviceIdDisplay").textContent,
      recentLogs: Array.from(
        document.querySelectorAll("#logContainer > div"),
      )
        .slice(-8)
        .map(element => element.textContent),
    }));
    if (pageErrors.length > 0) {
      throw new Error(`Page errors: ${pageErrors.join(" | ")}`);
    }

    console.log(JSON.stringify({
      result: "PASS",
      serverBaseUrl,
      deviceId,
      ...result,
      pageErrors,
    }, null, 2));
  } finally {
    clearInterval(heartbeatTimer);
    await browser.close();
    await stopStaticServer(server);
  }
}

main().catch(error => {
  console.error("FAIL:", error.message);
  process.exitCode = 1;
});
