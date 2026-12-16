"""The browser receives only same-origin paths, including every multipart URL."""

from datetime import UTC, datetime
from uuid import uuid4

import httpx
import pytest
from fastapi import FastAPI
from rescuevision_api.core.storage import Quarantine
from rescuevision_api.core.upload_models import PART_SIZE, CitizenIntent

from tests.fixtures.app import CONSOLE_ORIGIN


@pytest.mark.parametrize("multipart", [False, True])
async def test_signed_objects_use_console_origin(
    client: httpx.AsyncClient, app: FastAPI, multipart: bool
) -> None:
    store: Quarantine = app.state.quarantine
    key = f"quarantine/{uuid4()}"
    row = CitizenIntent(
        intent_id=uuid4(),
        status="PENDING",
        result_id=None,
        reject_code=None,
        expires_at=datetime.now(UTC),
        remaining=60,
        purpose="SOS_PHOTO",
        quarantine_key=key,
        declared_mime="image/png",
        declared_size=PART_SIZE + 1,
        s3_upload_id="parts" if multipart else None,
    )
    urls = store.sign(row).put_urls
    assert len(urls) == (2 if multipart else 1)
    for value in [*urls, store.download(key, 60)]:
        url = httpx.URL(value)
        assert str(url.copy_with(query=None)) == f"{CONSOLE_ORIGIN}/{store.bucket}/{key}"
        assert "X-Amz-Signature" in url.params
    assert store.client.meta.endpoint_url != CONSOLE_ORIGIN
