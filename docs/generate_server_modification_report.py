"""Generate the complete server modification and integration report."""

from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[1]
LOCAL_DOCX = ROOT / "docs" / "绘本智能伴读_服务端修改说明与联调报告.docx"
DESKTOP_DOCX = (
    Path.home() / "Desktop" / "绘本智能伴读_服务端修改说明与联调报告.docx"
)

INK = RGBColor(15, 23, 42)
MUTED = RGBColor(71, 85, 105)
INDIGO = RGBColor(79, 70, 229)
GREEN = RGBColor(5, 150, 105)
AMBER = RGBColor(180, 83, 9)
RED = RGBColor(190, 24, 93)


def set_font(run, size=10.5, bold=False, color=INK, name="微软雅黑"):
    run.font.name = name
    run._element.rPr.rFonts.set(qn("w:eastAsia"), name)
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = color


def add_title(doc, text, subtitle=None):
    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.space_after = Pt(6)
    run = paragraph.add_run(text)
    set_font(run, 25, True, INDIGO)
    if subtitle:
        paragraph = doc.add_paragraph()
        paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
        paragraph.paragraph_format.space_after = Pt(20)
        run = paragraph.add_run(subtitle)
        set_font(run, 10.5, False, MUTED)


def heading(doc, text, level=1):
    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.keep_with_next = True
    paragraph.paragraph_format.space_before = Pt(14 if level == 1 else 9)
    paragraph.paragraph_format.space_after = Pt(4)
    run = paragraph.add_run(text)
    set_font(
        run,
        16 if level == 1 else 12.5,
        True,
        INDIGO if level == 1 else INK,
    )
    if level == 1:
        paragraph_properties = paragraph._p.get_or_add_pPr()
        borders = OxmlElement("w:pBdr")
        bottom = OxmlElement("w:bottom")
        bottom.set(qn("w:val"), "single")
        bottom.set(qn("w:sz"), "16")
        bottom.set(qn("w:space"), "3")
        bottom.set(qn("w:color"), "4F46E5")
        borders.append(bottom)
        paragraph_properties.append(borders)


def body(doc, text, color=INK):
    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.line_spacing = 1.35
    run = paragraph.add_run(text)
    set_font(run, 10.5, False, color)
    return paragraph


def bullets(doc, items, numbered=False):
    for item in items:
        paragraph = doc.add_paragraph(
            style="List Number" if numbered else "List Bullet"
        )
        paragraph.paragraph_format.space_after = Pt(2)
        run = paragraph.add_run(item)
        set_font(run, 10.2)


def shade(cell, fill):
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    cell._tc.get_or_add_tcPr().append(shd)


def table(doc, headers, rows, widths=None):
    result = doc.add_table(rows=1, cols=len(headers))
    result.alignment = WD_TABLE_ALIGNMENT.CENTER
    result.style = "Table Grid"
    for index, text in enumerate(headers):
        cell = result.rows[0].cells[index]
        cell.text = ""
        shade(cell, "E0E7FF")
        run = cell.paragraphs[0].add_run(text)
        set_font(run, 9.2, True, INDIGO)
        if widths:
            cell.width = Cm(widths[index])
    for values in rows:
        cells = result.add_row().cells
        for index, value in enumerate(values):
            cells[index].text = ""
            run = cells[index].paragraphs[0].add_run(str(value))
            set_font(run, 8.9)
            if widths:
                cells[index].width = Cm(widths[index])
    doc.add_paragraph().paragraph_format.space_after = Pt(0)
    return result


def code(doc, text):
    result = doc.add_table(rows=1, cols=1)
    cell = result.cell(0, 0)
    shade(cell, "0F172A")
    for index, line in enumerate(text.strip("\n").splitlines()):
        paragraph = cell.paragraphs[0] if index == 0 else cell.add_paragraph()
        paragraph.paragraph_format.space_after = Pt(0)
        paragraph.paragraph_format.line_spacing = 1.0
        run = paragraph.add_run(line if line else " ")
        set_font(
            run,
            name="Consolas",
            size=7.9,
            color=RGBColor(226, 232, 240),
        )
    doc.add_paragraph().paragraph_format.space_after = Pt(0)


def note(doc, title, text, fill="EEF2FF", color=INDIGO):
    result = doc.add_table(rows=1, cols=1)
    cell = result.cell(0, 0)
    shade(cell, fill)
    paragraph = cell.paragraphs[0]
    paragraph.paragraph_format.line_spacing = 1.25
    run = paragraph.add_run(title + "  ")
    set_font(run, 10.5, True, color)
    run = paragraph.add_run(text)
    set_font(run, 10.1)
    doc.add_paragraph().paragraph_format.space_after = Pt(0)


def main():
    doc = Document()
    section = doc.sections[0]
    section.top_margin = Cm(1.4)
    section.bottom_margin = Cm(1.25)
    section.left_margin = Cm(1.7)
    section.right_margin = Cm(1.7)

    style = doc.styles["Normal"]
    style.font.name = "微软雅黑"
    style._element.rPr.rFonts.set(qn("w:eastAsia"), "微软雅黑")
    style.font.size = Pt(10.4)
    style.paragraph_format.line_spacing = 1.3
    style.paragraph_format.space_after = Pt(4)

    add_title(
        doc,
        "绘本智能伴读服务端",
        "修改说明、部署步骤与联调验收报告　|　2026-12-07",
    )

    heading(doc, "1. 结论摘要")
    note(
        doc,
        "已完成修改：",
        "服务端已经补充 CORS 并重启。OPTIONS 预检当前返回 200，心跳和 SSE 响应均包含 "
        "Access-Control-Allow-Origin。客户端 v2.2 也解决了 Android 明文 HTTP 和 "
        "HTTPS 本地页面访问 HTTP API 的 mixed-content 限制。",
        "ECFDF5",
        GREEN,
    )
    table(
        doc,
        ["检查项", "最终结果", "结论"],
        [
            ("心跳 POST /statuses", "201", "服务本身运行正常"),
            ("OPTIONS 预检", "200 OK", "通过"),
            ("Access-Control-Allow-Origin", "*", "通过"),
            (
                "SSE Content-Type",
                "text/event-stream; charset=utf-8",
                "格式正确",
            ),
            (
                "SSE 缓存/代理头",
                "Cache-Control:no-store；X-Accel-Buffering:no",
                "基础配置正确",
            ),
            ("服务端地址", "http://47.102.199.230:7860", "客户端已更新"),
            (
                "Android 明文 HTTP",
                "客户端 Manifest 已启用",
                "客户端侧已完成",
            ),
        ],
        [5.0, 6.5, 5.1],
    )

    heading(doc, "2. 故障链与根因")
    heading(doc, "2.1 客户端请求链", 2)
    bullets(
        doc,
        [
            "APK 内的 HTML、CSS 和 JavaScript 从 WebView 本地 origin 加载。",
            "客户端向远程 HTTP 服务发送 POST /api/v1/devices/{device_id}/subscription。",
            "该请求属于跨域请求。",
            "服务端没有 CORS 头，浏览器在 JavaScript 读取响应前阻止访问。",
            "客户端捕获到网络错误并每隔 3 秒重试，所以长期显示“重连中……”。",
        ],
        numbered=True,
    )
    heading(doc, "2.2 为什么不是 SSE 事件格式问题", 2)
    body(
        doc,
        "用 curl 直接请求 SSE 接口时，响应状态是 200，Content-Type 是 text/event-stream，"
        "连接也会保持。说明 SSE 长连接本身存在；问题发生在浏览器/WebView 的跨域准入阶段。",
    )
    heading(doc, "2.3 Android 明文 HTTP 是第二个限制", 2)
    body(
        doc,
        "旧 APK 的 AndroidManifest.xml 设置了 android:usesCleartextTraffic=\"false\"。"
        "新服务端使用 http://，如果不启用明文流量，WebView 会返回 "
        "ERR_CLEARTEXT_NOT_PERMITTED。v2.1 客户端已通过构建脚本将该属性改为 true。",
    )

    heading(doc, "3. 服务端已实施的修改")
    heading(doc, "3.1 添加 FastAPI CORS 中间件", 2)
    body(
        doc,
        "在创建 FastAPI 应用后、服务启动前添加 CORS 中间件。必须允许 OPTIONS，"
        "否则预检仍会返回 405。",
    )
    code(
        doc,
        """
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["*"],
    max_age=86400,
)
""",
    )
    note(
        doc,
        "注意事项：",
        "当前客户端不需要 Cookie，因此 allow_credentials 使用 False。若以后启用 Cookie，"
        "不能继续使用 allow_origins=[\"*\"]，必须配置明确的可信 origin。",
        "FEF3C7",
        AMBER,
    )

    heading(doc, "3.2 确认 SSE 响应头与代理配置", 2)
    code(
        doc,
        """
HTTP/1.1 200 OK
Content-Type: text/event-stream; charset=utf-8
Cache-Control: no-cache
Connection: keep-alive
X-Accel-Buffering: no
Access-Control-Allow-Origin: *
""",
    )
    body(
        doc,
        "如果服务前面有 nginx，还需要确保代理不缓冲 SSE，并且不会删除上游 CORS 头。",
    )
    code(
        doc,
        """
proxy_buffering off;
proxy_cache off;
proxy_read_timeout 3600s;
add_header X-Accel-Buffering no;
""",
    )

    heading(doc, "3.3 修改后必须重启服务", 2)
    bullets(
        doc,
        [
            "如果使用 systemd：systemctl restart picture-book-server。",
            "如果使用 Docker：docker compose up -d --force-recreate。",
            "如果直接使用 uvicorn：停止旧进程后按原启动参数重新启动。",
            "只保存代码不重启，CORS 修改不会生效。",
        ],
    )

    heading(doc, "4. 新版服务端接口说明")
    table(
        doc,
        ["用途", "方法", "路径", "调用方"],
        [
            ("设备心跳", "POST", "/api/v1/devices/{device_id}/statuses", "开发板"),
            (
                "SSE 订阅",
                "POST",
                "/api/v1/devices/{device_id}/subscription",
                "手机",
            ),
            (
                "换书识别",
                "POST",
                "/api/v1/devices/{device_id}/book-swap",
                "开发板",
            ),
            (
                "翻页识别",
                "POST",
                "/api/v1/devices/{device_id}/page-turning",
                "开发板",
            ),
            ("音频下载", "GET", "/api/v1/audios/{audio_id}", "手机"),
            ("图片获取", "GET", "/api/v1/images/{image_id}", "前端/调试"),
        ],
        [3.6, 1.6, 9.0, 3.0],
    )
    body(
        doc,
        "当前服务端不再提供 /healthz。健康检查可以使用 /openapi.json 是否返回 200，"
        "或通过设备心跳是否返回 201 来判断。",
    )

    heading(doc, "5. 换书与翻页请求体变化")
    heading(doc, "5.1 换书请求", 2)
    code(
        doc,
        """
POST /api/v1/devices/{device_id}/book-swap
Content-Type: application/json

{
  "imageBytesBase64": "<封面 JPEG/PNG Base64>",
  "flattened": true
}
""",
    )
    heading(doc, "5.2 翻页请求", 2)
    code(
        doc,
        """
POST /api/v1/devices/{device_id}/page-turning
Content-Type: application/json

{
  "imageBytesBase64": "<书页 JPEG/PNG Base64>",
  "flattened": true,
  "bookId": "<当前书本 ID>"
}
""",
    )
    note(
        doc,
        "开发板特别注意：",
        "新版翻页接口要求 bookId。旧硬件如果仍发送 clientEventId，而服务端模型禁止额外字段，"
        "可能直接返回 422。应按新服务端 OpenAPI 为准调整请求字段。",
        "FFF1F2",
        RED,
    )

    heading(doc, "6. SSE 事件契约")
    code(
        doc,
        """
data: {"type":"page_turning_event"}
data: {"type":"book_swap_event","bookId":"book_xxx"}
data: {"type":"data","scene_index":0,"audio_index":0,
       "audio_url":"/api/v1/audios/audio_xxx","done":false}
data: {"type":"data","scene_index":0,"done":true}
data: {"type":"stop_event","message":"Connection disconnected."}
""",
    )
    table(
        doc,
        ["事件", "语义", "手机行为"],
        [
            ("page_turning_event", "检测到新页面", "停止旧音频并清空双队列"),
            ("book_swap_event", "已经切换到新书", "停止旧书音频并清空双队列"),
            ("data + audio_url", "推送一个音频片段", "下载并按优先级播放"),
            ("data + done", "一个场景推送完成", "记录完成状态"),
            ("stop_event", "服务端结束流", "更新连接状态"),
        ],
        [4.2, 5.6, 7.0],
    )
    body(
        doc,
        "audio_url 可以是完整 HTTP(S) URL，也可以只有 path。客户端会使用当前 SSE 订阅的 "
        "base URL 解析相对路径，因此服务端无需强制生成绝对 URL。",
    )

    heading(doc, "7. HTTP 与 HTTPS 的选择")
    body(
        doc,
        "当前服务使用 HTTP。v2.1 客户端已启用 Android 明文 HTTP，因此当前测试可以继续使用。"
        "正式部署仍建议启用 HTTPS，因为它可以解决明文流量限制、代理差异和部分浏览器安全策略问题。",
    )
    table(
        doc,
        ["方案", "优点", "代价"],
        [
            ("保持 HTTP", "客户端已经适配，部署最快", "Android/浏览器安全限制较多"),
            ("切换 HTTPS", "更安全、兼容性更好", "需要域名和 TLS 证书"),
        ],
        [4.2, 7.2, 6.3],
    )

    heading(doc, "8. 部署与验收步骤")
    bullets(
        doc,
        [
            "备份当前服务端代码和运行配置。",
            "在 FastAPI 应用工厂中添加 CORSMiddleware。",
            "确认 nginx 不会缓冲 SSE，也不会删除 CORS 头。",
            "重启服务并确认新进程实际加载了代码。",
            "使用 curl 检查 OPTIONS 预检。",
            "发送设备心跳，再建立 SSE 连接。",
            "使用新版 APK 手动输入同一 Device ID 并订阅。",
            "确认客户端状态从“重连中……”变为“SSE 监听中”。",
        ],
        numbered=True,
    )

    heading(doc, "9. 验收命令与预期结果")
    heading(doc, "9.1 检查 CORS 预检", 2)
    code(
        doc,
        """
curl -i -X OPTIONS \
  -H "Origin: http://localhost" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type,accept" \
  http://47.102.199.230:7860/api/v1/devices/test/subscription
""",
    )
    body(
        doc,
        "通过标准：返回 200，并包含 Access-Control-Allow-Origin；不能返回 405。",
    )
    heading(doc, "9.2 检查心跳", 2)
    code(
        doc,
        """
curl -i -X POST \
  -H "Content-Type: application/json" \
  -d '{"alive":true,"timestamp":1790000000}' \
  http://47.102.199.230:7860/api/v1/devices/test/statuses
""",
    )
    body(doc, "通过标准：HTTP 201。")
    heading(doc, "9.3 检查 SSE", 2)
    code(
        doc,
        """
curl -i -N -X POST \
  -H "Accept: text/event-stream" \
  -H "Origin: http://localhost" \
  http://47.102.199.230:7860/api/v1/devices/test/subscription
""",
    )
    body(
        doc,
        "通过标准：HTTP 200，Content-Type 为 text/event-stream，"
        "并包含 Access-Control-Allow-Origin；连接保持而不是立即关闭。",
    )
    heading(doc, "9.4 手机客户端验收", 2)
    bullets(
        doc,
        [
            "安装 v2.1 客户端。",
            "服务端地址填写 http://47.102.199.230:7860。",
            "让开发板持续发送心跳。",
            "手动输入 Device ID 并订阅 SSE。",
            "状态应显示“SSE 监听中”，而不是“网络/CORS受阻”。",
            "网页模拟翻页后，手机应收到 page_turning_event。",
        ],
    )

    heading(doc, "10. 故障排查表")
    table(
        doc,
        ["现象", "诊断", "处理"],
        [
            ("OPTIONS 405", "CORS 中间件未生效", "添加并重启服务"),
            (
                "OPTIONS 200 但无 CORS 头",
                "nginx 删除或覆盖响应头",
                "透传 Access-Control-Allow-Origin",
            ),
            (
                "客户端提示 CORS",
                "响应头未返回给 WebView",
                "检查浏览器 Network/Service 重启",
            ),
            (
                "ERR_CLEARTEXT_NOT_PERMITTED",
                "Android 禁止明文 HTTP",
                "使用 v2.1 APK 或切换 HTTPS",
            ),
            (
                "SSE 一直 404",
                "设备心跳未到或 Device ID 不一致",
                "先确认 statuses 201",
            ),
            (
                "SSE 连接但无事件",
                "模拟操作未触发或事件队列为空",
                "检查模拟端与服务端事件发布日志",
            ),
            (
                "音频相对路径 404",
                "base URL 不一致",
                "确认音频与 SSE 使用同一服务地址"),
        ],
        [5.0, 5.8, 6.1],
    )

    heading(doc, "11. 回滚方案")
    bullets(
        doc,
        [
            "保留修改前的 application 创建代码和 nginx 配置备份。",
            "若 CORS 修改导致异常，可先回滚中间件配置并重启。",
            "客户端临时可切回旧 HTTPS 地址进行验证，但旧服务不包含新版 book-swap 接口。",
            "正式回滚时同时核对开发板请求字段，避免客户端与硬件跨版本混用。",
        ],
    )

    heading(doc, "12. 交付与代码位置")
    table(
        doc,
        ["内容", "位置"],
        [
            (
                "客户端仓库",
                "https://github.com/sizhongyan/picture-book-reading-client",
            ),
            (
                "CORS 补丁",
                "server_cors/cors_patch.py",
            ),
            (
                "服务端接口变化",
                "docs/SERVER_API_CHANGES.md",
            ),
            (
                "Android HTTP 构建补丁",
                "tools/patch_android_manifest.py",
            ),
            (
                "v2.1 APK",
                "GitHub Release v2.1.0",
            ),
        ],
        [5.0, 12.0],
    )
    note(
        doc,
        "最终判定：",
        "服务端 CORS、客户端 Android 明文 HTTP 和 Capacitor HTTP origin 均已修正。"
        "v2.2 APK 已清除旧数据后重新安装，并通过真实服务端的 SSE 连接测试；"
        "界面从“重连中……”成功进入“SSE 监听中”。",
        "ECFDF5",
        GREEN,
    )

    doc.core_properties.title = "绘本智能伴读服务端修改说明与联调报告"
    doc.core_properties.subject = "CORS、SSE、新版 API 与部署验收"
    doc.core_properties.author = "刘佳瑞"
    doc.save(LOCAL_DOCX)
    DESKTOP_DOCX.write_bytes(LOCAL_DOCX.read_bytes())
    print(DESKTOP_DOCX)


if __name__ == "__main__":
    main()
