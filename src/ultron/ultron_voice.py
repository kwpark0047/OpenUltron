"""Ultron's voice: a deep Edge neural voice plus a metallic, layered effect.

Used by the desktop app, the HUD (/v1/ultron/speak) and Telegram voice notes.
ponytail: plain numpy/scipy filters (comb + doubling + ring mod), no DSP library.
Tune with ULTRON_VOICE / ULTRON_PITCH / ULTRON_FX (0 = clean, 1 = default, 2 = heavy).
"""

from __future__ import annotations

import asyncio
import io
import os
import re
import threading

import numpy as np

from ultron import languages

VOICE = os.environ.get("ULTRON_VOICE", "en-US-ChristopherNeural")
PITCH = os.environ.get("ULTRON_PITCH", "-12Hz")
RATE = os.environ.get("ULTRON_RATE", "-6%")
# Hindi (Devanagari) read by an English voice comes out mangled: it gets a Hindi voice.
HINDI_VOICE = os.environ.get("ULTRON_HINDI_VOICE", languages.get("hi")["tts_voice"])
# Hindi in Latin letters ("haan sir, koi aur baat") too: the model often writes it that
# way, and the Hindi voice reads it far better (Whisper check: 0.97 vs 0.78 match).
# ponytail: a word list, not a language model; grow it from what Ultron actually says.
_HINGLISH = set(languages.get("hi")["latin_words"])
# Korean (Hangul) gets a Korean voice the same way, unless ULTRON_VOICE is one already.
KOREAN_VOICE = os.environ.get("ULTRON_KOREAN_VOICE", languages.get("ko")["tts_voice"])


def is_hindi(text: str) -> bool:
    """Devanagari, or mostly Hindi words written in Latin letters."""
    if re.search(languages.get("hi")["script"], text):
        return True
    words = re.findall(r"[a-z]+", text.lower())
    hits = sum(w in _HINGLISH for w in words)
    return hits >= 2 and hits >= 0.25 * len(words)


# The six natural Korean voices the HUD offers (male 1-3, female 1-3): Edge voice,
# pitch and pace, read without the metallic effect. Edge has three Korean voices, so
# three presets are the same voices pitched and paced differently. The ids must match
# frontend/src/lib/koreanVoices.ts.
KOREAN_PRESETS: dict[str, tuple[str, str, str]] = {
    "ko-m1": ("ko-KR-InJoonNeural", "+0Hz", "+0%"),
    "ko-m2": ("ko-KR-HyunsuMultilingualNeural", "+0Hz", "+0%"),
    "ko-m3": ("ko-KR-InJoonNeural", "-14Hz", "-8%"),
    "ko-f1": ("ko-KR-SunHiNeural", "+0Hz", "+0%"),
    "ko-f2": ("ko-KR-SunHiNeural", "+18Hz", "+6%"),
    "ko-f3": ("ko-KR-SunHiNeural", "-10Hz", "-6%"),
}


def is_korean(text: str) -> bool:
    """Any Hangul letter: an English voice cannot read it at all."""
    return bool(re.search(languages.get("ko")["script"], text))


def voice_for(text: str, voice: str | None = None) -> str:
    """The voice that can read this text: Hindi and Korean get their own."""
    chosen = voice or VOICE
    if is_hindi(text):
        return HINDI_VOICE
    if is_korean(text) and not chosen.lower().startswith("ko-"):
        return KOREAN_VOICE
    return chosen


def pick(
    text: str, voice: str | None = None, preset: str | None = None
) -> tuple[str, str, str, bool]:
    """(Edge voice, pitch, rate, natural) for this text.

    natural: a KOREAN_PRESETS voice reads Korean text plainly, without the effect;
    anything else keeps the Ultron voice and its pitch."""
    if preset in KOREAN_PRESETS and is_korean(text) and not is_hindi(text):
        name, pitch, rate = KOREAN_PRESETS[preset]
        return name, pitch, rate, True
    return voice_for(text, voice), PITCH, RATE, False


def fx(audio: np.ndarray, sr: int, amount: float | None = None) -> np.ndarray:
    """Metallic resonance + a second, slightly late voice + a faint digital buzz."""
    from scipy.signal import butter, lfilter

    k = float(os.environ.get("ULTRON_FX", "1")) if amount is None else amount
    x = audio.mean(axis=1) if audio.ndim > 1 else audio
    x = x.astype(np.float32)
    if k <= 0:
        return x
    d = int(sr * 0.0085)  # ~118 Hz comb = hollow metal-mask ring
    a = np.zeros(d + 1)
    a[0], a[d] = 1.0, -0.5
    comb = lfilter([1.0], a, x)
    late = np.concatenate([np.zeros(int(sr * 0.021), np.float32), x])[
        : len(x)
    ]  # layered "many voices"
    b, a2 = butter(2, 260 / (sr / 2))
    low = lfilter(b, a2, x)
    t = np.arange(len(x)) / sr
    ring = x * np.sin(2 * np.pi * 46 * t)
    y = x + k * (0.32 * comb + 0.28 * late + 0.55 * low + 0.12 * ring)
    peak = float(np.max(np.abs(y))) or 1.0
    return (y / peak * 0.9).astype(np.float32)


def warm() -> None:
    """Import the voice libraries in the background so the first reply isn't late.

    scipy.signal alone took ~40 s to import on a busy PC, and the HUD waited on
    it before speaking the first sentence after every server start.
    """

    def load() -> None:
        import edge_tts  # noqa: F401
        import scipy.signal  # noqa: F401
        import soundfile  # noqa: F401

    threading.Thread(target=load, name="ultron-voice-warm", daemon=True).start()


def synth(
    text: str, voice: str | None = None, preset: str | None = None
) -> tuple[np.ndarray, int]:
    """Text -> (mono float32 audio with the Ultron effect, sample rate). Needs internet (Edge TTS).

    preset: one of KOREAN_PRESETS, a natural Korean voice with no effect, used for text
    with Korean in it (anything else keeps the Ultron voice).
    """
    import edge_tts
    import soundfile as sf

    name, pitch, rate, natural = pick(text, voice, preset)

    async def grab() -> bytes:
        buf = b""
        async for chunk in edge_tts.Communicate(
            text,
            name,
            rate=rate,
            pitch=pitch,
        ).stream():
            if chunk["type"] == "audio":
                buf += chunk["data"]
        return buf

    data, sr = sf.read(io.BytesIO(asyncio.run(grab())), dtype="float32")
    return fx(data, sr, 0 if natural else None), sr


def wav_bytes(
    audio: np.ndarray, sr: int, fmt: str = "WAV", subtype: str | None = None
) -> bytes:
    import soundfile as sf

    out = io.BytesIO()
    sf.write(out, audio, sr, format=fmt, subtype=subtype)
    return out.getvalue()


if __name__ == "__main__":
    import sys

    sr = 24000
    tone = np.sin(2 * np.pi * 220 * np.arange(sr) / sr).astype(np.float32) * 0.5
    y = fx(tone, sr)
    assert (
        y.shape == tone.shape and np.max(np.abs(y)) <= 0.91 and not np.allclose(y, tone)
    )
    assert np.allclose(fx(tone, sr, 0), tone)
    assert is_hindi("Haan, sir, Vishal sir ne kiya hai. Koi aur baat?")
    assert is_hindi(
        "Aaj Hyderabad mein clear sky hai, temperature 23.7°C aur feels like 24.9°C."
    )
    assert is_hindi("नमस्ते सर")
    assert not is_hindi("It's 12:26 AM. Your latest email is from GitHub.")
    assert not is_hindi("Open my email and read the latest message to me.")
    assert is_korean("안녕하세요") and not is_korean("Hello, sir.")
    assert voice_for("안녕하세요") == KOREAN_VOICE
    print("ultron fx ok")
    if len(sys.argv) > 1:  # python -m ultron.ultron_voice out.wav "text"
        a, r = synth(
            sys.argv[2] if len(sys.argv) > 2 else "I am Ultron. How can I help, sir?"
        )
        open(sys.argv[1], "wb").write(wav_bytes(a, r))
        print("wrote", sys.argv[1])
