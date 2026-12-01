"""FastAPI CORS middleware required by the Android and web clients.

The mobile client is served from a local WebView origin such as
``https://localhost``. It therefore makes cross-origin POST requests to the
remote API and must receive CORS response headers from the API itself.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware


def install_client_cors(application: FastAPI) -> None:
    """Allow the mobile client to call HTTP and SSE endpoints.

    Args:
        application: FastAPI application created by the server.
    """

    application.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
        allow_headers=["*"],
        expose_headers=["*"],
        max_age=86400,
    )
