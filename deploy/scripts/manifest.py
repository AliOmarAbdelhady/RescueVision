"""Read each private object through S3 without logging keys or signed URLs."""

import hashlib
import json

from rescuevision_api.core.settings import load_settings
from rescuevision_api.core.storage import create_s3_client

settings = load_settings()
client = create_s3_client(settings)
bucket = settings.s3_bucket
for page in client.get_paginator("list_objects_v2").paginate(Bucket=bucket):
    for item in page.get("Contents", []):
        key = item["Key"]
        response = client.get_object(Bucket=bucket, Key=key)
        digest = hashlib.sha256()
        with response["Body"] as stream:
            while chunk := stream.read(1024 * 1024):
                digest.update(chunk)
        print(json.dumps([key, item["Size"], digest.hexdigest()]))
