#!/usr/bin/env python3
"""Interactive Termux uploader for the Royal Void two-version payload manager."""

import getpass
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

DEFAULT_WORKER_URL = "https://dg.dynamongamer30.workers.dev"
VERSION_RE = re.compile(r"^(0|[1-9][0-9]*)[.](0|[1-9][0-9]*)[.](0|[1-9][0-9]*)$")
MAX_FILE_BYTES = 24 * 1024 * 1024


def request_json(url, admin_key, payload=None):
    data = None if payload is None else json.dumps(payload, separators=(",", ":")).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={"Content-Type": "application/json", "X-Admin": admin_key},
    )
    try:
        with urllib.request.urlopen(request, timeout=180) as response:
            raw = response.read()
            result = json.loads(raw.decode("utf-8"))
            if response.status < 200 or response.status >= 300:
                raise RuntimeError(result.get("error", "Request failed"))
            return result
    except urllib.error.HTTPError as error:
        try:
            result = json.loads(error.read().decode("utf-8"))
            message = result.get("message") or result.get("error") or str(error)
        except Exception:
            message = str(error)
        raise RuntimeError(f"HTTP {error.code}: {message}") from error
    except urllib.error.URLError as error:
        raise RuntimeError(f"Network error: {error.reason}") from error


def main():
    print()
    print("Royal Void — Two-Version Payload Uploader")
    print("-----------------------------------------")

    version = input("Game version (X.Y.Z): ").strip()
    if not VERSION_RE.fullmatch(version):
        raise RuntimeError("Invalid version. Use strict X.Y.Z format, for example 1.13.67.")

    file_name = input("Unified payload JSON file path: ").strip()
    payload_path = Path(file_name).expanduser()
    if not payload_path.is_file():
        raise RuntimeError(f"Payload file not found: {payload_path}")
    if payload_path.stat().st_size > MAX_FILE_BYTES:
        raise RuntimeError("Payload file is larger than the uploader limit (24 MiB).")

    try:
        payload = json.loads(payload_path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise RuntimeError(f"Could not read payload JSON: {error}") from error

    if not isinstance(payload, dict) or payload.get("format") != "DG-ACTIVE-PAYLOAD-1":
        raise RuntimeError("Expected unified format DG-ACTIVE-PAYLOAD-1.")
    if not isinstance(payload.get("variants"), dict):
        raise RuntimeError("Payload is missing the variants object.")
    payload["game_version"] = version

    worker_url = os.environ.get("DG_WORKER_URL", DEFAULT_WORKER_URL).rstrip("/")
    if not worker_url.startswith("https://"):
        raise RuntimeError("DG_WORKER_URL must use HTTPS.")
    admin_key = os.environ.get("DG_ADMIN_KEY") or getpass.getpass("Admin key (input hidden): ")
    if not admin_key:
        raise RuntimeError("Admin key is required.")

    print()
    print("Checking and recovering any interrupted prior upload...")
    recovery = request_json(worker_url + "/admin/recover-payload", admin_key)
    if recovery.get("recovery_required"):
        raise RuntimeError("An upload is still active. Wait and retry; no new upload was started.")

    print(f"Uploading version {version}...")
    result = request_json(worker_url + "/admin/upload-payload", admin_key, payload)
    if result.get("ok") is not True:
        raise RuntimeError(result.get("message") or result.get("error") or "Upload was not accepted.")

    print()
    print("Upload verified.")
    print(f"LATEST   : {result.get('latest') or 'None'}")
    print(f"PREVIOUS : {result.get('previous') or 'None'}")
    print(f"Removed  : {result.get('removed_version') or 'None'}")
    print(f"R2 count : {result.get('payload_object_count', 'not reported')}")
    if result.get("coordinator_cleanup_pending"):
        print("Notice: upload is committed; coordinator cleanup will be completed on the next recovery check.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print()
        print("Cancelled by user.", file=sys.stderr)
        sys.exit(130)
    except Exception as error:
        print(f"ERROR: {error}", file=sys.stderr)
        sys.exit(1)
