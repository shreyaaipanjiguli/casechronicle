"""Private evidence storage for local development and Cloudflare R2."""

from functools import lru_cache
from pathlib import Path

from app.core.config import Settings


R2_PREFIX = "r2://"


@lru_cache(maxsize=8)
def _r2_client(endpoint_url: str, access_key: str, secret_key: str):
    import boto3
    from botocore.config import Config

    return boto3.client(
        "s3",
        endpoint_url=endpoint_url,
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        region_name="auto",
        config=Config(signature_version="s3v4"),
    )


def _client(settings: Settings):
    required = (
        settings.r2_endpoint_url,
        settings.r2_bucket_name,
        settings.r2_access_key_id,
        settings.r2_secret_access_key,
    )
    if not all(required):
        raise RuntimeError("R2 storage is selected but one or more R2 settings are missing.")
    return _r2_client(
        settings.r2_endpoint_url,
        settings.r2_access_key_id,
        settings.r2_secret_access_key,
    )


def make_r2_location(key: str) -> str:
    return f"{R2_PREFIX}{key.lstrip('/')}"


def write_evidence_bytes(location: str, data: bytes, settings: Settings) -> None:
    if location.startswith(R2_PREFIX):
        _client(settings).put_object(
            Bucket=settings.r2_bucket_name,
            Key=location[len(R2_PREFIX):],
            Body=data,
        )
        return

    path = Path(location)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def read_evidence_bytes(location: str, settings: Settings) -> bytes:
    if location.startswith(R2_PREFIX):
        from botocore.exceptions import ClientError

        key = location[len(R2_PREFIX):]
        try:
            response = _client(settings).get_object(
                Bucket=settings.r2_bucket_name,
                Key=key,
            )
            return response["Body"].read()
        except ClientError as exc:
            code = str(exc.response.get("Error", {}).get("Code", ""))
            if code in {"NoSuchKey", "404", "NotFound"}:
                raise FileNotFoundError(key) from exc
            raise

    path = Path(location)
    if not path.is_file():
        raise FileNotFoundError(str(path))
    return path.read_bytes()


def delete_evidence_object(location: str, settings: Settings) -> None:
    if location.startswith(R2_PREFIX):
        _client(settings).delete_object(
            Bucket=settings.r2_bucket_name,
            Key=location[len(R2_PREFIX):],
        )
        return

    Path(location).unlink(missing_ok=True)
