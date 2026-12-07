# Final APK Test Report

- Date: 2026-12-07
- Client: v2.2.0
- Build ID: 2.2.0-20261207
- Server: http://47.102.199.230:7860
- Test device: MuMu Android emulator
- Device ID: emulator_final_001

## Result

**PASS**

The final APK was installed after clearing application data. A heartbeat was
sent to the live server every three seconds. The Device ID was entered in the
client and SSE was subscribed successfully.

Observed UI state:

```text
SSE 监听中
```

Screenshot:

```text
apk-v2.2-sse-connected.png
```

## Root cause fixed

Two independent browser security conditions blocked the HTTP server:

1. AndroidManifest had `usesCleartextTraffic=false`.
2. Capacitor WebView loaded local assets from the default HTTPS localhost
   origin, so requests to the HTTP API were blocked as mixed content.

The final build enforces both:

```text
android:usesCleartextTraffic="true"
Capacitor server.androidScheme="http"
```

The server CORS configuration now returns:

```text
Access-Control-Allow-Origin: *
```

and responds to OPTIONS preflight with HTTP 200.

## Automated tests

- Page-turn cleanup: PASS
- Late download rejection: PASS
- Book-swap audio cleanup: PASS
- Relative audio URL resolution: PASS
- CORS error diagnostics: PASS
- BLE session reuse and book switch: PASS
- Real live browser SSE subscription: PASS

## APK integrity

- apksigner verify: PASS
- v2 signature: PASS
- v3 signature: PASS
- zipalign: PASS
- SHA-256:
  `93BE84EAB99A65FEC1663B2DC1688E109F258344DD388B0322D660B78BCCE767`
