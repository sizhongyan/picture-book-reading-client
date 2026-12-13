# 拍照识别客户端 3.0 实现文档

## 1. 目标

客户端不再依赖开发板通过 BLE 告诉手机何时翻页，而是直接使用手机后置摄像头观察书页。客户端在本地完成 OCR、分词、图片压缩和稳定判断，再把匹配所需数据发送到 `https://gray.net.cn:7860`。

## 2. 启动过程

页面加载后并行执行两条链路：

1. 请求后置摄像头并开始显示实时画面。
2. 下载 PP-OCRv6-Tiny 检测模型和识别模型，初始化 Jieba WASM 和 OCR Worker。

模型第一次下载完成后写入 IndexedDB。以后打开应用会直接读取本地缓存，不重复下载外部模型。

## 3. OCR 输入

摄像头原始画面可能达到 1280×720 或更高。`camera-controller.js` 将最长边限制为 960 px，再复制到 Canvas。限制尺寸可以减少 OCR 计算量，同时保留足够文字清晰度。

OCR Worker 接收 `ImageData`，执行以下步骤：

1. 将图片缩放到检测模型输入。
2. 检测文本框。
3. 将文本框批量送入识别模型。
4. 返回每个文本的坐标、文字和置信度。

主页面会把文字框叠加到摄像头画面上，便于检查对准情况。

## 4. 分词和词频

`word-frequency.js` 使用 `@isdk/nlp-jieba` 的浏览器 WASM 版本。流程是：

1. 合并所有 OCR 文本。
2. 去除 Markdown 图片、HTML 标签等无关内容。
3. 对中文连续文本调用 Jieba。
4. 单独提取英文字母单词并转为小写。
5. 只保留包含文字或数字的 token，从而过滤标点。
6. 统计每个 token 的出现次数。

得到的对象就是请求中的 `wordFrequency`，例如：

```json
{
  "小猫": 2,
  "跑": 1,
  "hello": 2
}
```

## 5. 匹配图片

OCR 使用的整页画面还会压缩成 224×224 JPEG。代码使用 `canvas.toBlob()`，质量设为 0.9。发送字段为 `imageBytes`。

匹配请求同时包含：

- `imageBytes`
- `texts`，每个文本作为重复的 multipart 字段
- `wordFrequency`，JSON 字符串
- `flattened=false`

服务端 OpenAPI 已确认这两个接口使用 `multipart/form-data`。

## 6. 稳定匹配

一次误识别不能直接切换音频。`StableMatchTracker` 记录上一条候选 ID：

- 新 ID 第一次出现：计数为 1，不提交。
- 同一 ID 第二次连续出现：计数为 2，提交。
- 中间出现不同 ID：计数回到 1。
- 换书或完成提交：跟踪器清零。

封面匹配成功后进入页面匹配状态，并退出封面模式。页面匹配成功后只有 `pageId` 与当前页不同才视为翻页。

## 7. 服务端内容加载

识别封面后：

```text
GET /api/v1/books/{bookId}
GET /api/v1/pages/{coverPageId}
GET /api/v1/scenes/{sceneId}   （逐个顺序请求）
```

识别内页后：

```text
GET /api/v1/pages/{pageId}
GET /api/v1/scenes/{sceneId}   （按 page.scene_ids 顺序）
```

场景返回后按 `scene.index` 排序，再按照 `audio_ids` 数组顺序生成播放片段。这样不会因为响应到达顺序不同而打乱讲解。

## 8. 翻页和换书时的音频清理

页面或书籍发生变化时，音频播放器先执行 `stopAndClear()`：

1. 增加 session token，使所有旧异步任务失效。
2. 中止正在进行的音频请求。
3. 调用 `audio.pause()`。
4. 移除 `<audio>` 的 `src` 并执行 `load()`。
5. 释放所有 Blob URL。
6. 清空待播队列和当前片段。

只有上述清理完成后，才开始加载新页面的场景和音频。换书按钮还会清空 `bookId`、`pageId`、稳定候选和画面指纹。

## 9. 顺序下载和播放

`audio-player.js` 使用普通 `for` 循环一次请求一个音频：

```text
下载片段 1 -> 加入播放队列 -> 尝试播放
下载片段 2 -> 加入播放队列
...
```

任意时刻最多只有一个音频下载请求。播放使用一个 `<audio>` 元素，当前片段触发 `ended` 后释放 Blob URL，再播放下一段。

如果浏览器阻止自动播放，界面显示“继续播放”按钮，用户点击后再调用 `audio.play()`。

## 10. TLS 连接复用

JavaScript 没有直接创建或持有 TLS socket 的 API。实际连接复用由 Chromium/WebView 管理。本项目从代码层保证以下条件：

- 所有 API 请求都经过一个 `ApiClient`。
- `baseUrl` 统一为 `https://gray.net.cn:7860`。
- 不混用 HTTP、HTTPS、不同域名或不同端口。
- 页面匹配、内容读取、音频下载串行执行。
- 启动时发送一次轻量 warm-up 请求。
- 不添加 `Connection: close` 或每次变化的强制连接头。

因此后续请求可以使用同一条 HTTP keep-alive 或 HTTP/2 连接，避免每次重新进行 DNS、TCP 和 TLS 握手。

## 11. Android 摄像头权限

原基础 APK 只有蓝牙和网络权限，没有 `android.permission.CAMERA`。`tools/patch_apk_camera_permission.py` 在二进制 Manifest 字符串表中将一个不再使用的蓝牙权限原位替换为：

```text
android.permission.CAMERA
```

同时更新 `versionCode=3`、`versionName=3.0`，并把可选硬件声明改为摄像头。这样不需要重编译整个资源表，也不会破坏原 APK 的其他资源。

Capacitor 本地页面 origin 使用 HTTPS，服务端 API 也使用 HTTPS，因此不会触发 mixed content。

## 12. 缓存清理策略

模型缓存键包含模型 URL。若服务端更换模型地址，旧缓存不会被错误使用。当前模型缓存数据库为：

```text
picture-book-client-models
```

可以在 Android 应用信息中清除存储来重新下载模型，正常使用不需要手动清理。

## 13. 常见问题

### 摄像头黑屏

- 确认系统已授予相机权限。
- 模拟器虚拟摄像头可能显示黑灰画面，但 WebView 仍可能拿到虚拟图像。
- 真机应优先使用后置摄像头。

### 一直等待模型

- 检查是否能访问 ModelScope。
- 首次下载通常需要数秒，模型识别约 6.2 MB。
- 第二次启动应显示“已从本地缓存读取”。

### 一直无法匹配

- 保证书页平整、文字清晰、画面不过暗。
- 让同一页在取景框中保持至少两个 OCR 周期，默认约 2.8 秒。
- API 地址必须保持 `https://gray.net.cn:7860`。

### 换书后马上又识别回旧书

如果旧书仍放在镜头前，客户端清空状态后会在下一次稳定匹配时重新识别它。这是预期行为；换书时应先把新封面放入画面。

## 14. 测试命令

```powershell
npm test
npm run test:ocr
npm run test:live-api
```

最终模拟器联调结果见 `docs/final-test-2026-12-13/FINAL_TEST_REPORT.md`。
