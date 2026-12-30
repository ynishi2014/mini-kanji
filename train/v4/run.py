"""Train the version 4 glyph network from train/ or pack an existing QAT checkpoint."""
import argparse
import gc
import hashlib
import json
import os
from pathlib import Path

CONFIG = json.loads(Path(__file__).with_name('config.json').read_text())
ARCH = dict(w=[16, 32, 64, 128], depth=[1, 2, 3, 2], emb=80, kernel=[5, 5, 5, 3])


def train_both(smoke):
    for name in ('KANA', 'OMNI', 'SOURCE_FONT', 'SOURCE_DIGITS', 'SOURCE_STROKES',
                 'SOURCE_OMNI', 'SOURCE_OMNID', 'SOURCE_LATIN'):
        os.environ.pop(name, None)
    os.environ.update(CONFIG['settings'])
    import torch
    from train_model import train

    Path('runs').mkdir(exist_ok=True)
    name = 'smoke-v4' if smoke else 'v4'
    first = Path('runs') / (name + '.pt')
    second = first.with_name(name + '-qat.pt')
    if first.exists() or second.exists():
        raise FileExistsError('Move existing ' + name + ' checkpoints before training again')
    steps = 100 if smoke else 16000
    params = dict(net=json.dumps(ARCH), b=768, wd=0.02, ema=0.999, plan=CONFIG['recipe'])
    train(name, steps, seed=41, lr=0.008, ls=0.035, drop=0.04, **params)
    gc.collect()
    torch.cuda.empty_cache()
    train(name + '-qat', steps, init=str(first), seed=527, bits=4,
          lr=0.0018, ls=0.012, drop=0.03, **params)
    return second


def pack(checkpoint, out):
    from export import read_checkpoint, correct
    from quant import pack as quantize

    model, state = read_checkpoint(checkpoint)
    if state['opt']['bits'] != 4 or state['steps'] != state['target_steps']:
        raise ValueError('A completed 4-bit checkpoint is required')
    chars = state['classes']
    if hashlib.sha256(chars.encode()).hexdigest() != CONFIG['alphabet']:
        raise ValueError('Calibration requires the original class order')
    correct(model, chars, CONFIG['temperature'], CONFIG['adjust'], CONFIG['class_bias'])
    print(out, quantize(model, 4, chars, str(out)), 'bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--smoke', action='store_true', help='100 steps per stage for testing only')
    mode.add_argument('--checkpoint', type=Path, help='skip training and pack an existing model')
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    if args.out.exists():
        parser.error('choose a new output file')
    pack(args.checkpoint or train_both(args.smoke), args.out)
