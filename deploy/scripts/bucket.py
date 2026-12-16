"""Initialize the private bucket using a separate provisioning identity."""

import os
from pathlib import Path

import boto3
from botocore import UNSIGNED
from botocore.config import Config
from botocore.exceptions import ClientError

endpoint = "http://seaweedfs:8333"
bucket = os.environ["RV_S3_BUCKET"]
client = boto3.client(
    "s3",
    endpoint_url=endpoint,
    region_name="us-east-1",
    aws_access_key_id=Path("/run/bucket/access").read_text().strip(),
    aws_secret_access_key=Path("/run/bucket/secret").read_text().strip(),
)
try:
    client.head_bucket(Bucket=bucket)
except ClientError as error:
    if error.response["ResponseMetadata"]["HTTPStatusCode"] != 404:
        raise
    client.create_bucket(Bucket=bucket)
client.head_bucket(Bucket=bucket)
anonymous = boto3.client("s3", endpoint_url=endpoint, config=Config(signature_version=UNSIGNED))
try:
    anonymous.list_objects_v2(Bucket=bucket, MaxKeys=1)
except ClientError as error:
    if error.response["ResponseMetadata"]["HTTPStatusCode"] != 403:
        raise
else:
    raise SystemExit("Anonymous bucket listing allowed")
