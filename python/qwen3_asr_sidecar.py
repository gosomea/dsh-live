#!/usr/bin/env python3
"""Long-lived Qwen3-ASR worker for dsh-live.

Protocol (UTF-8 JSON lines):
  stdout: {"event":"ready","load_ms":...} | {"id":"...","ok":true,"text":...}
          {"event":"fatal","error":...} | {"id":"...","ok":false,"error":...}
  stdin:  {"id":"...","wav_b64":"...","language":"auto|zh|en|yue"}

The model is loaded once and stays warm on the GPU. All diagnostics go to
stderr; stdout carries protocol messages only.
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import sys
import time
import traceback
from typing import Any


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True)
    parser.add_argument("--device", default="cuda:0")
    parser.add_argument("--dtype", default="bfloat16", choices=["bfloat16", "float16", "float32"])
    parser.add_argument("--max-new-tokens", type=int, default=512)
    parser.add_argument("--no-warmup", action="store_true")
    args = parser.parse_args()

    os.environ.setdefault("TRANSFORMERS_VERBOSITY", "error")
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

    # Reserve the real stdout for protocol messages and send all library noise to stderr.
    protocol_out = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", newline="\n", write_through=True)
    sys.stdin = io.TextIOWrapper(sys.stdin.buffer, encoding="utf-8")
    sys.stdout = sys.stderr

    def emit(payload: dict[str, Any]) -> None:
        protocol_out.write(json.dumps(payload, ensure_ascii=False) + "\n")
        protocol_out.flush()

    started = time.time()
    try:
        import numpy as np
        import soundfile as sf
        import torch
        from qwen_asr import Qwen3ASRModel

        if args.device.startswith("cuda") and not torch.cuda.is_available():
            raise RuntimeError("CUDA is not available in this Python environment")
        dtype = {
            "bfloat16": torch.bfloat16,
            "float16": torch.float16,
            "float32": torch.float32,
        }[args.dtype]
        print(
            f"[qwen3-asr] loading {args.model} on {args.device} ({args.dtype})…",
            file=sys.stderr,
            flush=True,
        )
        model = Qwen3ASRModel.from_pretrained(
            args.model,
            dtype=dtype,
            device_map=args.device,
            max_inference_batch_size=1,
            max_new_tokens=args.max_new_tokens,
        )
        if not args.no_warmup:
            # Warm CUDA kernels so the first real utterance does not pay the full jit cost.
            try:
                model.transcribe(
                    audio=(np.zeros(8000, dtype=np.float32), 16000),
                    language="Chinese",
                )
            except Exception as exc:  # pragma: no cover - warm-up is best effort
                print(f"[qwen3-asr] warm-up skipped: {exc}", file=sys.stderr, flush=True)
        load_ms = int((time.time() - started) * 1000)
        print(f"[qwen3-asr] ready in {load_ms} ms", file=sys.stderr, flush=True)
        emit({"event": "ready", "load_ms": load_ms, "device": args.device})
    except Exception as exc:
        message = f"{type(exc).__name__}: {exc}"
        print(traceback.format_exc(), file=sys.stderr, flush=True)
        emit({"event": "fatal", "error": message})
        return 2

    language_map = {
        "zh": "Chinese",
        "cn": "Chinese",
        "chinese": "Chinese",
        "en": "English",
        "english": "English",
        "yue": "Cantonese",
        "cantonese": "Cantonese",
        "auto": None,
        "": None,
    }

    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        request_id: Any = None
        try:
            request = json.loads(line)
            request_id = request.get("id")
            if request.get("type") == "shutdown":
                break
            wav_b64 = request.get("wav_b64")
            if not isinstance(wav_b64, str) or not wav_b64:
                raise ValueError("wav_b64 is required")
            wav_bytes = base64.b64decode(wav_b64)
            audio, sample_rate = sf.read(io.BytesIO(wav_bytes), dtype="float32", always_2d=False)
            audio = np.asarray(audio, dtype=np.float32)
            if audio.ndim > 1:
                audio = audio.mean(axis=1)
            if audio.size == 0:
                raise ValueError("audio is empty")
            hint = str(request.get("language") or "auto").strip().lower()
            forced = language_map.get(hint)
            t0 = time.time()
            results = model.transcribe(
                audio=(audio, int(sample_rate)),
                language=forced,
            )
            result = results[0] if results else None
            text = str(getattr(result, "text", "") or "")
            language = str(getattr(result, "language", "") or "")
            emit(
                {
                    "id": request_id,
                    "ok": True,
                    "text": text,
                    "language": language,
                    "audio_seconds": round(len(audio) / float(sample_rate), 3),
                    "inference_ms": int((time.time() - t0) * 1000),
                }
            )
        except Exception as exc:
            print(traceback.format_exc(), file=sys.stderr, flush=True)
            emit(
                {
                    "id": request_id,
                    "ok": False,
                    "error": f"{type(exc).__name__}: {exc}",
                }
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

