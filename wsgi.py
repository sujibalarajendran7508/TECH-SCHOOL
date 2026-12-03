"""WSGI / CLI entry point for QR Smart Student."""

import os

from dotenv import load_dotenv

load_dotenv()

from backend.app import create_app  # noqa: E402

app = create_app()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    debug = os.environ.get("FLASK_DEBUG", "false").lower() == "true"
    app.run(host="127.0.0.1", port=port, debug=debug)
