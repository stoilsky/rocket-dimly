#!/usr/bin/env python3
"""Generate numbered WAV files from Bulgarian lines using bgmtts2."""

import argparse
import os
import tempfile
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(
        description="Generate one woman3 WAV file per Bulgarian line."
    )
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("lines", nargs="+", help="Bulgarian lines to synthesize")
    args = parser.parse_args()

    if any(not line.strip() for line in args.lines):
        parser.error("lines must not be empty")

    outputs = [args.output_dir / f"{index:03d}.wav" for index in range(1, len(args.lines) + 1)]
    for output in outputs:
        if os.path.lexists(output):
            parser.error(f"output already exists: {output}")

    from bgmtts2 import TTS

    args.output_dir.mkdir(parents=True, exist_ok=True)
    tts = TTS()
    for line, output in zip(args.lines, outputs):
        audio = tts.synth(line, voice="woman3")
        if not audio.size:
            raise RuntimeError(f"No audio generated for {output}")
        with tempfile.TemporaryDirectory(dir=args.output_dir, prefix=".bgmtts2-") as temp_dir:
            temporary = Path(temp_dir) / "audio.wav"
            tts.save(audio, temporary)
            os.link(temporary, output)
        print(f"Created {output} (woman3)", flush=True)


if __name__ == "__main__":
    main()
