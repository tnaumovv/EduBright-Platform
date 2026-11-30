"""Render one Mandarin word with the local Baker Matcha model."""
import sys
import wave

import numpy as np
from pathlib import Path

import sherpa_onnx

assets = Path(".data/voice")
model_dir = assets / "matcha-icefall-zh-baker"
matcha = sherpa_onnx.OfflineTtsMatchaModelConfig(
    acoustic_model=str(model_dir / "model-steps-3.onnx"),
    vocoder=str(assets / "vocos-22khz-univ.onnx"),
    lexicon=str(model_dir / "lexicon.txt"),
    tokens=str(model_dir / "tokens.txt"),
    dict_dir=str(model_dir / "dict"),
)
model = sherpa_onnx.OfflineTtsModelConfig(matcha=matcha, num_threads=2)
voice = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=model))
audio = voice.generate(sys.argv[1], speed=0.96)
if not len(audio.samples):
    raise SystemExit("Could not render speech")
with wave.open(sys.argv[2], "wb") as output:
    output.setparams((1, 2, audio.sample_rate, 0, "NONE", ""))
    output.writeframes((np.clip(audio.samples, -1, 1) * 32767).astype("<i2").tobytes())
