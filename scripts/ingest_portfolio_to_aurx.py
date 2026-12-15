#!/usr/bin/env python3
"""Ingest public-only portfolio documents from aurx-kb.json and public GitHub
repositories (metadata + README.md) for h4xi0n into @aurx/server
(default: https://15.135.216.71.sslip.io/api/v1/documents).

Zero external dependencies (Python 3 stdlib only).
Requires AURX_STAFF_TOKEN (or AURX_INGEST_TOKEN) environment variable unless
--dry-run is passed. Optional GITHUB_TOKEN avoids GitHub REST API rate limits.
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Callable

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_KB_PATH = REPO_ROOT / "aurx-kb.json"
DEFAULT_ENDPOINT = "https://15.135.216.71.sslip.io/api/v1"
DEFAULT_PROJECT_ID = "arun-portfolio"
DEFAULT_ROUTE = "/documents"
DEFAULT_GITHUB_USER = "h4xi0n"
DEFAULT_MAX_README_CHARS = 12000
DEFAULT_POST_TIMEOUT_SECONDS = 60
DEFAULT_POST_MAX_RETRIES = 3
DEFAULT_POST_BACKOFF_SECONDS = 1.0
RETRYABLE_HTTP_STATUS_CODES = frozenset({429, 500, 502, 503, 504})
FALLBACK_MAX_CONTENT_CHARS = 4000
FALLBACK_MIN_CONTENT_CHARS = 1500
TRUNCATED_INGEST_SUFFIX = "... [truncated for ingest]"
GITHUB_API_BASE = "https://api.github.com"
USER_AGENT = "arun-portfolio-aurx-ingest/1.0"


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
            "filename": f"{doc_id}.md",
            "content": combined_content,
            "visibility": "public",
            "allowedRoles": ["patient"],
            "projectId": project_id,
            "sourceId": doc_id,
        }
        source_ref = doc.get("source")
        if source_ref:
            payload["externalPath"] = source_ref
        payloads.append(payload)

    return payloads


def _github_headers(
    github_token: str | None,
    accept: str = "application/vnd.github+json",
) -> dict[str, str]:
    headers = {
        "Accept": accept,
        "User-Agent": USER_AGENT,
        "X-GitHub-Api-Version": "2022-11-28",
    }
    if github_token:
        headers["Authorization"] = f"Bearer {github_token}"
    return headers


def fetch_github_public_repos(
    username: str,
    github_token: str | None = None,
    include_forks: bool = False,
    timeout_seconds: int = 30,
) -> list[dict[str, Any]]:
    """Fetch all public repositories for a GitHub user via the REST API."""
    repos: list[dict[str, Any]] = []
    page = 1
    per_page = 100

    while True:
        query = urllib.parse.urlencode(
            {
                "type": "public",
                "sort": "updated",
                "per_page": per_page,
                "page": page,
            }
        )
        url = f"{GITHUB_API_BASE}/users/{urllib.parse.quote(username)}/repos?{query}"
        req = urllib.request.Request(
            url,
            method="GET",
            headers=_github_headers(github_token),
        )
        with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:
            raw = resp.read().decode("utf-8")
            batch = json.loads(raw) if raw else []

        if not isinstance(batch, list) or not batch:
            break

        for repo in batch:
            if repo.get("private", False):
                continue
            if not include_forks and repo.get("fork", False):
                continue
            repos.append(repo)

        if len(batch) < per_page:
            break
        page += 1

    return repos


def fetch_github_readme(
    owner: str,
    repo_name: str,
    github_token: str | None = None,
    max_chars: int = DEFAULT_MAX_README_CHARS,
    timeout_seconds: int = 30,
) -> str | None:
    """Fetch raw README.md content for a GitHub repository, bounded to max_chars."""
    url = (
        f"{GITHUB_API_BASE}/repos/"
        f"{urllib.parse.quote(owner)}/{urllib.parse.quote(repo_name)}/readme"
    )
    req = urllib.request.Request(
        url,
        method="GET",
        headers=_github_headers(
            github_token,
            accept="application/vnd.github.raw+json",
        ),
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:
            text = resp.read().decode("utf-8", errors="replace").strip()
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return None
        raise

    if not text:
        return None
    if max_chars > 0 and len(text) > max_chars:
        return text[:max_chars].rstrip() + "\n\n[... README truncated ...]"
    return text


def build_github_repo_payloads(
    username: str,
    project_id: str,
    github_token: str | None = None,
    include_forks: bool = False,
    max_readme_chars: int = DEFAULT_MAX_README_CHARS,
) -> list[dict[str, Any]]:
    """Build @aurx/server public document payloads from GitHub repos + READMEs."""
    repos = fetch_github_public_repos(
        username=username,
        github_token=github_token,
        include_forks=include_forks,
    )
    payloads: list[dict[str, Any]] = []

    for repo in repos:
        name = (repo.get("name") or "").strip()
        if not name:
            continue
        full_name = (repo.get("full_name") or f"{username}/{name}").strip()
        html_url = (repo.get("html_url") or f"https://github.com/{full_name}").strip()
        description = (repo.get("description") or "").strip()
        language = (repo.get("language") or "").strip()
        homepage = (repo.get("homepage") or "").strip()
        topics = repo.get("topics") or []
        stars = repo.get("stargazers_count", 0)
        forks = repo.get("forks_count", 0)
        license_info = repo.get("license") or {}
        license_name = (
            license_info.get("spdx_id") or license_info.get("name") or ""
        ).strip()
        updated_at = (repo.get("updated_at") or "").strip()

        meta_lines = [
            f"Repository: {full_name}",
            f"URL: {html_url}",
        ]
        if description:
            meta_lines.append(f"Description: {description}")
        if language:
            meta_lines.append(f"Primary Language: {language}")
        if topics:
            meta_lines.append(f"Topics: {', '.join(str(t) for t in topics)}")
        if homepage:
            meta_lines.append(f"Homepage: {homepage}")
        if license_name and license_name != "NOASSERTION":
            meta_lines.append(f"License: {license_name}")
        meta_lines.append(f"Stars: {stars} | Forks: {forks}")
        if updated_at:
            meta_lines.append(f"Last Updated: {updated_at}")

        readme = fetch_github_readme(
            owner=username,
            repo_name=name,
            github_token=github_token,
            max_chars=max_readme_chars,
        )
        sections = ["\n".join(meta_lines)]
        if readme:
            sections.append(f"README\n{readme}")

        payloads.append(
            {
                "title": f"GitHub Repository: {full_name}",
                "filename": f"github-repo-{name}.md",
                "content": "\n\n".join(sections).strip(),
                "visibility": "public",
                "allowedRoles": ["patient"],
                "projectId": project_id,
                "sourceId": f"github-repo-{name}",
                "externalPath": html_url,
            }
        )

    return payloads


def _send_post_request(
    url: str,
    token: str,
    payload: dict[str, Any],
    timeout_seconds: int,
) -> dict[str, Any]:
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


def _truncate_content_for_ingest(content: str, max_chars: int = FALLBACK_MAX_CONTENT_CHARS) -> str:
    if len(content) <= max_chars:
        return content
    keep_len = max(0, max_chars - len(TRUNCATED_INGEST_SUFFIX))
    return content[:keep_len].rstrip() + TRUNCATED_INGEST_SUFFIX


_UNICODE_REPLACEMENTS = str.maketrans(
    {
        "\u2013": "-",
        "\u2014": "-",
        "\u2022": "-",
        "\u00b7": "-",
        "\u2192": "->",
        "\u2248": "~",
        "\u2264": "<=",
        "\u2265": ">=",
        "\u00b1": "+/-",
    }
)


def sanitize_content_for_ingest(content: str) -> str:
    """Strip HTML, badges, LaTeX, control chars, and non-BMP chars for 500 fallback."""
    text = content.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", text)
    text = "".join(ch for ch in text if ord(ch) <= 0xFFFF)
    text = text.translate(_UNICODE_REPLACEMENTS)
    text = re.sub(r"<!--.*?-->", " ", text, flags=re.DOTALL)
    text = re.sub(r"\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)", "", text)
    text = re.sub(r"!\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text)
    text = re.sub(r"\$\$(.*?)\$\$", r"\1", text, flags=re.DOTALL)
    text = re.sub(r"\$([^$\n]+)\$", r"\1", text)
    text = re.sub(r"\\text\{([^}]*)\}", r"\1", text)
    for latex_cmd, repl in (
        (r"\\Delta", "Delta"),
        (r"\\approx", "~"),
        (r"\\le", "<="),
        (r"\\ge", ">="),
        (r"\\pm", "+/-"),
        (r"\\%", "%"),
    ):
        text = re.sub(latex_cmd, repl, text)
    text = re.sub(r"\\([a-zA-Z]+)", r"\1", text)
    lines = [re.sub(r"[ \t]{2,}", " ", line).rstrip() for line in text.splitlines()]
    text = "\n".join(lines)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _extract_metadata_fallback(content: str) -> str:
    """Return the clean repository metadata header when full README ingest fails."""
    marker = "\n\nREADME\n"
    if marker in content:
        meta_only = content.split(marker, 1)[0].strip()
        if meta_only:
            return _truncate_content_for_ingest(
                sanitize_content_for_ingest(meta_only),
                FALLBACK_MIN_CONTENT_CHARS,
            )
    return _truncate_content_for_ingest(
        sanitize_content_for_ingest(content),
        FALLBACK_MIN_CONTENT_CHARS,
    )


def post_document(
    url: str,
    token: str,
    payload: dict[str, Any],
    timeout_seconds: int = DEFAULT_POST_TIMEOUT_SECONDS,
    max_retries: int = DEFAULT_POST_MAX_RETRIES,
    backoff_seconds: float = DEFAULT_POST_BACKOFF_SECONDS,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> dict[str, Any]:
    """POST a single document payload to @aurx/server with retry and 500 fallback."""
    attempts = max(1, max_retries)
    last_http_exc: urllib.error.HTTPError | None = None
    last_url_exc: urllib.error.URLError | None = None

    for attempt in range(attempts):
        try:
            return _send_post_request(url, token, payload, timeout_seconds)
        except urllib.error.HTTPError as exc:
            last_http_exc = exc
            if exc.code not in RETRYABLE_HTTP_STATUS_CODES:
                raise
            if attempt >= attempts - 1:
                break
        except urllib.error.URLError as exc:
            last_url_exc = exc
            if attempt >= attempts - 1:
                raise

        delay = backoff_seconds * (2 ** attempt)
        if delay > 0:
            sleep_fn(delay)

    if last_http_exc is not None:
        source_id = str(payload.get("sourceId") or "")
        content = payload.get("content")
        if (
            last_http_exc.code == 500
            and source_id.startswith("github-repo-")
            and isinstance(content, str)
        ):
            sanitized = sanitize_content_for_ingest(content)
            truncated = _truncate_content_for_ingest(sanitized)
            if truncated != content:
                try:
                    return _send_post_request(
                        url,
                        token,
                        {**payload, "content": truncated},
                        timeout_seconds,
                    )
                except urllib.error.HTTPError as fallback_exc:
                    if fallback_exc.code != 500:
                        raise
                    last_http_exc = fallback_exc

            metadata_only = _extract_metadata_fallback(content)
            if metadata_only and metadata_only != truncated and metadata_only != content:
                return _send_post_request(
                    url,
                    token,
                    {**payload, "content": metadata_only},
                    timeout_seconds,
                )
        raise last_http_exc

    assert last_url_exc is not None  # pragma: no cover
    raise last_url_exc


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Ingest public portfolio KB docs and GitHub repos into @aurx/server."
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
        "--github-user",
        default=DEFAULT_GITHUB_USER,
        help=f"GitHub username to ingest public repos from (default: {DEFAULT_GITHUB_USER})",
    )
    parser.add_argument(
        "--max-readme-chars",
        type=int,
        default=DEFAULT_MAX_README_CHARS,
        help=f"Maximum README characters per repo payload (default: {DEFAULT_MAX_README_CHARS})",
    )
    parser.add_argument(
        "--include-forks",
        action="store_true",
        help="Include forked public repositories (default: non-fork public repos only).",
    )
    parser.add_argument(
        "--skip-github",
        action="store_true",
        help="Skip fetching public GitHub repositories (useful for offline dry-runs).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate and print payloads without making @aurx/server POST requests.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)

    if not args.kb_path.is_file():
        print(f"ERROR: KB file not found: {args.kb_path}", file=sys.stderr)
        return 1

    with args.kb_path.open("r", encoding="utf-8") as fh:
        kb_data = json.load(fh)

    kb_payloads = build_public_payloads(kb_data, project_id=args.project_id)

    github_payloads: list[dict[str, Any]] = []
    if not args.skip_github:
        github_token = (
            os.environ.get("GITHUB_TOKEN", "").strip()
            or os.environ.get("GH_TOKEN", "").strip()
            or None
        )
        try:
            github_payloads = build_github_repo_payloads(
                username=args.github_user,
                project_id=args.project_id,
                github_token=github_token,
                include_forks=args.include_forks,
                max_readme_chars=args.max_readme_chars,
            )
        except (urllib.error.HTTPError, urllib.error.URLError) as exc:
            print(
                f"ERROR: Failed to fetch public GitHub repos for '{args.github_user}': {exc}",
                file=sys.stderr,
            )
            return 1

    payloads = kb_payloads + github_payloads
    if not payloads:
        print("ERROR: No public documents found to ingest.", file=sys.stderr)
        return 1

    target_url = args.endpoint.rstrip("/") + args.route
    print(
        f"Prepared {len(payloads)} public documents "
        f"(kb={len(kb_payloads)}, github={len(github_payloads)}) "
        f"for projectId='{args.project_id}' -> {target_url}"
    )

    if args.dry_run:
        for idx, item in enumerate(payloads, start=1):
            print(
                f"  [{idx}/{len(payloads)}] sourceId={item['sourceId']} "
                f"visibility={item['visibility']} chars={len(item['content'])}"
            )
        print("Dry-run complete (no @aurx/server POST requests sent).")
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
