const path = require("path");
const puppeteer = require("puppeteer-core");
const { startStaticServer, stopStaticServer } = require("./static_server");

const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const webDirectory = path.resolve(__dirname, "..", "web");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function runBrowserChecks(page) {
  return page.evaluate(async () => {
    const { StableMatchTracker } = await import("/js/match-stability.js");
    const { buildWordFrequency } = await import("/js/word-frequency.js");
    const { ContentRepository, createOrderedAudioSegments } = await import(
      "/js/content-loader.js"
    );
    const { ApiClient } = await import("/js/api-client.js");
    const { canvasToJpegBlob } = await import("/js/image-utils.js");

    const tracker = new StableMatchTracker();
    const stabilityResults = [
      tracker.observe("book-a"),
      tracker.observe("book-b"),
      tracker.observe("book-b"),
    ];

    const wordFrequency = await buildWordFrequency([
      "小猫，小猫！跑。",
      "Hello, HELLO!",
    ]);

    const callOrder = [];
    const fakeApi = {
      async getPage() {
        callOrder.push("page");
        return { id: "page-1", index: 0, image_id: null, scene_ids: ["s2", "s1"] };
      },
      async getScene(sceneId) {
        callOrder.push(sceneId);
        if (sceneId === "s2") {
          return {
            id: "s2",
            index: 1,
            detail: "",
            desc: "",
            bbox_2d: [0, 0, 1, 1],
            audio_ids: ["a3"],
          };
        }
        return {
          id: "s1",
          index: 0,
          detail: "",
          desc: "",
          bbox_2d: [0, 0, 1, 1],
          audio_ids: ["a1", "a2"],
        };
      },
    };
    const repository = new ContentRepository(fakeApi);
    const pageContent = await repository.loadPageContent("page-1");

    const firstSegments = createOrderedAudioSegments([
      { index: 1, audio_ids: ["b1"] },
      { index: 0, audio_ids: ["a1", "a2"] },
    ]);

    const apiClient = new ApiClient("https://gray.net.cn:7860");
    const urls = [
      apiClient.buildUrl("/books/cover-matches"),
      apiClient.buildUrl("/books/book-1/page-matches"),
      apiClient.buildUrl("/pages/page-1"),
      apiClient.audioUrl("audio-1"),
    ];

    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;
    const context = canvas.getContext("2d");
    context.fillStyle = "#ff0000";
    context.fillRect(0, 0, canvas.width, canvas.height);
    const imageBlob = await canvasToJpegBlob(canvas);
    const bitmap = await createImageBitmap(imageBlob);

    return {
      stabilityResults,
      wordFrequency,
      callOrder,
      pageSegments: pageContent.segments,
      firstSegments,
      urls,
      compressedSize: { width: bitmap.width, height: bitmap.height },
    };
  });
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
    await page.goto(`${baseUrl}/index.html`, {
      waitUntil: "domcontentloaded",
    });
    const result = await runBrowserChecks(page);

    assert(!result.stabilityResults[0].stable, "第一次匹配结果不应稳定");
    assert(!result.stabilityResults[1].stable, "不同候选应重置稳定计数");
    assert(result.stabilityResults[2].stable, "连续两次相同候选应稳定");
    assert(result.wordFrequency["小猫"] === 2, "中文词频统计错误");
    assert(result.wordFrequency.hello === 2, "英文词频应大小写归一");
    assert(!("，" in result.wordFrequency), "标点不应进入词频");
    assert(
      result.callOrder.join(",") === "page,s2,s1",
      "场景请求没有严格按页面顺序执行",
    );
    assert(
      result.pageSegments.map((segment) => segment.audioId).join(",") ===
        "a1,a2,a3",
      "音频片段没有按场景和片段顺序排列",
    );
    assert(
      result.firstSegments.map((segment) => segment.audioId).join(",") ===
        "a1,a2,b1",
      "音频片段排序错误",
    );
    assert(
      result.urls.every((url) => url.startsWith("https://gray.net.cn:7860/api/v1/")),
      "API 没有保持单一 HTTPS origin",
    );
    assert(
      result.compressedSize.width === 224 &&
        result.compressedSize.height === 224,
      "匹配图片没有压缩到 224x224",
    );
    assert(pageErrors.length === 0, `页面异常：${pageErrors.join(" | ")}`);

    console.log(
      JSON.stringify(
        {
          result: "PASS",
          cases: [
            "候选 ID 连续两次稳定",
            "不同候选重置稳定计数",
            "中文和英文词频统计",
            "标点过滤",
            "场景与音频严格顺序",
            "API 单一 HTTPS origin",
            "匹配图片 224x224",
          ],
          wordFrequency: result.wordFrequency,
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
