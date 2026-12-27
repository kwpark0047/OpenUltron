"""The humanoid look is the 3D fairy now.

English and Korean requests switch it, and the reply is in the speaker's language.
"""

import pytest

from ultron.server import sentinel_mode, ultron_brain


@pytest.fixture
def looks(monkeypatch, tmp_path):
    monkeypatch.setattr(sentinel_mode, "_FILE", tmp_path / "ultron-look.json")
    return sentinel_mode


@pytest.mark.parametrize(
    "said, look, reply",
    [
        ("change to the fairy", "humanoid", "Switching to my fairy form."),
        ("fairy mode", "humanoid", "Switching to my fairy form."),
        ("back to the orb", "orb", "Back to the orb."),
        ("요정으로 바꿔줘", "humanoid", "요정 모습으로 바꿀게요."),
        ("요정 모드", "humanoid", "요정 모습으로 바꿀게요."),
        ("휴머노이드로 바꿔", "humanoid", "요정 모습으로 바꿀게요."),
        ("오브로 돌아가", "orb", "오브 모습으로 돌아갈게요."),
        ("요정 꺼줘", "orb", "오브 모습으로 돌아갈게요."),
        ("오브에서 요정으로 바꿔 줘", "humanoid", "요정 모습으로 바꿀게요."),
        ("요정에서 오브로 바꿔", "orb", "오브 모습으로 돌아갈게요."),
    ],
)
def test_short_requests_switch_the_look_at_once(looks, said, look, reply):
    assert ultron_brain._instant("f", said) == reply
    assert looks.look() == look


@pytest.mark.parametrize(
    "said", ["요정이 뭐야?", "요정 이야기 찾아줘", "오브젝트 보여줘", "what is a fairy"]
)
def test_questions_about_it_go_to_the_model(looks, said):
    assert ultron_brain._instant("f", said) is None
    assert looks.look() == "orb"
