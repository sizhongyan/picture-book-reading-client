# Picture Book Reading Client

绘本智能伴读 Android / WebView 客户端。3.0 版本按“摄像头实时 OCR、连续两帧稳定匹配、页面内容顺序加载、音频顺序下载播放”的工作流程重写。

## 3.0 功能

- 启动后请求后置摄像头并显示实时画面
- 首次下载 PP-OCRv6-Tiny 检测/识别模型，之后从 IndexedDB 缓存加载
- 使用 Jieba WASM 分词、过滤标点并统计词频
- 封面和书页候选 ID 必须连续两次相同才提交
- 识别新书后读取封面页、场景和音频
- 翻页稳定后先停止当前音频、取消旧下载并清空队列，再加载新页内容
- 场景按 `index` 排序，音频按场景顺序和 `audio_ids` 顺序下载
- 所有服务端请求固定使用 `https://gray.net.cn:7860`
- 同一 origin 串行复用 HTTP/TLS 连接，降低二次请求延迟
- Android 原生壳包含 `CAMERA` 权限，并允许 WebView 使用后置摄像头

## 工作流程

```text
摄像头画面
  -> 最大边压缩至 960 px
  -> PP-OCRv6-Tiny 识别文字
  -> Jieba 分词并统计 wordFrequency
  -> 画面压缩为 224x224 JPEG
  -> cover-matches 或 page-matches
  -> 连续两次相同 ID
  -> GET book / page / scenes
  -> 顺序下载音频
  -> 顺序播放
```

匹配图片、文字数组和词频通过 `multipart/form-data` 同时提交。服务端在 `wordFrequency` 存在时优先使用词频。

## 目录

```text
web/
  index.html                  页面结构
  css/app.css                 手机与横屏布局
  assets/ocr-worker.js        离线 OCR Worker
  ort-wasm-simd-threaded.*    ONNX Runtime Web 运行文件
  vendor/jieba/               Jieba WASM 分词器
  js/
    app.js                    应用装配与启动
    api-client.js             单一 HTTPS API 客户端
    camera-controller.js      摄像头、捕获、OCR 框叠加
    ocr-engine.js             OCR Worker 调度
    model-cache.js            IndexedDB 模型缓存
    word-frequency.js         Jieba 分词与词频
    match-stability.js        连续两次稳定匹配
    content-loader.js         书籍/页面/场景/音频顺序加载
    audio-player.js           可取消的顺序下载与播放
    workflow-controller.js    完整业务流程
    workflow-ui.js            页面状态渲染
    image-utils.js            224x224 压缩与画面指纹
    config.js                 固定配置
native/                       Capacitor 配置
tests/                        单元、OCR、实时 API 测试
docs/                         架构说明和最终联调证据
```

## 本地运行

模型和 API 需要真实网络。ES Modules 不能通过 `file://` 运行：

```powershell
cd web
python -m http.server 8080
```

打开 `http://127.0.0.1:8080/`。浏览器首次使用摄像头时会请求权限。

## 测试

```powershell
npm install
npm test
npm run test:ocr
npm run test:live-api
```

测试覆盖稳定匹配、中文/英文分词、标点过滤、场景和音频顺序、224×224 压缩、HTTPS origin、真实 OCR 模型加载与 IndexedDB 缓存。

## 构建 APK

基础 APK 已通过二进制 Manifest 修补加入 `CAMERA` 权限。正式 Web 资源每次构建都会先清空旧资源再复制，避免旧 BLE 页面残留。

```powershell
python tools\patch_apk_camera_permission.py `
  build-input\picture-book-reading-client-v2.0.apk `
  build-input\picture-book-reading-client-v3-camera-base.apk

.\build_apk.ps1
```

默认输出：

```text
C:\Users\刘佳瑞\Desktop\绘本智能伴读-拍照识别版-v3.0.apk
```

需要 Android SDK Build-Tools 35.0.0 和 `%USERPROFILE%\.android\debug.keystore`。

## 实现说明

- 详细实现文档：[`docs/client-workflow-2026-12-13.md`](docs/client-workflow-2026-12-13.md)
- 最终联调报告：[`docs/final-test-2026-12-13/FINAL_TEST_REPORT.md`](docs/final-test-2026-12-13/FINAL_TEST_REPORT.md)
- 模拟器结果截图：[`docs/final-test-2026-12-13/emulator-camera-workflow-final.png`](docs/final-test-2026-12-13/emulator-camera-workflow-final.png)

当前构建：`3.0.0-20261213`
