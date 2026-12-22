# Lesson 22: Wave & noise

Lessons 20 and 21 power the APU, mix `NR50` and `NR51`, and run the square channels. This lesson adds CH3 and CH4. CH3 plays 32 four-bit samples from wave RAM at `0xFF30–0xFF3F`. CH4 clocks a linear-feedback shift register. Its sample is high when the low bit of that register is 0.

Pan Docs: https://gbdev.io/pandocs/Audio_Registers.html

## Wave RAM

CH3 keeps `waveRam`, 16 bytes. A powered APU stores `write(addr, value)` at `waveRam[addr - 0xFF30]` for `0xFF30–0xFF3F`. `read` of those addresses returns that byte. `write` returns before any register store while `NR52` bit 7 is clear, so a wave-RAM write in that state leaves the array as it was. Turning the APU off writes `0` through `0xFF10–0xFF25` and leaves these 16 bytes in place.

Every read returns the stored byte, including while CH3 is running. On hardware, a read during playback returns the byte the channel is currently shifting out. This course returns `waveRam[addr - 0xFF30]`.

The 16 bytes are 32 nibbles. `position` is the nibble index, 0 through 31. An even position takes the high nibble. An odd position takes the low nibble.

| Byte address | `0xFF30` | `0xFF31` | … | `0xFF3F` |
| --- | --- | --- | --- | --- |
| High nibble, `position` | 0 | 2 | … | 30 |
| Low nibble, `position` | 1 | 3 | … | 31 |

## CH3

CH3 uses the same `LengthCounter` as the squares. `length.length` is the count. `length.enabled` is the length-enable flag. `length.active()` is true when the flag is clear or the count is still above 0. The nibble is the amplitude, on the same 0–15 scale as a square channel's envelope volume.

| Register | Address | Bits | Effect |
| --- | --- | --- | --- |
| `NR30` | `0xFF1A` | 7 | `dacEnabled`. Clearing the bit clears `enabled`. |
| `NR31` | `0xFF1B` | 7–0 | `length.length = 256 - value` |
| `NR32` | `0xFF1C` | 6–5 | `volumeCode = (value >> 5) & 3` |
| `NR33` | `0xFF1D` | 7–0 | Frequency bits 7–0 |
| `NR34` | `0xFF1E` | 7 | Trigger |
| `NR34` | `0xFF1E` | 6 | `length.enabled` |
| `NR34` | `0xFF1E` | 2–0 | Frequency bits 10–8 |

Frequency is 11 bits. `NR33` replaces bits 7–0. `NR34` bits 2–0 replace bits 10–8:

```text
freq = (freq & 0x700) | nr33
freq = (freq & 0xFF) | ((nr34 & 0x07) << 8)
```

`NR32` codes 0, 1, 2, and 3 are mute, 100%, 50%, and 25%. Code `0x20` is bits 6–5 equal to 1, so `volumeCode` is 1 and the shift is 0. Code `0x00` stores `volumeCode` 0.

A trigger is `NR34` bit 7. The DAC write has to land first: trigger copies `dacEnabled` into `enabled`.

```text
length.enabled = nr34 bit 6
if nr34 bit 7:
  enabled = dacEnabled
  if length.length == 0:
    length.length = 256
  position = 0
  freqTimer = (2048 - freq) * 2
```

A length count of 0 reloads to 256. Any other count is kept. The extra length clock a DMG applies when a trigger finds the counter already running stays out of this lesson.

`step` returns at once while `enabled` is clear. Otherwise it counts `freqTimer` down with the same loop the square channels use. A timer of 0 still consumes one cycle, then the period reloads. Each expiry advances one nibble and wraps at 32:

```text
if not enabled:
  return
while cycles remain:
  if freqTimer <= cycles:
    cycles -= max(freqTimer, 1)
    freqTimer = (2048 - freq) * 2
    position = (position + 1) & 31
  else:
    freqTimer -= cycles
    cycles = 0
```

The period is `(2048 - freq) * 2` T-cycles. Square channels use a factor of 4. Frequency 0, which is what an unwritten `NR33` leaves behind, has period 4096.

`sample` returns 0 when the channel is off, the DAC is off, the length counter is inactive, or `volumeCode` is 0. Otherwise it shifts the current nibble right by `volumeCode - 1`:

```text
if not enabled or not dacEnabled or not length.active():
  return 0
if volumeCode == 0:
  return 0
byte = waveRam[position >> 1]
nibble = (position & 1) ? (byte & 0x0F) : (byte >> 4)
return nibble >> (volumeCode - 1)
```

Volume code 0 is silent while `enabled` can stay true. `NR52` bit 2 follows `enabled`, so the bit stays set through a mute.

## CH4

CH4 reuses `LengthCounter` and `Envelope`. The length count is the same 64-step counter the square channels use. The envelope is the `NR42` byte: bits 7–4 are the initial volume, bit 3 set means the volume increases, and bits 2–0 are the period. A period of 0 holds the volume. `dacEnabled` is true when `(value & 0xF8) !== 0`. Clearing those bits clears `enabled`.

| Register | Address | Bits | Effect |
| --- | --- | --- | --- |
| `NR41` | `0xFF20` | 5–0 | `length.length = 64 - (value & 0x3F)` |
| `NR42` | `0xFF21` | 7–4 | Initial envelope volume |
| `NR42` | `0xFF21` | 3 | Envelope direction. Set means increase. |
| `NR42` | `0xFF21` | 2–0 | Envelope period |
| `NR42` | `0xFF21` | 7–3 | DAC on when any of these bits is set |
| `NR43` | `0xFF22` | 7–4 | `clockShift` |
| `NR43` | `0xFF22` | 3 | `wide` |
| `NR43` | `0xFF22` | 2–0 | `divisorCode` |
| `NR44` | `0xFF23` | 7 | Trigger |
| `NR44` | `0xFF23` | 6 | `length.enabled` |

The noise period is `NOISE_DIV[divisorCode] << clockShift`.

```text
NOISE_DIV = [8, 16, 32, 48, 64, 80, 96, 112]
```

| `divisorCode` | Divisor |
| --- | --- |
| 0 | 8 |
| 1 | 16 |
| 2 | 32 |
| 3 | 48 |
| 4 | 64 |
| 5 | 80 |
| 6 | 96 |
| 7 | 112 |

`0x00` in `NR43` is shift 0, `wide` clear, divisor 0, so the period is 8. `0x08` is the same period with `wide` set.

Trigger is `NR44` bit 7. It copies `dacEnabled` into `enabled`, reloads a zero length to 64, resets the shift register, reloads the envelope volume, and loads the timer. `envelope.volume` becomes `envelope.initial`. `envelope.timer` stays on the value `NR42` stored, including 0.

```text
length.enabled = nr44 bit 6
if nr44 bit 7:
  enabled = dacEnabled
  if length.length == 0:
    length.length = 64
  lfsr = 0x7FFF
  envelope.volume = envelope.initial
  timer = NOISE_DIV[divisorCode] << clockShift
```

`step` returns at once while `enabled` is clear. When the timer expires it reloads the period and clocks the LFSR once. The feedback bit is the xor of bit 0 and bit 1. That bit is written to bit 14. When `wide` is set, the same xor is written to bit 6 as well:

```text
if not enabled:
  return
while cycles remain:
  if timer <= cycles:
    cycles -= max(timer, 1)
    timer = NOISE_DIV[divisorCode] << clockShift
    xor = (lfsr & 1) ^ ((lfsr >> 1) & 1)
    lfsr = (lfsr >> 1) | (xor << 14)
    if wide:
      lfsr = (lfsr & ~0x40) | (xor << 6)
  else:
    timer -= cycles
    cycles = 0
```

```mermaid
flowchart TD
  expire["timer expires"] --> xor["xor bit 0 with bit 1"]
  xor --> shift["shift right, write xor to bit 14"]
  shift --> wide{"wide set"}
  wide -->|yes| bit6["write xor to bit 6"]
  wide -->|no| out["sample reads bit 0"]
  bit6 --> out
```

`sample` returns 0 when the channel is off, the DAC is off, or the length counter is inactive. The output is high when the low bit of the LFSR is 0. A set low bit returns 0. A clear low bit returns `envelope.volume`:

```text
if not enabled or not dacEnabled or not length.active():
  return 0
return (lfsr & 1) ? 0 : envelope.volume
```

`0x7FFF` loads with bit 0 set, so the samples taken before the first clocks that clear bit 0 are 0. The register keeps moving on every period, and later samples carry the envelope volume.

## Wiring

`advance` calls `ch3.step` and `ch4.step` beside the square channels. The frame sequencer clocks both length counters on steps 0, 2, 4, and 6, and clears `enabled` when `length.active()` is false. Step 7 clocks the CH4 envelope. CH3's amplitude is the wave nibble, so step 7 leaves CH3 as it is.

`mixSample` already sums four slots. Slot 2 is `ch3.sample()` and slot 3 is `ch4.sample()`. `NR51` bit `i` adds slot `i` to the right. Bit `i + 4` adds it to the left. `NR50` `0x77` scales each side by 8, then the mix divides by 480.

`read(0xFF26)` keeps the lesson 20 byte: bit 7 is power, bits 6–4 are set (`| 0x70`), bit 0 is CH1, and bit 1 is CH2. Bit 2 (`0x04`) is `ch3.enabled`. Bit 3 (`0x08`) is `ch4.enabled`.

`step(4096)` on a fresh `Apu` stays under the 8192-cycle frame period, so length and the envelope stay on the values the trigger stored. The trigger bytes store length enable clear, so a later `length.clock` leaves the count unchanged and `enabled` stays set.

## The tests

Each test builds a fresh `Apu`. `drainSamples` copies `leftBuffer` and `rightBuffer` and then clears both buffers. Energy is `reduce((a, b) => a + Math.abs(b), 0)` on a returned array. The `NR52` expect runs first. `drainSamples` runs after that expect, and the energy expect uses the arrays it returned. `step` appends one stereo frame each `4194304 / 44100` T-cycles, so `step(4096)` fills both buffers. The audible tests sum the left array and accept a sum above 0. The mute test sums the left array and the right array and accepts 0 on each. Any LFSR sequence that still reaches the mixer satisfies the width test.

`writes wave RAM` writes `0x80` to `0xFF26`, writes `0xAB` to `0xFF30`, and expects `read(0xFF30)` to be `0xAB`.

`triggers noise channel` writes `0x80` to `0xFF26`, `0x77` to `0xFF24`, `0xFF` to `0xFF25`, `0xF0` to `0xFF21`, `0x00` to `0xFF22`, and `0x80` to `0xFF23`, then calls `step(4096)`. `read(0xFF26) & 0x08` is `0x08`. Left energy from `drainSamples` is greater than 0. `0xF0` turns the DAC on at envelope volume 15. `0x00` selects divisor 8 and shift 0, so the timer period is 8. `0x80` triggers with length enable clear. The length count was 0, so the trigger loads 64 and sets `lfsr` to `0x7FFF`. `NR51` `0xFF` routes CH4 to the left through bit 7. Once bit 0 of the LFSR is clear, `sample` returns 15 and the left buffer gains energy.

`plays CH3 from wave RAM` writes `0x80` to `0xFF26`, `0x77` to `0xFF24`, `0xFF` to `0xFF25`, `0xFF` to `0xFF30`, `0x80` to `0xFF1A`, `0x20` to `0xFF1C`, and `0x80` to `0xFF1E`, then calls `step(4096)`. `read(0xFF26) & 0x04` is `0x04`. Left energy from `drainSamples` is greater than 0. `0x80` on `NR30` turns the DAC on. `0x20` stores volume code 1. `0x80` on `NR34` triggers with frequency bits 10–8 clear, and `NR33` stays 0, so `freq` is 0 and `freqTimer` is 4096. The length count was 0, so the trigger loads 256 and sets `position` to 0. `0xFF` at `waveRam[0]` is nibble 15 for position 0 and nibble 15 for position 1. Volume code 1 returns that nibble. `step(4096)` expires the timer once, after samples have already been taken at position 0. `NR51` bit 6 routes CH3 to the left.

`mutes CH3 when the volume code is 0` writes `0x80` to `0xFF26`, `0x77` to `0xFF24`, `0xFF` to `0xFF25`, `0xFF` to `0xFF30`, `0x80` to `0xFF1A`, `0x00` to `0xFF1C`, and `0x80` to `0xFF1E`, then calls `step(4096)`. `read(0xFF26) & 0x04` is `0x04`. Left energy is 0 and right energy is 0. Volume code 0 makes `sample` return 0. The trigger still sets `enabled` from the DAC, so bit 2 stays set.

`accepts the noise width bit` writes `0x80` to `0xFF26`, `0x77` to `0xFF24`, `0xFF` to `0xFF25`, `0xF0` to `0xFF21`, `0x08` to `0xFF22`, and `0x80` to `0xFF23`, then calls `step(4096)`. `read(0xFF26) & 0x08` is `0x08`. Left energy is greater than 0. `0x08` keeps divisor 0 and shift 0, and it sets `wide`, so each LFSR clock also writes the xor to bit 6. The channel stays enabled and the mixer receives envelope volume whenever bit 0 is clear.

## Files to edit

- `src/apu/apu.ts`

Leave the `AudioContext` pump for lesson 23.
