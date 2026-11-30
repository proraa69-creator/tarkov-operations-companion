"""
The notification sounds of the Windows admin app (admin-app/win/sounds), made here from sine waves: Raid OS's own,
no recording of anyone's (owner, 01.12.2026: «звуки как на маке» — in the spirit of a Mac's short glass and pop sounds,
not copies of Apple's files).

    python scripts/win/make-admin-sounds.py

  chime.wav — a payment: two bright bell notes going up.
  glass.wav — a report, a new account: one struck glass, a long clear ring.
  pop.wav   — a chat message: a soft bubble pop with a small tick on top.
"""
import math
import struct
import wave
from pathlib import Path

RATE = 44_100
OUT = Path(__file__).resolve().parents[2] / 'admin-app' / 'win' / 'sounds'


def silence(seconds):
    return [0.0] * int(RATE * seconds)


def bell(freq, seconds, partials, attack=0.002):
    """A struck bell or glass: inharmonic partials (ratio, level, decay per second), each dying away on its own."""
    out = []
    for n in range(int(RATE * seconds)):
        t = n / RATE
        rise = min(1.0, t / attack)
        value = 0.0
        for ratio, level, decay in partials:
            value += level * math.exp(-decay * t) * math.sin(2 * math.pi * freq * ratio * t)
        out.append(rise * value)
    return out


def mix(*tracks):
    """(offset in seconds, samples, gain) laid over one another."""
    length = max(int(offset * RATE) + len(samples) for offset, samples, _ in tracks)
    out = [0.0] * length
    for offset, samples, gain in tracks:
        start = int(offset * RATE)
        for i, value in enumerate(samples):
            out[start + i] += value * gain
    return out


def finish(samples, peak=0.7, fade=0.04):
    """Loud enough and no click at the end."""
    top = max(abs(v) for v in samples) or 1.0
    count = int(RATE * fade)
    out = []
    for i, value in enumerate(samples):
        gain = peak / top
        left = len(samples) - i
        if left < count:
            gain *= left / count
        out.append(value * gain)
    return out


def save(name, samples):
    OUT.mkdir(parents=True, exist_ok=True)
    with wave.open(str(OUT / f'{name}.wav'), 'wb') as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(RATE)
        file.writeframes(b''.join(struct.pack('<h', int(max(-1.0, min(1.0, v)) * 32767)) for v in samples))


# A struck glass: a bright fundamental with a faint beat (two close partials), the upper ones dying fast.
GLASS = [(1.0, 1.0, 4.2), (1.0035, 0.55, 4.6), (2.32, 0.32, 9.0), (4.25, 0.16, 16.0), (6.63, 0.07, 26.0)]
glass = bell(1661.2, 1.35, GLASS)  # G#6

# Two bell notes going up (E6 → B6), the second a little louder: something good arrived.
NOTE = [(1.0, 1.0, 5.5), (2.0, 0.22, 9.0), (3.01, 0.12, 14.0), (5.4, 0.05, 24.0)]
chime = mix((0.0, bell(1318.5, 0.9, NOTE), 0.75), (0.11, bell(1975.5, 1.1, NOTE), 1.0))


def pop(seconds=0.16):
    """A bubble: a sine whose pitch falls quickly, with a fast decay."""
    out = []
    phase = 0.0
    for n in range(int(RATE * seconds)):
        t = n / RATE
        freq = 420 + 680 * math.exp(-t / 0.018)
        phase += 2 * math.pi * freq / RATE
        out.append(min(1.0, t / 0.0015) * math.exp(-t / 0.035) * math.sin(phase))
    return out


tick = bell(2793.0, 0.18, [(1.0, 1.0, 38.0), (2.71, 0.25, 70.0)], attack=0.001)  # F7
bubble = mix((0.0, pop(), 1.0), (0.012, tick, 0.32))

save('glass', finish(glass, peak=0.62))
save('chime', finish(chime, peak=0.62))
save('pop', finish(bubble, peak=0.7, fade=0.02))
print('written to', OUT)
