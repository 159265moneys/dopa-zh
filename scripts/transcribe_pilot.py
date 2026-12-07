"""Local-only pilot; transcripts are unreviewed evidence, never the answer bank."""
import argparse
import hashlib
import json
import subprocess
import time
from pathlib import Path

import numpy as np
import mlx_whisper

parser = argparse.ArgumentParser()
parser.add_argument("files", nargs="+", type=Path)
parser.add_argument("--seconds", type=float, default=90)
parser.add_argument("--language", default=None)
parser.add_argument("--output", type=Path, default=Path("音声解析/pilot"))
parser.add_argument("--summary-only", action="store_true")
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
model = "mlx-community/whisper-turbo"
for path in args.files:
    started = time.monotonic()
    raw = subprocess.check_output([
        "ffmpeg", "-nostdin", "-v", "error", "-i", str(path), "-t", str(args.seconds),
        "-f", "f32le", "-ac", "1", "-ar", "16000", "pipe:1",
    ])
    audio = np.frombuffer(raw, dtype=np.float32)
    print(json.dumps({"file": path.name, "sample_seconds": len(audio)/16000, "status": "transcribing"}), flush=True)
    options = {"task": "transcribe"}
    if args.language:
        options["language"] = args.language
    result = mlx_whisper.transcribe(
        audio, path_or_hf_repo=model, temperature=0.0,
        condition_on_previous_text=False, word_timestamps=True,
        initial_prompt="中国語・日本語の単語教材。中文简体字、日本語の意味。",
        verbose=None, **options,
    )
    result["source"] = {"file": str(path), "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                        "sample_seconds": len(audio)/16000, "model": model, "reviewed": False}
    suffix = args.language or "auto"
    output = args.output / f"{path.stem}-{suffix}.json"
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2))
    summary = {"file": path.name, "language": result.get("language"),
               "elapsed_seconds": round(time.monotonic()-started, 1), "segment_count": len(result.get("segments", []))}
    if not args.summary_only:
        summary["segments"] = [{"start": s["start"], "end": s["end"], "text": s["text"]} for s in result.get("segments", [])]
    print(json.dumps(summary, ensure_ascii=False), flush=True)
