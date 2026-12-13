const serverBaseUrl = "https://gray.net.cn:7860";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  const healthResponse = await fetch(`${serverBaseUrl}/openapi.json`);
  assert(healthResponse.ok, `OpenAPI 请求失败：HTTP ${healthResponse.status}`);
  const openapi = await healthResponse.json();
  const requiredPaths = [
    "/api/v1/books/cover-matches",
    "/api/v1/books/{book_id}/page-matches",
    "/api/v1/pages/{page_id}",
    "/api/v1/scenes/{scene_id}",
    "/api/v1/audios/{audio_id}",
  ];
  for (const requiredPath of requiredPaths) {
    assert(openapi.paths[requiredPath], `服务端缺少接口：${requiredPath}`);
  }

  const corsResponse = await fetch(
    `${serverBaseUrl}/api/v1/books/cover-matches`,
    {
      method: "OPTIONS",
      headers: {
        Origin: "https://localhost",
        "Access-Control-Request-Method": "POST",
      },
    },
  );
  assert(corsResponse.ok, `CORS 预检失败：HTTP ${corsResponse.status}`);
  assert(
    corsResponse.headers.get("access-control-allow-origin"),
    "CORS 预检缺少 Access-Control-Allow-Origin",
  );

  console.log(
    JSON.stringify(
      {
        result: "PASS",
        serverBaseUrl,
        requiredPaths,
        corsOrigin: corsResponse.headers.get("access-control-allow-origin"),
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error("FAIL:", error.message);
  process.exitCode = 1;
});
