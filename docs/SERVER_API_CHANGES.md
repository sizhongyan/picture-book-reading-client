# New server API notes

Base URL:

```text
http://47.102.199.230:7860
```

The server no longer exposes `/healthz`; health must be checked through a
device heartbeat or `/openapi.json`.

## Interfaces used by the phone client

- `POST /api/v1/devices/{device_id}/statuses`
- `POST /api/v1/devices/{device_id}/subscription`
- `GET /api/v1/audios/{audio_id}`
- `GET /api/v1/images/{image_id}`

SSE event names and audio URL forms remain compatible with the client:

- `page_turning_event`
- `book_swap_event`
- `data`
- `stop_event`

## Device endpoints changed by the server

- Book swap is now `POST /api/v1/devices/{device_id}/book-swap`.
- Page turn is now `POST /api/v1/devices/{device_id}/page-turning` and requires
  `bookId`.

These two calls are made by the development board, not the phone client.

## Android HTTP policy

`build_apk.ps1` patches the compiled manifest so
`android:usesCleartextTraffic="true"`. Without this setting, Android WebView
rejects the new HTTP base URL with `ERR_CLEARTEXT_NOT_PERMITTED`.

The Capacitor web origin is also configured as `http://localhost`. Changing
only the manifest is insufficient because an HTTPS local WebView origin treats
the HTTP API as blocked mixed content.
