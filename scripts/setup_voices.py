"""One-command installer for realistic neural character voices.

Usage:
  python scripts/setup_voices.py --edge      # Fast, tiny, Microsoft Neural voices (online)
  python scripts/setup_voices.py --kokoro    # Download Kokoro-82M ONNX voices (offline local)
"""

import argparse
import os
import subprocess
import sys
import urllib.request

KOKORO_FILES = {
    "kokoro-v1.0.onnx": "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx",
    "voices-v1.0.bin": "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin",
}


def pip_install(packages: list[str]) -> None:
    print(f"Installing: {' '.join(packages)}")
    subprocess.check_call([sys.executable, "-m", "pip", "install", "--upgrade", *packages])


def download_file(url: str, dest: str) -> None:
    if os.path.exists(dest) and os.path.getsize(dest) > 1024 * 1024:
        print(f"Already exists: {dest} ({os.path.getsize(dest):,} bytes)")
        return

    print(f"Downloading {os.path.basename(dest)}...")
    part = dest + ".part"

    def _progress(block_num: int, block_size: int, total_size: int) -> None:
        if total_size > 0:
            pct = min(100.0, (block_num * block_size / total_size) * 100.0)
            mb_done = (block_num * block_size) / (1024 * 1024)
            mb_total = total_size / (1024 * 1024)
            print(f"\r  {pct:5.1f}% ({mb_done:.1f} / {mb_total:.1f} MB)", end="", flush=True)

    urllib.request.urlretrieve(url, part, reporthook=_progress)
    print()
    os.replace(part, dest)
    print(f"Saved: {dest}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--edge", action="store_true", help="Install edge-tts (fast neural voices)")
    parser.add_argument("--kokoro", action="store_true", help="Install kokoro-onnx & download local offline voice models")
    args = parser.parse_args()

    if not args.edge and not args.kokoro:
        parser.print_help()
        print("\nTip: Run with --edge (quick, free neural voices) or --kokoro (100% offline downloaded neural voices).")
        return 0

    if args.edge:
        pip_install(["edge-tts"])
        print("\nedge-tts installed! All 6 characters now use distinct Microsoft Neural voices.")

    if args.kokoro:
        pip_install(["kokoro-onnx", "soundfile"])
        repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        out_dir = os.path.join(repo_root, "models", "kokoro")
        os.makedirs(out_dir, exist_ok=True)
        for filename, url in KOKORO_FILES.items():
            download_file(url, os.path.join(out_dir, filename))
        print(f"\nKokoro-82M neural voices ready in {out_dir}!")
        print("Restart or send a message in chat — scripts/tts.py automatically uses Kokoro first.")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
