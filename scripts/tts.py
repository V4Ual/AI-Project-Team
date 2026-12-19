"""Local Python Text-to-Speech generator with distinct per-character voices.

Tries available Python TTS backends cleanly in order:
1. kokoro_onnx (offline downloaded Kokoro-82M neural voices in models/kokoro/ -> WAV)
2. edge_tts (distinct Microsoft neural voices + rate/pitch per character -> MP3)
3. pyttsx3 (offline SAPI5 with distinct voice selection & rate -> WAV)
4. win32com.client SAPI.SpVoice (offline Windows SAPI with XML pitch + rate -> WAV)
5. gTTS (Google TTS fallback -> MP3)
6. Windows SAPI.SpVoice via PowerShell COM fallback (zero pip deps, XML pitch + rate -> WAV)
"""

import argparse
import asyncio
import html
import os
import re
import subprocess
import sys

AGENT_PROFILES = {
    "alex-pm": {
        "gender": "male",
        "kokoro_voice": "am_adam",
        "kokoro_lang": "en-us",
        "kokoro_speed": 1.0,
        "edge_voice": "en-US-AndrewNeural",
        "edge_rate": "+2%",
        "edge_pitch": "+0Hz",
        "sapi_rate": 0,
        "sapi_pitch": 0,
        "pyttsx_rate": 175,
        "hints": ["andrew", "david", "mark", "guy"],
    },
    "kiran-fullstack": {
        "gender": "female",
        "kokoro_voice": "af_heart",
        "kokoro_lang": "en-us",
        "kokoro_speed": 1.04,
        "edge_voice": "en-IN-NeerjaNeural",
        "edge_rate": "+5%",
        "edge_pitch": "+4Hz",
        "sapi_rate": 1,
        "sapi_pitch": 3,
        "pyttsx_rate": 185,
        "hints": ["neerja", "heera", "zira", "hazel"],
    },
    "sam-frontend": {
        "gender": "male",
        "kokoro_voice": "bm_george",
        "kokoro_lang": "en-gb",
        "kokoro_speed": 1.08,
        "edge_voice": "en-GB-RyanNeural",
        "edge_rate": "+8%",
        "edge_pitch": "+6Hz",
        "sapi_rate": 2,
        "sapi_pitch": 4,
        "pyttsx_rate": 195,
        "hints": ["ryan", "mark", "george", "david"],
    },
    "riya-backend": {
        "gender": "female",
        "kokoro_voice": "af_bella",
        "kokoro_lang": "en-us",
        "kokoro_speed": 0.96,
        "edge_voice": "en-US-AvaNeural",
        "edge_rate": "-2%",
        "edge_pitch": "-4Hz",
        "sapi_rate": -1,
        "sapi_pitch": -2,
        "pyttsx_rate": 165,
        "hints": ["ava", "aria", "hazel", "zira"],
    },
    "vikram-qa": {
        "gender": "male",
        "kokoro_voice": "am_michael",
        "kokoro_lang": "en-us",
        "kokoro_speed": 0.94,
        "edge_voice": "en-IN-PrabhatNeural",
        "edge_rate": "-4%",
        "edge_pitch": "-4Hz",
        "sapi_rate": -1,
        "sapi_pitch": -3,
        "pyttsx_rate": 162,
        "hints": ["prabhat", "ravi", "george", "david"],
    },
    "zane-devops": {
        "gender": "male",
        "kokoro_voice": "am_fenrir",
        "kokoro_lang": "en-us",
        "kokoro_speed": 1.05,
        "edge_voice": "en-US-ChristopherNeural",
        "edge_rate": "+4%",
        "edge_pitch": "-8Hz",
        "sapi_rate": 1,
        "sapi_pitch": -6,
        "pyttsx_rate": 182,
        "hints": ["christopher", "steffan", "mark", "david"],
    },
}


def clean_speech_text(text: str) -> str:
    cleaned = re.sub(r"```[\s\S]*?```", " Check the workspace screen for the generated code. ", text)
    cleaned = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", cleaned)
    cleaned = re.sub(r"https?://\S+", "", cleaned)
    cleaned = re.sub(r"[*_`#>]+", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if len(cleaned) > 900:
        cleaned = cleaned[:897].rsplit(" ", 1)[0] + "..."
    return cleaned


def pick_matching_voice(voices, hints: list[str], gender: str, get_desc):
    items = list(voices)
    for hint in hints:
        for v in items:
            if hint in get_desc(v).lower():
                return v
    if gender == "female":
        for v in items:
            d = get_desc(v).lower()
            if any(k in d for k in ("female", "zira", "hazel", "neerja", "aria", "ava", "heera")):
                return v
    else:
        for v in items:
            d = get_desc(v).lower()
            if any(k in d for k in ("male", "david", "mark", "george", "ravi", "prabhat", "guy")):
                return v
    return items[0] if items else None


def try_kokoro_onnx(text: str, out_base: str, profile: dict) -> str | None:
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    model_path = os.path.join(repo_root, "models", "kokoro", "kokoro-v1.0.onnx")
    voices_path = os.path.join(repo_root, "models", "kokoro", "voices-v1.0.bin")
    if not (os.path.exists(model_path) and os.path.exists(voices_path)):
        return None
    try:
        import soundfile as sf  # type: ignore
        from kokoro_onnx import Kokoro  # type: ignore
    except Exception:
        return None

    out_path = out_base + ".wav"
    try:
        kokoro = Kokoro(model_path, voices_path)
        samples, sample_rate = kokoro.create(
            text,
            voice=profile["kokoro_voice"],
            speed=profile["kokoro_speed"],
            lang=profile["kokoro_lang"],
        )
        sf.write(out_path, samples, sample_rate)
        if os.path.exists(out_path) and os.path.getsize(out_path) > 256:
            return out_path
    except Exception:
        pass
    return None


def try_edge_tts(text: str, out_base: str, profile: dict) -> str | None:
    try:
        import edge_tts  # type: ignore
    except Exception:
        return None

    out_path = out_base + ".mp3"

    async def _run() -> None:
        communicate = edge_tts.Communicate(
            text,
            profile["edge_voice"],
            rate=profile["edge_rate"],
            pitch=profile["edge_pitch"],
        )
        await communicate.save(out_path)

    try:
        asyncio.run(_run())
        if os.path.exists(out_path) and os.path.getsize(out_path) > 256:
            return out_path
    except Exception:
        pass
    return None


def try_pyttsx3(text: str, out_base: str, profile: dict) -> str | None:
    try:
        import pyttsx3  # type: ignore
    except Exception:
        return None

    out_path = out_base + ".wav"
    try:
        engine = pyttsx3.init()
        voices = engine.getProperty("voices") or []
        chosen = pick_matching_voice(
            voices,
            profile["hints"],
            profile["gender"],
            lambda v: f"{getattr(v, 'name', '')} {getattr(v, 'id', '')}",
        )
        if chosen is not None:
            engine.setProperty("voice", chosen.id)
        engine.setProperty("rate", profile["pyttsx_rate"])
        engine.save_to_file(text, out_path)
        engine.runAndWait()
        engine.stop()
        if os.path.exists(out_path) and os.path.getsize(out_path) > 256:
            return out_path
    except Exception:
        pass
    return None


def try_win32_sapi(text: str, out_base: str, profile: dict) -> str | None:
    try:
        import win32com.client  # type: ignore
    except Exception:
        return None

    out_path = out_base + ".wav"
    try:
        voice = win32com.client.Dispatch("SAPI.SpVoice")
        stream = win32com.client.Dispatch("SAPI.SpFileStream")
        chosen = pick_matching_voice(
            voice.GetVoices(),
            profile["hints"],
            profile["gender"],
            lambda t: str(t.GetDescription()),
        )
        if chosen is not None:
            voice.Voice = chosen
        stream.Open(out_path, 3)
        voice.AudioOutputStream = stream
        voice.Rate = profile["sapi_rate"]
        sapi_xml = f"<pitch absmiddle=\"{profile['sapi_pitch']}\">{html.escape(text)}</pitch>"
        voice.Speak(sapi_xml, 8)  # 8 = SVSFIsXML
        stream.Close()
        if os.path.exists(out_path) and os.path.getsize(out_path) > 256:
            return out_path
    except Exception:
        pass
    return None


def try_gtts(text: str, out_base: str, profile: dict) -> str | None:
    try:
        from gtts import gTTS  # type: ignore
    except Exception:
        return None

    out_path = out_base + ".mp3"
    try:
        tld = "co.in" if profile["gender"] == "female" or "prabhat" in profile["hints"] else "com"
        if "ryan" in profile["hints"]:
            tld = "co.uk"
        tts = gTTS(text=text, lang="en", tld=tld, slow=profile["sapi_rate"] < 0)
        tts.save(out_path)
        if os.path.exists(out_path) and os.path.getsize(out_path) > 256:
            return out_path
    except Exception:
        pass
    return None


def try_windows_sapi_subprocess(text: str, out_base: str, profile: dict) -> str | None:
    if os.name != "nt":
        return None
    out_path = out_base + ".wav"
    sapi_xml = f"<pitch absmiddle=\"{profile['sapi_pitch']}\">{html.escape(text)}</pitch>"
    hint_pattern = "|".join(profile["hints"])
    fallback_pattern = "Zira|Hazel|Neerja|Heera|Female" if profile["gender"] == "female" else "David|Mark|George|Ravi|Male"
    # Pass text and output path via environment variables to avoid inline shell escaping issues
    ps_script = (
        "$v = New-Object -ComObject SAPI.SpVoice; "
        "$s = New-Object -ComObject SAPI.SpFileStream; "
        "$picked = $null; "
        f"foreach ($t in $v.GetVoices()) {{ if ($t.GetDescription() -imatch '{hint_pattern}') {{ $picked = $t; break }} }}; "
        f"if (-not $picked) {{ foreach ($t in $v.GetVoices()) {{ if ($t.GetDescription() -imatch '{fallback_pattern}') {{ $picked = $t; break }} }} }}; "
        "if ($picked) { $v.Voice = $picked }; "
        "$s.Open($env:TTS_OUT, 3); "
        "$v.AudioOutputStream = $s; "
        f"$v.Rate = {profile['sapi_rate']}; "
        "$v.Speak($env:TTS_XML, 8); "
        "$s.Close()"
    )
    env = os.environ.copy()
    env["TTS_OUT"] = out_path
    env["TTS_XML"] = sapi_xml
    try:
        proc = subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", ps_script],
            env=env,
            capture_output=True,
            timeout=15,
            check=False,
        )
        if proc.returncode == 0 and os.path.exists(out_path) and os.path.getsize(out_path) > 256:
            return out_path
    except Exception:
        pass
    return None


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--text", required=True)
    parser.add_argument("--out-base", required=True)
    parser.add_argument("--agent", default="alex-pm")
    parser.add_argument("--gender", default="male", choices=["male", "female"])
    args = parser.parse_args()

    profile = AGENT_PROFILES.get(args.agent, AGENT_PROFILES["alex-pm"]).copy()
    if args.agent not in AGENT_PROFILES:
        profile["gender"] = args.gender

    spoken = clean_speech_text(args.text)
    if not spoken:
        print("EMPTY_TEXT", file=sys.stderr)
        return 2

    backends = (
        ("kokoro-onnx", lambda: try_kokoro_onnx(spoken, args.out_base, profile)),
        ("edge-tts", lambda: try_edge_tts(spoken, args.out_base, profile)),
        ("pyttsx3", lambda: try_pyttsx3(spoken, args.out_base, profile)),
        ("win32-sapi", lambda: try_win32_sapi(spoken, args.out_base, profile)),
        ("gtts", lambda: try_gtts(spoken, args.out_base, profile)),
        ("windows-sapi", lambda: try_windows_sapi_subprocess(spoken, args.out_base, profile)),
    )
    for engine_name, fn in backends:
        result_path = fn()
        if result_path:
            print(f"ENGINE:{engine_name}|{result_path}")
            return 0

    print("NO_TTS_BACKEND", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
