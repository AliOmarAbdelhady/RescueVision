import contextlib
import io
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import monitor


class Faults(unittest.TestCase):
    def test_redacted_traffic(self):
        data = monitor.traffic([
            '{"event":"request","route":"/private","duration_ms":1200,"status":503}',
            '{"event":"request","route":"/events","duration_ms":90000,"status":200}',
            '{"event":"sse_delivery","lag_ms":7000,"incident_id":"private"}',
            '{"event":"event_listener_lost"}',
        ])
        self.assertEqual(data["p95_ms"], 1200)
        self.assertNotIn("private", json.dumps(data))
        self.assertEqual((data["errors"], data["sse_ms"], data["listener_errors"]), (1, 7000, 1))

    def test_each_threshold(self):
        for key, limit in monitor.LIMITS.items():
            data = dict.fromkeys(monitor.LIMITS, 0)
            data[key] = limit
            with contextlib.redirect_stdout(io.StringIO()) as output:
                self.assertNotEqual(monitor.report(data), 0)
            self.assertEqual(json.loads(output.getvalue())["alerts"], [key])
