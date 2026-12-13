const path = require("path");
const puppeteer = require("puppeteer-core");
const { startStaticServer, stopStaticServer } = require("./static_server");

const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const webDirectory = path.resolve(__dirname, "..", "web");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  const { server, baseUrl } = await startStaticServer(webDirectory);
  const browser = await puppeteer.launch({
    executablePath: edgePath,
    headless: true,
    args: ["--no-first-run", "--disable-gpu"],
  });

  try {
    const page = await browser.newPage();
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      if (request.url().endsWith("/js/app.js")) {
        request.abort();
        return;
      }
      request.continue();
    });
    await page.goto(`${baseUrl}/index.html`, {
      waitUntil: "domcontentloaded",
    });

    const result = await page.evaluate(async () => {
      const { OCR_MODEL_DEFINITIONS } = await import("/js/config.js");
      const { loadModel } = await import("/js/model-cache.js");
      const { OcrEngine } = await import("/js/ocr-engine.js");
      const buffers = [];
      const modelResults = [];
      for (const definition of OCR_MODEL_DEFINITIONS) {
        const result = await loadModel(definition, () => {});
        buffers.push(result.buffer);
        modelResults.push({
          key: definition.key,
          bytes: result.buffer.byteLength,
          cached: result.cached,
        });
      }

      const engine = new OcrEngine();
      await engine.initialize(buffers[0], buffers[1]);
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 180;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      const boxes = await engine.recognize(
        context.getImageData(0, 0, canvas.width, canvas.height),
      );
      engine.terminate();

      const cachedResults = [];
      for (const definition of OCR_MODEL_DEFINITIONS) {
        const cached = await loadModel(definition, () => {});
        cachedResults.push(cached.cached);
      }
      return { modelResults, boxCount: boxes.length, cachedResults };
    });

    assert(result.modelResults.every((model) => model.bytes > 1_000_000), "模型文件异常");
    assert(typeof result.boxCount === "number", "OCR 未返回有效盒子数量");
    assert(result.cachedResults.every(Boolean), "模型第二次加载没有命中本地缓存");
    assert(pageErrors.length === 0, `页面异常：${pageErrors.join(" | ")}`);

    console.log(
      JSON.stringify(
        {
          result: "PASS",
          modelResults: result.modelResults,
          blankPageBoxCount: result.boxCount,
          cachedResults: result.cachedResults,
          pageErrors,
        },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
    await stopStaticServer(server);
  }
}

main().catch((error) => {
  console.error("FAIL:", error.message);
  process.exitCode = 1;
});
