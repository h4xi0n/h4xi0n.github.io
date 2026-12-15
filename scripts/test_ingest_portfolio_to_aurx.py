#!/usr/bin/env python3
"""Unit tests for ingest_portfolio_to_aurx.py."""

from __future__ import annotations

import io
import json
import sys
import unittest
import urllib.error
from email.message import Message
from pathlib import Path
from unittest.mock import MagicMock, patch

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import ingest_portfolio_to_aurx as ingest  # noqa: E402


class TestBuildPublicPayloads(unittest.TestCase):
    def test_sets_filename_visibility_and_allowed_roles(self) -> None:
        kb_data = {
            "documents": [
                {
                    "id": "bio-overview",
                    "title": "Bio Overview",
                    "visibility": "public",
                    "source": "about.md",
                }
            ],
            "chunks": [
                {
                    "documentId": "bio-overview",
                    "chunkIndex": 1,
                    "title": "Experience",
                    "content": "Built distributed systems.",
                    "visibility": "public",
                    "allowedRoles": ["public"],
                },
                {
                    "documentId": "bio-overview",
                    "chunkIndex": 0,
                    "title": "Intro",
                    "content": "Principal engineer.",
                    "visibility": "public",
                },
            ],
        }

        payloads = ingest.build_public_payloads(kb_data, project_id="arun-portfolio")

        self.assertEqual(len(payloads), 1)
        payload = payloads[0]
        self.assertEqual(payload["filename"], "bio-overview.md")
        self.assertEqual(payload["visibility"], "public")
        self.assertEqual(payload["allowedRoles"], ["patient"])
        self.assertEqual(payload["projectId"], "arun-portfolio")
        self.assertEqual(payload["sourceId"], "bio-overview")
        self.assertEqual(payload["externalPath"], "about.md")
        self.assertEqual(
            payload["content"],
            "Intro\nPrincipal engineer.\n\nExperience\nBuilt distributed systems.",
        )

    def test_filters_non_public_documents_and_chunks(self) -> None:
        kb_data = {
            "documents": [
                {"id": "private-doc", "title": "Private", "visibility": "private"},
                {"id": "internal-doc", "title": "Internal", "visibility": "internal"},
                {"id": "mixed-doc", "title": "Mixed", "visibility": "public"},
                {"id": "empty-doc", "title": "Empty", "visibility": "public"},
            ],
            "chunks": [
                {
                    "documentId": "private-doc",
                    "chunkIndex": 0,
                    "content": "Secret",
                    "visibility": "public",
                },
                {
                    "documentId": "mixed-doc",
                    "chunkIndex": 0,
                    "content": "Restricted chunk",
                    "visibility": "private",
                },
                {
                    "documentId": "mixed-doc",
                    "chunkIndex": 1,
                    "content": "Staff only chunk",
                    "visibility": "public",
                    "allowedRoles": ["staff"],
                },
                {
                    "documentId": "mixed-doc",
                    "chunkIndex": 2,
                    "content": "Public chunk",
                    "visibility": "public",
                    "allowedRoles": ["public"],
                },
                {
                    "documentId": "empty-doc",
                    "chunkIndex": 0,
                    "content": "   ",
                    "visibility": "public",
                },
            ],
        }

        payloads = ingest.build_public_payloads(kb_data, project_id="arun-portfolio")

        self.assertEqual(len(payloads), 1)
        self.assertEqual(payloads[0]["sourceId"], "mixed-doc")
        self.assertEqual(payloads[0]["filename"], "mixed-doc.md")
        self.assertEqual(payloads[0]["content"], "Public chunk")
        self.assertEqual(payloads[0]["visibility"], "public")
        self.assertEqual(payloads[0]["allowedRoles"], ["patient"])


class TestBuildGithubRepoPayloads(unittest.TestCase):
    def _mock_response(self, body: str) -> MagicMock:
        resp = MagicMock()
        resp.read.return_value = body.encode("utf-8")
        resp.__enter__.return_value = resp
        resp.__exit__.return_value = False
        return resp

    def test_sets_filename_visibility_allowed_roles_and_filters_forks_and_private(
        self,
    ) -> None:
        repos_batch = [
            {
                "name": "aurx-demo",
                "full_name": "h4xi0n/aurx-demo",
                "html_url": "https://github.com/h4xi0n/aurx-demo",
                "description": "Demo repo",
                "language": "Python",
                "topics": ["ai", "rag"],
                "stargazers_count": 5,
                "forks_count": 1,
                "license": {"spdx_id": "MIT"},
                "updated_at": "2026-12-01T00:00:00Z",
                "private": False,
                "fork": False,
            },
            {
                "name": "forked-repo",
                "full_name": "h4xi0n/forked-repo",
                "private": False,
                "fork": True,
            },
            {
                "name": "secret-repo",
                "full_name": "h4xi0n/secret-repo",
                "private": True,
                "fork": False,
            },
        ]

        def fake_urlopen(req, timeout=30):  # noqa: ARG001
            url = req.full_url
            if "/users/h4xi0n/repos" in url:
                return self._mock_response(json.dumps(repos_batch))
            if "/repos/h4xi0n/aurx-demo/readme" in url:
                return self._mock_response("# aurx-demo\nSample README")
            raise AssertionError(f"Unexpected URL: {url}")

        with patch.object(ingest.urllib.request, "urlopen", side_effect=fake_urlopen):
            payloads = ingest.build_github_repo_payloads(
                username="h4xi0n",
                project_id="arun-portfolio",
                include_forks=False,
            )

        self.assertEqual(len(payloads), 1)
        payload = payloads[0]
        self.assertEqual(payload["filename"], "github-repo-aurx-demo.md")
        self.assertEqual(payload["sourceId"], "github-repo-aurx-demo")
        self.assertEqual(payload["visibility"], "public")
        self.assertEqual(payload["allowedRoles"], ["patient"])
        self.assertEqual(payload["projectId"], "arun-portfolio")
        self.assertEqual(payload["externalPath"], "https://github.com/h4xi0n/aurx-demo")
        self.assertIn("Sample README", payload["content"])


class TestPostDocument(unittest.TestCase):
    def _mock_response(self, body: dict) -> MagicMock:
        resp = MagicMock()
        resp.read.return_value = json.dumps(body).encode("utf-8")
        resp.__enter__.return_value = resp
        resp.__exit__.return_value = False
        return resp

    def _http_error(self, code: int, body: str = '{"code":"INTERNAL_ERROR"}') -> urllib.error.HTTPError:
        return urllib.error.HTTPError(
            url="https://example.test/api/v1/documents",
            code=code,
            msg="Error",
            hdrs=Message(),
            fp=io.BytesIO(body.encode("utf-8")),
        )

    def test_retries_transient_http_500_then_succeeds(self) -> None:
        calls: list[tuple[int, int]] = []
        sleeps: list[float] = []

        def fake_urlopen(req, timeout=0):
            calls.append((len(req.data), timeout))
            if len(calls) < 3:
                raise self._http_error(500)
            return self._mock_response({"document": {"chunkCount": 4}})

        payload = {
            "sourceId": "github-repo-demo",
            "content": "short content",
        }
        with patch.object(ingest.urllib.request, "urlopen", side_effect=fake_urlopen):
            res = ingest.post_document(
                "https://example.test/api/v1/documents",
                "tok",
                payload,
                sleep_fn=sleeps.append,
            )

        self.assertEqual(res, {"document": {"chunkCount": 4}})
        self.assertEqual(len(calls), 3)
        self.assertTrue(all(timeout == 60 for _, timeout in calls))
        self.assertEqual(sleeps, [1.0, 2.0])

    def test_persistent_http_500_on_large_github_repo_retries_with_truncated_content(
        self,
    ) -> None:
        sent_payloads: list[dict] = []
        sleeps: list[float] = []

        def fake_urlopen(req, timeout=0):  # noqa: ARG001
            sent_payloads.append(json.loads(req.data.decode("utf-8")))
            if len(sent_payloads) <= 3:
                raise self._http_error(500)
            return self._mock_response({"document": {"chunkCount": 2}})

        original_content = "A" * 9000
        payload = {
            "sourceId": "github-repo-video-editor-agent-system",
            "content": original_content,
        }
        with patch.object(ingest.urllib.request, "urlopen", side_effect=fake_urlopen):
            res = ingest.post_document(
                "https://example.test/api/v1/documents",
                "tok",
                payload,
                sleep_fn=sleeps.append,
            )

        self.assertEqual(res, {"document": {"chunkCount": 2}})
        self.assertEqual(len(sent_payloads), 4)
        self.assertEqual(sleeps, [1.0, 2.0])
        fallback_content = sent_payloads[3]["content"]
        self.assertLessEqual(len(fallback_content), 4000)
        self.assertTrue(fallback_content.endswith("... [truncated for ingest]"))
        self.assertEqual(payload["content"], original_content)

    def test_persistent_http_500_on_non_github_payload_raises_without_truncation(
        self,
    ) -> None:
        attempts = 0
        sleeps: list[float] = []

        def fake_urlopen(req, timeout=0):  # noqa: ARG001
            nonlocal attempts
            attempts += 1
            raise self._http_error(500)

        payload = {
            "sourceId": "bio-overview",
            "content": "B" * 9000,
        }
        with patch.object(ingest.urllib.request, "urlopen", side_effect=fake_urlopen):
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                ingest.post_document(
                    "https://example.test/api/v1/documents",
                    "tok",
                    payload,
                    sleep_fn=sleeps.append,
                )

        self.assertEqual(ctx.exception.code, 500)
        self.assertEqual(attempts, 3)
        self.assertEqual(sleeps, [1.0, 2.0])

    def test_non_retryable_http_400_raises_immediately(self) -> None:
        attempts = 0
        sleeps: list[float] = []

        def fake_urlopen(req, timeout=0):  # noqa: ARG001
            nonlocal attempts
            attempts += 1
            raise self._http_error(400, '{"code":"BAD_REQUEST"}')

        with patch.object(ingest.urllib.request, "urlopen", side_effect=fake_urlopen):
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                ingest.post_document(
                    "https://example.test/api/v1/documents",
                    "tok",
                    {"sourceId": "github-repo-demo", "content": "x"},
                    sleep_fn=sleeps.append,
                )

        self.assertEqual(ctx.exception.code, 400)
        self.assertEqual(attempts, 1)
        self.assertEqual(sleeps, [])

    def test_retries_url_error_then_succeeds(self) -> None:
        attempts = 0
        sleeps: list[float] = []

        def fake_urlopen(req, timeout=0):  # noqa: ARG001
            nonlocal attempts
            attempts += 1
            if attempts == 1:
                raise urllib.error.URLError("timed out")
            return self._mock_response({"document": {"chunkCount": 1}})

        with patch.object(ingest.urllib.request, "urlopen", side_effect=fake_urlopen):
            res = ingest.post_document(
                "https://example.test/api/v1/documents",
                "tok",
                {"sourceId": "bio-overview", "content": "hello"},
                sleep_fn=sleeps.append,
            )

        self.assertEqual(res, {"document": {"chunkCount": 1}})
        self.assertEqual(attempts, 2)
        self.assertEqual(sleeps, [1.0])

    def test_persistent_http_500_sanitizes_html_latex_badges_and_control_chars(
        self,
    ) -> None:
        sent_payloads: list[dict] = []
        sleeps: list[float] = []

        def fake_urlopen(req, timeout=0):  # noqa: ARG001
            sent_payloads.append(json.loads(req.data.decode("utf-8")))
            if len(sent_payloads) <= 3:
                raise self._http_error(500)
            return self._mock_response({"document": {"chunkCount": 3}})

        veas_content = (
            "Repository: h4xi0n/video-editor-agent-system\n"
            "URL: https://github.com/h4xi0n/video-editor-agent-system\n\n"
            "README\n"
            '<div align="center">\n'
            '<img src="docs/images/veas-hero.jpg" alt="VEAS" />\n'
            "[![Python: 3.11+](https://img.shields.io/badge/Python-3.11-blue)](https://python.org)\n"
            "• Audio PCM ($16\\text{ kHz}$ mono $\\approx 32\\text{ kB/s}$) "
            "and AV sync ($|\\Delta t| \\le 20\\text{ ms}$)\x00\U0001f31f\n"
            "</div>\n"
            + ("Details " * 800)
        )
        payload = {
            "sourceId": "github-repo-video-editor-agent-system",
            "content": veas_content,
        }
        with patch.object(ingest.urllib.request, "urlopen", side_effect=fake_urlopen):
            res = ingest.post_document(
                "https://example.test/api/v1/documents",
                "tok",
                payload,
                sleep_fn=sleeps.append,
            )

        self.assertEqual(res, {"document": {"chunkCount": 3}})
        self.assertEqual(len(sent_payloads), 4)
        fallback_content = sent_payloads[3]["content"]
        self.assertLessEqual(len(fallback_content), 4000)
        self.assertNotIn("<div", fallback_content)
        self.assertNotIn("<img", fallback_content)
        self.assertNotIn("img.shields.io", fallback_content)
        self.assertNotIn("$", fallback_content)
        self.assertNotIn("\\text", fallback_content)
        self.assertNotIn("\x00", fallback_content)
        self.assertNotIn("\U0001f31f", fallback_content)
        self.assertIn("16 kHz mono ~ 32 kB/s", fallback_content)
        self.assertIn("|Delta t| <= 20 ms", fallback_content)

    def test_persistent_http_500_after_sanitized_fallback_uses_metadata_only(
        self,
    ) -> None:
        sent_payloads: list[dict] = []
        sleeps: list[float] = []

        def fake_urlopen(req, timeout=0):  # noqa: ARG001
            sent_payloads.append(json.loads(req.data.decode("utf-8")))
            if len(sent_payloads) <= 4:
                raise self._http_error(500)
            return self._mock_response({"document": {"chunkCount": 1}})

        veas_content = (
            "Repository: h4xi0n/video-editor-agent-system\n"
            "URL: https://github.com/h4xi0n/video-editor-agent-system\n"
            "Primary Language: Python\n\n"
            "README\n"
            + ("| Col1 | Col2 |\n" * 400)
        )
        payload = {
            "sourceId": "github-repo-video-editor-agent-system",
            "content": veas_content,
        }
        with patch.object(ingest.urllib.request, "urlopen", side_effect=fake_urlopen):
            res = ingest.post_document(
                "https://example.test/api/v1/documents",
                "tok",
                payload,
                sleep_fn=sleeps.append,
            )

        self.assertEqual(res, {"document": {"chunkCount": 1}})
        self.assertEqual(len(sent_payloads), 5)
        self.assertEqual(
            sent_payloads[4]["content"],
            "Repository: h4xi0n/video-editor-agent-system\n"
            "URL: https://github.com/h4xi0n/video-editor-agent-system\n"
            "Primary Language: Python",
        )


if __name__ == "__main__":
    unittest.main()
