import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import release


class Release(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.state = Path(tmp.name)
        web = self.state / "web"
        web.mkdir()
        (web / "index.html").write_text("one")
        self.record = dict.fromkeys([*release.IMAGES, "storage"], "image@sha256:" + "a"*64)
        self.record.update(web=str(web), web_digest=release.hash_web(web), models={})
        self.path = self.state / "manifest.json"
        self.path.write_text(json.dumps(self.record))
        self.versions = sorted(p.name[:14] for p in (release.ROOT / "database/migrations").glob("*.sql"))
        for method in ("compose", "check_base", "activate", "versions"):
            setattr(self, "mock_" + method, self.enterContext(patch.object(release, method)))
        self.mock_versions.return_value = self.versions

    def test_invalid_digest_and_changed_bundle(self):
        with self.assertRaises(ValueError):
            release.validate(dict(self.record, edge="edge:latest"))
        (self.state / "web/index.html").write_text("two")
        with self.assertRaises(ValueError):
            release.validate(self.record)

    def test_failed_smoke_recovers_then_drift_refuses(self):
        release.release(self.state, self.path)
        self.mock_activate.side_effect = [ValueError("smoke"), None]
        with self.assertRaisesRegex(ValueError, "smoke"):
            release.release(self.state, self.path)
        self.assertEqual(self.mock_activate.call_count, 3)
        self.mock_activate.side_effect = None
        release.release(self.state, self.path)
        self.mock_versions.return_value = self.versions + ["unknown"]
        with self.assertRaisesRegex(ValueError, "drift"):
            release.release(self.state, None)

    def test_migration_failure_blocks_reentry(self):
        self.mock_versions.return_value = self.versions[:-1]
        with self.assertRaisesRegex(ValueError, "incomplete"):
            release.release(self.state, self.path)
        self.mock_activate.assert_not_called()
        with self.assertRaisesRegex(ValueError, "interrupted"):
            release.release(self.state, self.path)
