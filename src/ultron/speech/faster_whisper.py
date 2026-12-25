"""Faster-Whisper speech-to-text backend (local, CTranslate2-based)."""

from __future__ import annotations

import logging
import os
import tempfile
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional

from ultron.core.registry import SpeechRegistry
from ultron.speech._stubs import Segment, SpeechBackend, TranscriptionResult

try:
    from faster_whisper import WhisperModel
except ImportError:
    WhisperModel = None  # type: ignore[assignment, misc]

try:
    import ctranslate2
except ImportError:
    ctranslate2 = None  # type: ignore[assignment]

logger = logging.getLogger(__name__)

#: Words that identify a CUDA runtime problem in a CTranslate2 exception message.
#: Only these move the session to the CPU: a clip that cannot be decoded fails
#: the same way on either device, and retrying it on the CPU would leave a
#: working GPU unused for the rest of the session.
_CUDA_ERROR_MARKERS = ("cublas", "cudnn", "cuda")

#: Device names that may resolve to a GPU, so a CUDA failure can still fall back.
_GPU_DEVICES = ("auto", "cuda", "gpu")


#: Korean speech gets a bigger model than the default: on the OpenKoASR leaderboard
#: (runs to Oct 2026) large-v3-turbo read Korean at about 9-10% CER, where the small
#: default model is much weaker. ULTRON_KOREAN_STT_MODEL picks another ("" = off).
KOREAN_MODEL = os.environ.get("ULTRON_KOREAN_STT_MODEL", "large-v3-turbo").strip()
#: About how much the Korean model downloads the first time (faster-whisper's
#: large-v3-turbo, mostly model.bin), for the progress shown in the window.
KOREAN_MODEL_BYTES = 1_620_000_000
#: Words Korean speech-to-text tends to miss: the wake word and common app names.
KOREAN_HOTWORDS = (
    "지니야, 울트론, 유튜브, 크롬, 네이버, 카카오톡, 메모장, 계산기, 날씨, 알람, 타이머"
)


def _is_cuda_error(exc: BaseException) -> bool:
    """Whether *exc* is about the CUDA runtime rather than the audio."""
    message = str(exc).lower()
    return any(marker in message for marker in _CUDA_ERROR_MARKERS)


@SpeechRegistry.register("faster-whisper")
class FasterWhisperBackend(SpeechBackend):
    """Local speech-to-text using Faster-Whisper (CTranslate2)."""

    backend_id = "faster-whisper"

    def __init__(
        self,
        model_size: str = "base",
        device: str = "auto",
        compute_type: str = "float16",
    ) -> None:
        self._model_size = model_size
        self._device = device
        self._compute_type = compute_type
        self._model: Optional[WhisperModel] = None
        self._last_error: Optional[str] = None
        # The Korean model loads (and on first use downloads) in the background, so
        # the first Korean sentences are read by the default model instead of waiting.
        self._ko_model: Optional[WhisperModel] = None
        self._ko_state = "missing"  # missing | downloading | ready | error
        self._ko_error = ""
        self._ko_lock = threading.Lock()

    def _resolve_compute_type(self) -> str:
        """Pick a CTranslate2 compute type supported by the configured device."""
        if ctranslate2 is None:
            return self._compute_type

        try:
            supported = set(ctranslate2.get_supported_compute_types(self._device))
        except Exception as exc:
            logger.debug(
                "Could not inspect CTranslate2 compute types for %s: %s",
                self._device,
                exc,
            )
            return self._compute_type

        if self._compute_type in supported:
            return self._compute_type

        preferences = (
            ("int8", "float32", "int8_float32", "int16")
            if self._compute_type == "float16"
            else ("float32", "int8", "int8_float32", "int16")
        )
        fallback = next((value for value in preferences if value in supported), None)
        if fallback is None:
            return self._compute_type

        logger.warning(
            "CTranslate2 compute_type=%r is not supported on device=%r; "
            "using %r instead",
            self._compute_type,
            self._device,
            fallback,
        )
        return fallback

    def _on_gpu(self) -> bool:
        """Whether the configured device may resolve to a GPU."""
        return self._device in _GPU_DEVICES

    def _load_model(
        self, device: str, compute_type: str, name: Optional[str] = None
    ) -> WhisperModel:
        return WhisperModel(
            name or self._model_size,
            device=device,
            compute_type=compute_type,
        )

    # -- the Korean model ---------------------------------------------------------

    def korean_status(self) -> Dict[str, Any]:
        """Where the Korean model stands, for the window's progress line."""
        status: Dict[str, Any] = {"model": KOREAN_MODEL, "state": self._ko_state}
        if not KOREAN_MODEL:
            status["state"] = "off"
        elif self._ko_state == "downloading":
            status["downloaded"] = _cached_bytes(KOREAN_MODEL)
            status["total"] = KOREAN_MODEL_BYTES
        elif self._ko_state == "error":
            status["error"] = self._ko_error
        return status

    def prepare_korean(self) -> Dict[str, Any]:
        """Start loading the Korean model (downloading it the first time) unless it is
        loading or ready. Returns its status at once."""
        with self._ko_lock:
            if (
                KOREAN_MODEL
                and WhisperModel is not None
                and self._ko_state
                in (
                    "missing",
                    "error",
                )
            ):
                self._ko_state, self._ko_error = "downloading", ""
                threading.Thread(
                    target=self._load_korean, daemon=True, name="korean-stt"
                ).start()
        return self.korean_status()

    def _load_korean(self) -> None:
        compute_type = self._resolve_compute_type()
        try:
            try:
                model = self._load_model(self._device, compute_type, KOREAN_MODEL)
            except Exception as exc:
                if not (self._on_gpu() and _is_cuda_error(exc)):
                    raise
                model = self._load_model("cpu", "int8", KOREAN_MODEL)
            self._ko_model, self._ko_state = model, "ready"
            logger.info("Korean speech model %s is ready", KOREAN_MODEL)
        except Exception as exc:  # a failed download keeps the default model working
            logger.warning("Korean speech model %s failed: %s", KOREAN_MODEL, exc)
            self._ko_state, self._ko_error = "error", str(exc)

    def _ensure_model(self) -> WhisperModel:
        """Lazy-load the Whisper model on first use.

        On Windows with an NVIDIA GPU but no CUDA runtime (no ``cublas64_12.dll``),
        CTranslate2 reports a CUDA device yet loading/transcribing fails. Fall back
        to CPU (int8) instead of failing every transcription.
        """
        if self._model is None:
            if WhisperModel is None:
                self._last_error = (
                    "faster-whisper is not installed. "
                    "Install with: uv sync --extra desktop"
                )
                raise ImportError(self._last_error)
            compute_type = self._resolve_compute_type()
            try:
                self._model = self._load_model(self._device, compute_type)
            except Exception as exc:
                if self._on_gpu() and _is_cuda_error(exc):
                    logger.warning(
                        "Faster-Whisper could not load on device=%r (%s); "
                        "falling back to CPU",
                        self._device,
                        exc,
                    )
                    self._device = "cpu"
                    compute_type = self._resolve_compute_type()
                    self._model = self._load_model("cpu", compute_type)
                else:
                    self._last_error = str(exc)
                    raise
        self._last_error = None
        return self._model

    def transcribe(
        self,
        audio: bytes,
        *,
        format: str = "wav",
        language: Optional[str] = None,
    ) -> TranscriptionResult:
        """Transcribe audio bytes using Faster-Whisper."""
        try:
            korean = (language or "").lower().startswith("ko") and bool(KOREAN_MODEL)
            if korean and self._ko_model is None:
                self.prepare_korean()  # meanwhile the default model reads it
            model = (
                self._ko_model
                if korean and self._ko_model is not None
                else self._ensure_model()
            )

            # Write audio to a temp file (faster-whisper needs a file path).
            # delete=False + manual unlink: on Windows an open
            # NamedTemporaryFile holds an exclusive handle, so PyAV's reopen
            # of tmp.name inside model.transcribe() fails with EACCES.
            suffix = f".{format}" if not format.startswith(".") else format
            tmp = tempfile.NamedTemporaryFile(suffix=suffix, delete=False)
            try:
                with tmp:
                    tmp.write(audio)

                kwargs = {}
                if language:
                    kwargs["language"] = language
                hotwords = os.environ.get("ULTRON_STT_HOTWORDS", "").strip()
                if korean:
                    hotwords = ", ".join(w for w in (KOREAN_HOTWORDS, hotwords) if w)
                if hotwords:
                    kwargs["hotwords"] = hotwords  # names Whisper mishears

                try:
                    segments_iter, info = model.transcribe(tmp.name, **kwargs)
                    segments_list = list(segments_iter)
                except Exception as exc:
                    # CUDA libraries often fail at transcribe time, not load time
                    # (e.g. "Library cublas64_12.dll is not found or cannot be
                    # loaded"). An unreadable clip fails on any device, so it must
                    # not cost the session its GPU.
                    if not (self._on_gpu() and _is_cuda_error(exc)):
                        raise
                    logger.warning(
                        "Faster-Whisper failed on device=%r (%s); retrying on CPU",
                        self._device,
                        exc,
                    )
                    self._device = "cpu"
                    self._model = None
                    cpu_model = self._ensure_model()
                    segments_iter, info = cpu_model.transcribe(tmp.name, **kwargs)
                    segments_list = list(segments_iter)
            finally:
                try:
                    os.unlink(tmp.name)
                except OSError as unlink_exc:
                    logger.debug(
                        "Could not remove temp audio file %s: %s",
                        tmp.name,
                        unlink_exc,
                    )
        except Exception as exc:
            self._last_error = str(exc)
            raise

        # Build result
        text = "".join(seg.text for seg in segments_list).strip()
        segments = [
            Segment(
                text=seg.text.strip(),
                start=seg.start,
                end=seg.end,
                confidence=None,
            )
            for seg in segments_list
        ]

        self._last_error = None
        return TranscriptionResult(
            text=text,
            language=getattr(info, "language", None),
            confidence=getattr(info, "language_probability", None),
            duration_seconds=getattr(info, "duration", 0.0),
            segments=segments,
        )

    def health(self) -> bool:
        """Check if model is loaded or loadable."""
        try:
            self._ensure_model()
            return True
        except Exception as exc:
            self._last_error = str(exc)
            logger.debug("Faster-Whisper health check failed: %s", exc)
            return False

    def last_error(self) -> Optional[str]:
        """Return the last model load or transcription error, if any."""
        return self._last_error

    def supported_formats(self) -> List[str]:
        """Supported audio formats (same as ffmpeg/Whisper)."""
        return ["wav", "mp3", "m4a", "ogg", "flac", "webm"]


def _cached_bytes(name: str) -> int:
    """Bytes of `name` already in the Hugging Face cache, finished files and partial
    downloads alike: how far the first download has got."""
    try:
        from faster_whisper.utils import _MODELS
        from huggingface_hub.constants import HF_HUB_CACHE
    except ImportError:
        return 0
    repo = _MODELS.get(name, name)
    folder = Path(HF_HUB_CACHE) / ("models--" + repo.replace("/", "--")) / "blobs"
    try:
        return sum(f.stat().st_size for f in folder.iterdir() if f.is_file())
    except OSError:
        return 0
