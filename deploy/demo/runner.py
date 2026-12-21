"""Run the API for the local demo. Text messages and e-mails land in a private folder.

Used only by deploy/demo/overlay.yaml. The real service has no message
provider yet, so the demo keeps each code or link in a file that
`demo.sh code` reads. Nothing here is imported by the application.
"""

import hashlib
import sys
from pathlib import Path

import uvicorn
from rescuevision_api.core.email import EmailMessage
from rescuevision_api.core.logging import configure_logging
from rescuevision_api.core.settings import load_settings
from rescuevision_api.main import Replacements, create_app

INBOX = Path("/inbox")


def _file(address: str) -> Path:
    return INBOX / hashlib.sha256(address.encode()).hexdigest()


class Inbox:
    async def send(self, message: EmailMessage) -> None:
        _file(message.to).write_text(message.params["link"])

    async def send_code(self, phone: str, code: str, language: str) -> None:
        _file(phone).write_text(code)


settings = load_settings()
if settings.environment != "development":
    sys.exit("The demo runner needs RV_ENVIRONMENT=development")
configure_logging(settings.log_level)
uvicorn.run(
    create_app(settings, replacements=Replacements(email=Inbox(), sms=Inbox())),
    host=settings.bind_host,
    port=settings.bind_port,
    log_config=None,
    access_log=False,
    proxy_headers=False,
    server_header=False,
    timeout_graceful_shutdown=int(settings.shutdown_grace_s),
)
