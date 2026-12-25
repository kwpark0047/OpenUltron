"""The six natural Korean voices: the HUD and the server agree on them."""

import re
from pathlib import Path

import pytest
from pydantic import ValidationError

from ultron import ultron_voice
from ultron.server import ultron_brain

FRONTEND = Path(__file__).resolve().parents[1] / "frontend/src/lib/koreanVoices.ts"


def test_three_male_and_three_female_presets():
    ids = sorted(ultron_voice.KOREAN_PRESETS)
    assert ids == ["ko-f1", "ko-f2", "ko-f3", "ko-m1", "ko-m2", "ko-m3"]
    for name, pitch, rate in ultron_voice.KOREAN_PRESETS.values():
        assert name.startswith("ko-KR-") and name.endswith("Neural")
        assert re.fullmatch(r"[+-]\d+Hz", pitch) and re.fullmatch(r"[+-]\d+%", rate)


def test_the_hud_offers_the_same_voices():
    ts = FRONTEND.read_text(encoding="utf-8")
    hud = dict(re.findall(r"id: '(ko-[mf]\d)'.*?edge: '([\w-]+)'", ts))
    assert hud == {k: v[0] for k, v in ultron_voice.KOREAN_PRESETS.items()}


@pytest.mark.parametrize("voice", [None, "ko-m1", "ko-f3"])
def test_speak_accepts_a_korean_voice(voice):
    assert ultron_brain._SpeakRequest(text="안녕하세요", voice=voice).voice == voice


@pytest.mark.parametrize("voice", ["ko-m4", "en-US-GuyNeural", "ko-KR-SunHiNeural"])
def test_speak_refuses_anything_else(voice):
    with pytest.raises(ValidationError):
        ultron_brain._SpeakRequest(text="hi", voice=voice)
