import subprocess, sys, tempfile, unittest
from pathlib import Path

SIM = Path(__file__).resolve().parents[2] / "hunt-library/scripts/similar.py"


class SimilarLookup(unittest.TestCase):
    def test_a_folder_named_like_a_source_file_is_skipped(self):
        # Sequence, 10 Dec 2026: a build folder named *.sol crashed the lookup
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "src/Build.sol").mkdir(parents=True)
            (Path(d) / "src/A.sol").write_text("contract A { function withdraw() external {} }\n")
            r = subprocess.run([sys.executable, str(SIM), d, "2"], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr[-500:])


if __name__ == "__main__":
    unittest.main()
