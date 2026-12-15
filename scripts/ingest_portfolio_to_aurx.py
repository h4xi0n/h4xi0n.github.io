#!/usr/bin/env python3
"""Ingest public-only portfolio documents from aurx-kb.json into @aurx/server
(default: https://15.135.216.71.sslip.io/api/v1/documents).

Zero external dependencies (Python 3 stdlib only).
Requires AURX_STAFF_TOKEN (or AURX_INGEST_TOKEN) environment variable unless
--dry-run is passed.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_KB_PATH = REPO_ROOT / "aurx-kb.json"
DEFAULT_ENDPOINT = "https://15.135.216.71.sslip.io/api/v1"
DEFAULT_PROJECT_ID = "arun-portfolio"
DEFAULT_ROUTE = "/documents"


def build_public_payloads(
    kb_data: dict[str, Any],
    project_id: str,
) -> list[dict[str, Any]]:
    """Group public chunks by public document into @aurx/server upload payloads."""
    documents = kb_data.get("documents", [])
    chunks = kb_data.get("chunks", [])

    chunks_by_doc: dict[str, list[dict[str, Any]]] = {}
    for chunk in chunks:
        if chunk.get("visibility") != "public":
            continue
        allowed = chunk.get("allowedRoles")
        if allowed is not None and "public" not in allowed:
            continue
        doc_id = chunk.get("documentId")
        if doc_id:
            chunks_by_doc.setdefault(doc_id, []).append(chunk)

    payloads: list[dict[str, Any]] = []
    for doc in documents:
        if doc.get("visibility") != "public":
            continue
        doc_id = doc.get("id", "")
        doc_chunks = sorted(
            chunks_by_doc.get(doc_id, []),
            key=lambda c: c.get("chunkIndex", 0),
        )
        if not doc_chunks:
            continue

        sections = []
        for chunk in doc_chunks:
            chunk_title = (chunk.get("title") or "").strip()
            chunk_content = (chunk.get("content") or "").strip()
            if chunk_title and chunk_content:
                sections.append(f"{chunk_title}\n{chunk_content}")
            elif chunk_content:
                sections.append(chunk_content)

        combined_content = "\n\n".join(sections).strip()
        if not combined_content:
            continue

        payload: dict[str, Any] = {
            "title": doc.get("title") or doc_id,
            "content": combined_content,
            "visibility": "public",
            "allowedRoles": ["public"],
            "projectId": project_id,
            "sourceId": doc_id,
        }
        source_ref = doc.get("source")
        if source_ref:
            payload["externalPath"] = source_ref
        payloads.append(payload)

    return payloads


def post_document(
    url: str,
    token: str,
    payload: dict[str, Any],
    timeout_seconds: int = 30,
) -> dict[str, Any]:
    """POST a single document payload to @aurx/server and return parsed JSON."""
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Authorization": f"Bearer {token}",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw else {}


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Ingest public portfolio KB documents into @aurx/server."
    )
    parser.add_argument(
        "--endpoint",
        default=DEFAULT_ENDPOINT,
        help=f"Base @aurx/server API URL (default: {DEFAULT_ENDPOINT})",
    )
    parser.add_argument(
        "--route",
        default=DEFAULT_ROUTE,
        choices=["/documents", "/ingest"],
        help=f"Ingestion route path relative to endpoint (default: {DEFAULT_ROUTE})",
    )
    parser.add_argument(
        "--project-id",
        default=DEFAULT_PROJECT_ID,
        help=f"Target projectId for corpus isolation (default: {DEFAULT_PROJECT_ID})",
    )
    parser.add_argument(
        "--kb-path",
        type=Path,
        default=DEFAULT_KB_PATH,
        help=f"Path to aurx-kb.json (default: {DEFAULT_KB_PATH})",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate and print payloads without making network requests.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)

    if not args.kb_path.is_file():
        print(f"ERROR: KB file not found: {args.kb_path}", file=sys.stderr)
        return 1

    with args.kb_path.open("r", encoding="utf-8") as fh:
        kb_data = json.load(fh)

    payloads = build_public_payloads(kb_data, project_id=args.project_id)
    if not payloads:
        print("ERROR: No public documents found to ingest.", file=sys.stderr)
        return 1

    target_url = args.endpoint.rstrip("/") + args.route
    print(
        f"Prepared {len(payloads)} public documents for projectId='{args.project_id}' -> {target_url}"
    )

    if args.dry_run:
        for idx, item in enumerate(payloads, start=1):
            print(
                f"  [{idx}/{len(payloads)}] sourceId={item['sourceId']} "
                f"visibility={item['visibility']} chars={len(item['content'])}"
            )
        print("Dry-run complete (no network requests sent).")
        return 0

    token = (
        os.environ.get("AURX_STAFF_TOKEN", "").strip()
        or os.environ.get("AURX_INGEST_TOKEN", "").strip()
    )
    if not token:
        print(
            "ERROR: AURX_STAFF_TOKEN (or AURX_INGEST_TOKEN) environment variable is required for live ingestion.",
            file=sys.stderr,
        )
        return 1

    failures = 0
    for idx, item in enumerate(payloads, start=1):
        source_id = item["sourceId"]
        try:
            res = post_document(target_url, token, item)
            doc_info = res.get("document", res)
            chunk_count = doc_info.get("chunkCount", "?")
            print(
                f"  [OK {idx}/{len(payloads)}] {source_id} -> chunks={chunk_count}"
            )
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="replace")
            print(
                f"  [FAIL {idx}/{len(payloads)}] {source_id}: HTTP {exc.code} {err_body}",
                file=sys.stderr,
            )
            failures += 1
        except urllib.error.URLError as exc:
            print(
                f"  [FAIL {idx}/{len(payloads)}] {source_id}: {exc.reason}",
                file=sys.stderr,
            )
            failures += 1

    if failures:
        print(f"Ingestion finished with {failures} failure(s).", file=sys.stderr)
        return 1

    print(f"Successfully ingested all {len(payloads)} public portfolio documents.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
