"""A server that stops while the app runs is started again (no window stuck on 502s)."""

from __future__ import annotations

import types

import pytest

from tests.clock_fakes import own_clock

ultron_desktop = pytest.importorskip("ultron.ultron_desktop")


def _app(checks):
    """A stand-in UltronApp that stops after the given port checks have been used."""
    app = types.SimpleNamespace(done=False, states=[], notes=[])
    app.set_state = app.states.append
    app.notify = app.notes.append

    def port_open(port):
        if not checks:
            app.done = True
            return True
        return checks.pop(0)

    return app, port_open


def _run(monkeypatch, checks, back=True):
    app, port_open = _app(checks)
    started = []

    def ensure():
        started.append(1)
        if back:
            checks[:0] = [True]  # the next check finds it up
        return []

    monkeypatch.setattr(ultron_desktop, "_port_open", port_open)
    monkeypatch.setattr(ultron_desktop, "ensure_services", ensure)
    own_clock(monkeypatch, ultron_desktop, sleep=lambda s: None)
    monkeypatch.setattr(ultron_desktop, "API", "http://127.0.0.1:8000")
    ultron_desktop.UltronApp._keep_server(app)
    return app, started


def test_a_stopped_server_is_started_again(monkeypatch):
    app, started = _run(monkeypatch, [True, False, False, False])
    assert started == [1]
    assert app.states == ["starting", "idle"]


def test_one_missed_check_is_a_blip(monkeypatch):
    _, started = _run(monkeypatch, [True, False, True, False, False, True])
    assert started == []


def test_a_server_that_keeps_stopping_is_given_up(monkeypatch):
    app, started = _run(monkeypatch, [False] * 30, back=False)
    assert len(started) == ultron_desktop.KEEPER_MAX_RESTARTS
    assert app.states[-1] == "failed"
    assert app.notes and "keeps stopping" in app.notes[-1]
