"""Run explicitly after installing the offline Windows detector."""
from pathlib import Path
import json
import os
import subprocess
import sys

worker = Path(__file__).resolve().parents[1] / "src" / "pii_worker.py"
samples = [
    "Please send your signed form to Ravi Kumar at ravi@example.org by tomorrow.",
    "Call Anita Sharma at +91 98765 43210 for the interview tomorrow.",
    "hello",
    "x" * 601,
]
result = subprocess.run(
    [sys.executable, str(worker)], text=True, check=True,
    env={**os.environ, "PYTHONHASHSEED": "0"},
    input="".join(json.dumps(s) + "\n" for s in samples), stdout=subprocess.PIPE,
)
ready, form, call, hello, long_text = map(json.loads, result.stdout.splitlines())
assert ready["ready"]
assert "Ravi" not in form and "example" not in form and "signed form" in form
assert "Anita" not in call and "98765" not in call and "interview" in call
assert hello == "hello" and long_text is None
print("Offline PII masking and length checks passed.")
