"""Private stdin/stdout protocol. No network downloads, user text logs or remote inference."""
import json
import os
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[2]
MODEL = ROOT / ".local" / "gliner"
os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1",
                  HF_HUB_DISABLE_TELEMETRY="1", OTEL_SDK_DISABLED="true",
                  LITELLM_LOCAL_MODEL_COST_MAP="True", TOKENIZERS_PARALLELISM="false")
# Keep all package diagnostics separate from the response protocol.
output = sys.stdout
sys.stdout = sys.stderr

# Protect structured identifiers even when the neural detector misses one.
STRUCTURED = re.compile(
    r"https?://\S+|www\.\S+|[\w.+-]+@[\w.-]+|@\w+|"
    r"(?<!\w)\+?\d(?:[ ().-]*\d){6,}|"
    r"\b(?=\w*\d)[\w-]{5,}\b|\b(?:\d{1,3}\.){3}\d{1,3}\b", re.I)


def mask(text, recognizer):
    if not text or len(text) > 600 or len(text.split()) > 100:
        return None
    spans = [(m.start(), m.end()) for m in STRUCTURED.finditer(text)]
    for entity in recognizer.analyze(text):
        spans.append((entity.start, entity.end))
    result, end = [], 0
    for start, stop in sorted(spans):
        if not 0 <= start < stop <= len(text):
            return None
        if start >= end:
            result.extend([text[end:start], "***"])
        end = max(end, stop)
    return "".join(result) + text[end:]


def main():
    import torch
    torch.set_num_threads(2)
    from guardrails_ai.guardrails_pii.gliner_recognizer import GLiNERRecognizer
    detector = GLiNERRecognizer(["PERSON", "LOCATION", "PHONE_NUMBER", "CREDIT_CARD"], str(MODEL))
    probe = mask("Please send your signed form to Ravi Kumar at ravi@example.org by tomorrow.", detector)
    if not probe or "Ravi" in probe or "example" in probe or "signed form" not in probe:
        raise RuntimeError("Detector warm-up failed")
    print(json.dumps({"ready": True}), file=output, flush=True)
    for line in sys.stdin.buffer:
        try:
            value = mask(json.loads(line), detector)
        except Exception:
            value = None
        print(json.dumps(value, ensure_ascii=True), file=output, flush=True)


if __name__ == "__main__":
    main()
