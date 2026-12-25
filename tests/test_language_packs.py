"""Language packs hold the words and voices: moving them out changed no behaviour."""

import re

import pytest

from ultron import languages, ultron_voice
from ultron.server import assistant_tools, ultron_brain


def test_english_loads_first_then_the_others_in_order():
    assert list(languages.packs()) == ["en", "hi", "ko"]
    assert all(p["checked_by"] for p in languages.packs().values())


def test_the_confirmation_pattern_is_the_old_one_plus_korean():
    ko = languages.get("ko")
    old = (
        r"^\s*(yes|yeah|yep|yup|ok(ay)?|sure|send( it| now)?|go ahead|"
        r"confirm(ed)?|do it|"
        r"haan?|ha|ji|bhej( do|o)?|haan bhej( do)?|" + ko["yes"] + r")\b[\s.!,]*"
        r"((please|sir|ultron|울트론)[\s.!,]*){0,2}$"
    )
    assert ultron_brain._YES.pattern == old
    assert (
        ultron_brain._NO.pattern
        == r"^\s*(no|nope|nah|cancel|stop|don'?t|mat|nahi|rehne do|" + ko["no"] + r")\b"
    )
    assert (
        ultron_brain._YES_AND.pattern
        == r"^\s*(yes|yeah|yep|ok(ay)?|sure|go ahead|haan?|"
        + ko["yes_and"]
        + r")\b[\s,.!]*(.*)$"
    )


@pytest.mark.parametrize(
    "said", ["yes", "Yes, please, Ultron", "haan bhej do", "ji", "go ahead sir"]
)
def test_yes_phrases_still_approve(said):
    assert ultron_brain._YES.match(said)


@pytest.mark.parametrize(
    "said", ["네", "네, 울트론", "보내줘", "해주세요", "진행해", "확인"]
)
def test_korean_yes_phrases_approve(said):
    assert ultron_brain._YES.match(said)


@pytest.mark.parametrize(
    "said",
    [
        "ok what will that do",
        "open notepad",
        "nahi",
        "아니요",
        "네 그런데 취소",
        "메모장 열어",
    ],
)
def test_other_phrases_do_not_approve(said):
    assert not ultron_brain._YES.match(said)


def test_remember_forget_remind_words_are_unchanged():
    for kind, said in [
        ("remember", "please remember my plate"),
        ("remember", "yaad rakh lo"),
        ("forget", "forget the code"),
        ("forget", "bhool jao"),
        ("remind", "remind me at five"),
        ("remind", "yaad dila dena"),
    ]:
        assert re.search(rf"\b({languages.phrases(kind)})\b", said, re.I), said
    assert not re.search(rf"\b({languages.phrases('forget')})\b", "open my mail")
    assert assistant_tools.languages is languages


@pytest.mark.parametrize("said", ["아니요", "아뇨", "취소해줘", "하지 마", "그만해"])
def test_korean_no_phrases_refuse(said):
    assert ultron_brain._NO.match(said)
    assert not ultron_brain._YES.match(said)


def test_korean_no_does_not_catch_other_words():
    assert not ultron_brain._NO.match("아니면 메일 열어 줘")


@pytest.mark.parametrize(
    "kind, said",
    [
        ("remember", "내 주차 위치 기억해줘"),
        ("remember", "이거 잊지 마"),
        ("forget", "그 코드 잊어버려"),
        ("forget", "그 메모 지워줘"),
        ("remind", "7시에 엄마한테 전화하라고 알려줘"),
        ("remind", "5분 뒤에 알람 맞춰줘"),
    ],
)
def test_korean_remember_forget_remind_words(kind, said):
    assert re.search(rf"\b({languages.phrases(kind)})\b", said, re.I), said


def test_korean_forget_word_is_not_in_an_ordinary_request():
    assert not re.search(rf"\b({languages.phrases('forget')})\b", "메일 열어 줘")


def test_korean_text_gets_the_korean_voice():
    assert ultron_voice.KOREAN_VOICE == "ko-KR-InJoonNeural"
    assert ultron_voice.is_korean("안녕하세요, 주인님")
    assert not ultron_voice.is_korean("Open my email.")
    assert ultron_voice.voice_for("안녕하세요") == "ko-KR-InJoonNeural"
    assert (
        ultron_voice.voice_for("안녕하세요", "ko-KR-SunHiNeural") == "ko-KR-SunHiNeural"
    )
    assert ultron_voice.voice_for("Hello, sir.") == ultron_voice.VOICE
    assert ultron_voice.voice_for("नमस्ते सर") == ultron_voice.HINDI_VOICE


def test_the_hindi_voice_and_detection_come_from_the_pack():
    assert ultron_voice.HINDI_VOICE == "hi-IN-MadhurNeural"
    assert ultron_voice.is_hindi("नमस्ते सर")
    assert ultron_voice.is_hindi("Haan, sir, Vishal sir ne kiya hai. Koi aur baat?")
    assert not ultron_voice.is_hindi("Open my email and read the latest message.")


@pytest.mark.parametrize(
    "tool, args, refusal",
    [
        ("forget", {"fact": "x"}, "Only forget things when the user asks."),
        ("set_reminder", {"text": "x"}, "Only set reminders the user asked for."),
    ],
)
def test_the_tools_check_the_words_from_the_packs(tool, args, refusal):
    assert assistant_tools.run(tool, args, said="open my mail") == refusal


def test_korean_phrases_add_no_capturing_groups():
    # _YES_AND reads its own groups by number, so a pack's "(요)?" would shift them.
    ko = languages.get("ko")
    for kind in ("yes", "yes_and", "no", "remember", "forget", "remind"):
        assert re.compile(ko[kind]).groups == 0, kind
