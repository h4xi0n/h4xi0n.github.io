#!/usr/bin/env python3
"""Unit tests for ingest_portfolio_to_aurx.py."""

from __future__ import annotations

import json
import sys
import unittest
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


if __name__ == "__main__":
    unittest.main()
