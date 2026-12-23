"""Offline regression tests. No ML libraries, network services or datasets required."""
import unittest
from unittest.mock import patch

from crosscheck.analyze import analyze
from crosscheck.features import features, hostname
from crosscheck.lab import CASES, evaluate
from crosscheck.model import MODEL, predict


def last(text, mode="message"):
    return analyze(text, mode)["turns"][-1]


class HostTests(unittest.TestCase):
    def test_canonical_host(self):
        self.assertEqual(hostname("https://WWW.Library.TEST.:443/index?q=3"), "library.test")
        self.assertEqual(hostname("staff@portal.test"), "portal.test")
        self.assertEqual(hostname("https://[2001:db8::1]/"), "2001:db8::1")
        self.assertTrue(hostname("café.test").startswith("xn--"))

    def test_features(self):
        values = features("team-42.example.test")
        self.assertEqual(list(values), MODEL["names"])
        self.assertEqual(values["Digits"], 2)
        self.assertEqual(values["Digit runs"], 1)
        self.assertEqual(values["Extra labels"], 1)
        self.assertEqual(features("192.0.2.1")["IP address"], 1)

    def test_invalid_addresses(self):
        for address in ("bad input", "file:///temp", "http://", "example.test:abc",
                        "example.test:99999", "https://[bad", "x..test", "a"*64+".test"):
            with self.subTest(address=address), self.assertRaises(ValueError):
                analyze(address, "url")

    def test_path_and_scheme_invariance(self):
        first = last("https://library.test/a", "url")
        second = last("http://www.library.test/b?item=432", "url")
        self.assertEqual(first["score"], second["score"])
        self.assertEqual(first["score"], predict("library.test")["points"])

    @patch("socket.getaddrinfo", side_effect=AssertionError("DNS should never run"))
    def test_offline_inference(self, unused_dns):
        result = last("https://portal-272.test/", "url")
        self.assertEqual(result["score"], 78)
        self.assertEqual(result["context"], 0)


class TranscriptTests(unittest.TestCase):
    def test_default_timeline_and_evidence(self):
        turns = analyze(CASES[0]["input"])["turns"]
        self.assertEqual([t["score"] for t in turns], [5, 5, 15, 15, 90])
        self.assertEqual([t["baseline"] for t in turns], [0]*5)
        for turn in turns:
            for f in turn["findings"]:
                self.assertEqual(turn["text"][f["start"]:f["end"]], f["quote"])

    def test_incremental_view_has_no_future_evidence(self):
        lines = CASES[0]["input"].splitlines()
        full = analyze("\n".join(lines))["turns"]
        for i in range(1, len(lines)+1):
            self.assertEqual(analyze("\n".join(lines[:i]))["turns"], full[:i])

    def test_repeated_cues_count_once(self):
        result = last("A: Urgent!\nB: Urgent!\nC: Within 2 minutes.", "transcript")
        self.assertEqual(result["score"], 10)

    def test_negation_and_whitespace(self):
        self.assertEqual(last("Don't share your OTP.")["score"], 0)
        self.assertEqual(last("Never   send your password.")["score"], 0)
        self.assertEqual(last("SHARE   your    OTP.")["score"], 60)

    def test_no_rules_inside_urls(self):
        self.assertEqual(last("https://campus.test/urgent")["context"], 0)

    def test_strongest_host_and_cap(self):
        result = last("https://campus.test https://portal-272.test https://campus.test")
        self.assertEqual(result["baseline"], 78)
        self.assertEqual(len(result["links"]), 3)
        self.assertEqual(last("Share your OTP. https://portal-272.test")["score"], 100)

    def test_invalid_embedded_link_is_reported(self):
        result = last("Please check https://invalid")
        self.assertIn("error",result["links"][0])
        self.assertEqual(result["baseline"], 0)

    def test_limits(self):
        for text in (None, "", "  ", "x"*8001, "www.example.test "*26, "A\n"*81):
            with self.subTest(size=len(text or "")), self.assertRaises(ValueError):
                analyze(text)
        with self.assertRaises(ValueError):
            analyze("demo", "image")


class LabTests(unittest.TestCase):
    def test_library_pair(self):
        rows = {r["id"]:r for r in evaluate()["rows"]}
        self.assertEqual(rows["library"]["baseline"], rows["library-change"]["baseline"])
        self.assertEqual(rows["library-change"]["score"]-rows["library"]["score"], 60)

    def test_expected_errors_remain_visible(self):
        result = evaluate()
        self.assertEqual(result["combined"], {"tp":8, "tn":8, "fp":2, "fn":2})
        self.assertEqual(result["baseline"], {"tp":1, "tn":9, "fp":1, "fn":9})
        self.assertEqual(result["rows"][0]["first_alert"], 5)
        self.assertEqual(len({case["id"] for case in CASES}), len(CASES))

    def test_host_subgroups_reconstruct_original_confusion_matrix(self):
        subsets = evaluate()["host_subsets"]
        tn, fp, fn, tp = [sum(g[key] for g in subsets.values()) for key in ("tn","fp","fn","tp")]
        self.assertEqual([[tn,fp],[fn,tp]], MODEL["metrics"]["confusion"])
        self.assertEqual(tn+fp+fn+tp, MODEL["metrics"]["test"])

    def test_threshold_tradeoff(self):
        for key in ("tp", "fp"):
            self.assertLess(evaluate(70)["combined"][key], evaluate(60)["combined"][key])
        for value in (29, 91, 60.5, "60", True):
            with self.assertRaises(ValueError):
                evaluate(value)


if __name__ == "__main__":
    unittest.main()
