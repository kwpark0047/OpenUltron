"""Gemini Live: one-use keys within a daily allowance, and what ends a conversation."""

from __future__ import annotations

from datetime import date, datetime, timezone

import httpx
import pytest

from ultron.server import live_voice as lv


@pytest.fixture(autouse=True)
def _home(tmp_path, monkeypatch):
    monkeypatch.setattr(lv, "_settings_file", lambda: tmp_path / "live_voice.json")
    monkeypatch.setattr(lv, "_OPEN", {})
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")


class _Resp:
    def __init__(self, data, status=200):
        self._data, self.status_code = data, status

    def json(self):
        return self._data

    def raise_for_status(self):
        if self.status_code >= 400:
            req = httpx.Request("POST", lv.TOKEN_URL)
            raise httpx.HTTPStatusError(
                "bad",
                request=req,
                response=httpx.Response(self.status_code, request=req),
            )


def test_a_key_carries_the_locked_setup(monkeypatch):
    sent = {}

    def post(url, headers, json, timeout):
        sent.update(url=url, headers=headers, body=json)
        return _Resp({"name": "auth_tokens/abc"})

    monkeypatch.setattr(lv.httpx, "post", post)
    out = lv.start("ko-KR")
    assert out["token"] == "auth_tokens/abc" and out["ws_url"] == lv.LIVE_WS_URL
    body = sent["body"]
    assert body["uses"] == 1 and body["bidiGenerateContentSetup"] == out["setup"]
    assert sent["headers"]["x-goog-api-key"] == "test-key"
    setup = out["setup"]
    assert setup["tools"][0]["functionDeclarations"][0]["name"] == "ultron_do"
    assert "ultron_do" in setup["systemInstruction"]["parts"][0]["text"]
    assert "한국어" in setup["systemInstruction"]["parts"][0]["text"]
    assert out["left_seconds"] == 600  # 10 minutes a day by default


def test_no_key_and_no_time_left_say_so(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY")
    monkeypatch.setattr("ultron.server.cloud_router._load_keys", lambda: {})
    with pytest.raises(lv.LiveUnavailable) as e:
        lv.start("ko-KR")
    assert e.value.code == "no_key"
    monkeypatch.setenv("GEMINI_API_KEY", "k")
    lv.set_daily_minutes(1)
    lv._add_used(55)
    with pytest.raises(lv.LiveUnavailable) as e:
        lv.start("ko-KR")
    assert e.value.code == "quota"


def test_google_refusing_the_key_is_a_fallback_not_a_crash(monkeypatch):
    monkeypatch.setattr(lv.httpx, "post", lambda *a, **k: _Resp({}, 403))
    with pytest.raises(lv.LiveUnavailable) as e:
        lv.start(None)
    assert e.value.code == "auth" and "403" in e.value.message


def test_ending_counts_no_more_than_ran(monkeypatch):
    monkeypatch.setattr(lv.httpx, "post", lambda *a, **k: _Resp({"name": "t"}))
    sid = lv.start("ko-KR")["session_id"]
    st = lv.end(sid, 9999)  # the window can't claim more than ran
    assert st["used_seconds"] <= 6
    assert lv.end(sid, 100)["used_seconds"] == st["used_seconds"]  # counted once


def test_usage_starts_again_each_day():
    lv._add_used(120, today=date(2026, 12, 24))
    assert lv.used_today(date(2026, 12, 24)) == 120
    assert lv.used_today(date(2026, 12, 25)) == 0


def test_token_request_times():
    now = datetime(2026, 12, 25, 9, 0, tzinfo=timezone.utc)
    req = lv.token_request({"model": "m"}, now)
    assert req["newSessionExpireTime"] == "2026-12-25T09:01:00Z"
    assert req["expireTime"] == "2026-12-25T09:15:00Z"


@pytest.mark.parametrize(
    ("status", "code"),
    [
        (403, "auth"),
        (401, "auth"),
        (400, "model"),
        (429, "google_quota"),
        (503, "google_busy"),
    ],
)
def test_check_says_what_went_wrong(monkeypatch, status, code):
    monkeypatch.setattr(lv.httpx, "post", lambda *a, **k: _Resp({}, status))
    assert lv.check() == {"ok": False, "code": code, "status": status}


def test_check_counts_no_time(monkeypatch):
    monkeypatch.setattr(lv.httpx, "post", lambda *a, **k: _Resp({"name": "t"}))
    assert lv.check()["ok"] is True
    assert lv.used_today() == 0 and not lv._OPEN


def test_check_without_a_key_or_network(monkeypatch):
    def boom(*a, **k):
        raise httpx.ConnectError("down")

    monkeypatch.setattr(lv.httpx, "post", boom)
    assert lv.check() == {"ok": False, "code": "network"}
    monkeypatch.delenv("GEMINI_API_KEY")
    monkeypatch.setattr("ultron.server.cloud_router._load_keys", lambda: {})
    assert lv.check() == {"ok": False, "code": "no_key"}
