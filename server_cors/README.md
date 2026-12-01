# Required server-side CORS configuration

The new client loads its HTML, CSS, and ES Modules from the Android WebView
origin. Requests to `http://47.102.199.230:7860` are therefore cross-origin.

The current server returns no `Access-Control-Allow-Origin` header and its
OPTIONS request returns HTTP 405. Browsers and Android WebView block the SSE
response before JavaScript can read it, which appears in the client as
“重连中……”.

## FastAPI patch

In the server's application factory:

```python
from fastapi import FastAPI

from cors_patch import install_client_cors


application = FastAPI()
install_client_cors(application)
```

The middleware must be installed before the application starts serving
requests.

## nginx / reverse proxy

If HTTPS or nginx is placed in front of FastAPI, preserve these headers:

```text
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: GET, POST, PATCH, OPTIONS
Access-Control-Allow-Headers: *
```

For SSE specifically:

```nginx
proxy_buffering off;
proxy_cache off;
proxy_read_timeout 3600s;
add_header X-Accel-Buffering no;
```

## Expected verification

```text
OPTIONS /api/v1/devices/example/subscription
HTTP/1.1 200 OK
access-control-allow-origin: http://localhost
access-control-allow-methods: GET, POST, PATCH, OPTIONS
```

```text
POST /api/v1/devices/example/subscription
HTTP/1.1 200 OK
content-type: text/event-stream
access-control-allow-origin: http://localhost
```

The client also accepts the Capacitor origin `https://localhost`.
