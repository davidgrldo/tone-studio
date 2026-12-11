"""Local Demucs inference. Input is already normalized stereo PCM by FFmpeg."""
import argparse
import json
import os
from pathlib import Path
import torch
import soundfile as sf
from demucs.pretrained import get_model
from demucs.apply import apply_model

parser = argparse.ArgumentParser()
parser.add_argument('input', nargs='?')
parser.add_argument('output', nargs='?')
parser.add_argument('--prepare', action='store_true')
args = parser.parse_args()
torch.set_num_threads(min(6, os.cpu_count() or 2))
print(json.dumps({'stage': 'loading', 'message': 'Memuat model Demucs…'}), flush=True)
model = get_model('htdemucs')
model.eval()
if args.prepare:
    print(json.dumps({'stage': 'ready', 'model': 'htdemucs'}), flush=True)
    raise SystemExit(0)
audio, rate = sf.read(args.input, dtype='float32', always_2d=True)
if rate != 44100 or audio.shape[1] != 2:
    raise ValueError('Expected 44.1 kHz stereo PCM')
wave = torch.from_numpy(audio.T.copy())
reference = wave.mean(0)
mean, std = reference.mean(), reference.std()
if std < 1e-7:
    sources = torch.zeros((4, *wave.shape))
else:
    normalized = (wave - mean) / std
    print(json.dumps({'stage': 'separating', 'message': 'Memisahkan vokal dan instrumen…'}), flush=True)
    with torch.no_grad():
        sources = apply_model(model, normalized[None], device='cpu', shifts=0,
                              split=True, overlap=0.25, progress=True, num_workers=0)[0]
    sources = sources * std + mean / len(model.sources)
vocals = sources[model.sources.index('vocals')]
instrumental = sum(source for name, source in zip(model.sources, sources) if name != 'vocals')
output = Path(args.output)
output.mkdir(parents=True, exist_ok=True)
print(json.dumps({'stage': 'saving', 'message': 'Menyimpan hasil WAV…'}), flush=True)
for name, data in [('vocals', vocals), ('instrumental', instrumental)]:
    sf.write(output / f'{name}.wav', data.T.numpy().clip(-1, 1), rate, subtype='PCM_24')
print(json.dumps({'stage': 'complete', 'duration': len(audio) / rate}), flush=True)
