# Lesson 20: APU mixer

The APU is new. `Apu` lives in `src/apu/apu.ts`. This lesson is power, `NR50` / `NR51` routing, `mixSample`, and the frame sequencer. Square, wave, and noise come in lessons 21 and 22. Browser playback is lesson 23.

Pan Docs: https://gbdev.io/pandocs/Audio_Overview.html

Pan Docs: https://gbdev.io/pandocs/Audio_Registers.html

`sampleRate` is 44100. `leftBuffer` and `rightBuffer` start empty. `powered` starts false. `nr50` and `nr51` start at 0. `frameSeq`, `frameCycles`, and `sampleAcc` start at 0.

## Channels

A channel is one of the four sound sources. `mixSample` adds that channel's `sample()` onto the side `NR51` selects. `NR52` bits 0–3 report `enabled`. This lesson's channels stay silent. Lessons 21 and 22 replace them with the square, wave, and noise generators.

The template does not declare `ch1`, `ch2`, `ch3`, or `ch4`. Add them. `0xFF26` is `NR52` and is outside the clear range.

| Address | Register | Channel | This lesson |
| --- | --- | --- | --- |
| `0xFF10`–`0xFF14` | `NR10`–`NR14` | CH1, index 0. Square plus sweep. Has `clockSweep` and `envelope`. Lesson 21. | A powered write returns. |
| `0xFF15` | unused | | A powered write returns. |
| `0xFF16`–`0xFF19` | `NR21`–`NR24` | CH2, index 1. Square. Has `envelope`. No sweep. Lesson 21. | A powered write returns. |
| `0xFF1A`–`0xFF1E` | `NR30`–`NR34` | CH3, index 2. Wave. No envelope and no sweep. Lesson 22. | A powered write returns. |
| `0xFF1F` | unused | | A powered write returns. |
| `0xFF20`–`0xFF23` | `NR41`–`NR44` | CH4, index 3. Noise. Has `envelope`. No sweep. Lesson 22. | A powered write returns. |
| `0xFF24` | `NR50` | | Stored in `nr50`. |
| `0xFF25` | `NR51` | | Stored in `nr51`. |

This lesson does not decode `0xFF10`–`0xFF23`, `0xFF15`, or `0xFF1F`. Reads of those addresses are not in the tests. The power-off loop still writes 0 to every address from `0xFF10` through `0xFF25` before `powered` becomes false. That is what clears `nr50` and `nr51`. Those zeros do not change `enabled`.

`mixSample` and the frame sequencer call the members below.

- `enabled` starts false. Nothing in this lesson sets it true, so `NR52` bits 0–3 stay 0.
- `sample()` returns 0.
- `step(cycles)` returns.
- `length.length` starts at 0. `length.enabled` starts false. `length.clock()` returns. The sequencer then clears `enabled` only when `length.enabled` is true and `length.length` is 0. With these starting values that condition is false.
- `envelope.clock()` on CH1, CH2, and CH4 returns. CH3 has no envelope.
- `clockSweep()` on CH1 returns.

## NR52

`NR52` is `0xFF26`. Bit 7 is power. Bits 0–3 are the channel-on flags. Bits 6–4 read as 1.

| Bit | Read | Write |
| --- | --- | --- |
| 7 | 1 while `powered` is true | Sets or clears power |
| 6–4 | 1 | Dropped |
| 3 | 1 while CH4 `enabled` is true | Dropped |
| 2 | 1 while CH3 `enabled` is true | Dropped |
| 1 | 1 while CH2 `enabled` is true | Dropped |
| 0 | 1 while CH1 `enabled` is true | Dropped |

Writing `0xFF26` updates power from bit 7 and returns. Bits 6–0 of that byte are dropped.

Clearing bit 7 writes 0 to every address from `0xFF10` through `0xFF25`, then sets `powered` to false. That range is the map in Channels: `NR50`, `NR51`, and the CH1–CH4 registers. Setting bit 7 while `powered` is false sets `powered` to true and `frameSeq` to 0. Setting bit 7 while `powered` is already true leaves `frameSeq` where it is. `sampleAcc` and `frameCycles` keep the values they already hold.

`read(0xFF26)` builds the byte:

```text
(powered ? 0x80 : 0) | (ch1.enabled ? 1 : 0) | (ch2.enabled ? 2 : 0) | (ch3.enabled ? 4 : 0) | (ch4.enabled ? 8 : 0) | 0x70
```

Each channel starts with `enabled` false. This lesson’s writes are `NR52`, `NR50`, and `NR51`, so bits 0–3 stay 0. Powered on, the byte is `0xF0`. Powered off, the byte is `0x70`. A fresh `Apu` is off, so the same formula reads `0x70`.

## Writes while power is off

While `powered` is false, `write` stores a value at `0xFF26` and returns on every other address. The clear loop above runs before `powered` becomes false. Writes in that loop to `0xFF24` and `0xFF25` store 0 in `nr50` and `nr51`. Writes to `0xFF10`–`0xFF23`, `0xFF15`, and `0xFF1F` return. A later write of `0x11` to `0xFF24` finds the APU off and leaves `nr50` at 0. Turning power back on sets `frameSeq` to 0 and leaves `nr50` at 0.

## NR50

`NR50` is `0xFF24`. A write while powered stores the byte in `nr50`. `read(0xFF24)` returns `nr50`.

| Bits | Role |
| --- | --- |
| 7 | Held in `nr50`. Pan Docs calls this VIN left enable. |
| 6–4 | Left volume, 0–7. `volL = ((nr50 >> 4) & 7) + 1`, so the scale is 1–8. |
| 3 | Held in `nr50`. Pan Docs calls this VIN right enable. |
| 2–0 | Right volume, 0–7. `volR = (nr50 & 7) + 1`, so the scale is 1–8. |

`mixSample` multiplies by `volL` and `volR`. Bits 7 and 3 stay in the stored byte, and `read` returns them with the volume fields. The register test writes `0x77`: left volume 7 and right volume 7, so both scales are 8.

## NR51

`NR51` is `0xFF25`. A write while powered stores the byte in `nr51`. `read(0xFF25)` returns `nr51`. For channel index `i` in 0..3, bit `i` routes that channel to the right and bit `i + 4` routes it to the left. The register test writes `0xFF`, so every channel is routed to both sides.

| Bit | Output |
| --- | --- |
| 7 | CH4 left |
| 6 | CH3 left |
| 5 | CH2 left |
| 4 | CH1 left |
| 3 | CH4 right |
| 2 | CH3 right |
| 1 | CH2 right |
| 0 | CH1 right |

## mixSample

While `powered` is false, `mixSample` returns `{ left: 0, right: 0 }`.

While `powered` is true, `s[i]` is channel `i`’s `sample()`, with `i` from 0 to 3 for CH1 through CH4. Those calls return 0 in this lesson. The mix adds each sample onto the sides `NR51` selects:

```text
left = 0
right = 0
for i in 0..3:
  if nr51 & (1 << i): right += s[i]
  if nr51 & (1 << (i + 4)): left += s[i]
volL = ((nr50 >> 4) & 7) + 1
volR = (nr50 & 7) + 1
return { left: (left * volL) / 480, right: (right * volR) / 480 }
```

The divisor 480 is `4 * 15 * 8`: four channels, a per-channel level of 15, and a master volume of 8. With every `sample()` at 0, the sums are 0, so `NR50` `0x77` and `NR51` `0xFF` produce `{ left: 0, right: 0 }`. 0 is finite.

## step

The CPU clock is 4194304. One output sample is `4194304 / 44100` cycles, which is `95.10893424036281` in this runtime. The frame sequencer period is 8192 cycles, 512 Hz.

While `powered` is false, `step(cycles)` adds `cycles` to `sampleAcc` and returns. The channels, `frameCycles`, and both buffers keep the values they already hold.

While `powered` is true, `step` walks the cycles in chunks. Channels advance, then a crossed sample threshold pushes one `mixSample()` pair:

```text
cyclesPerSample = 4194304 / 44100
remaining = cycles
while remaining > 0:
  untilSample = ceil(cyclesPerSample - sampleAcc)
  chunk = min(remaining, max(untilSample, 1))
  advance(chunk)
  remaining -= chunk
  sampleAcc += chunk
  while sampleAcc >= cyclesPerSample:
    sampleAcc -= cyclesPerSample
    s = mixSample()
    leftBuffer.push(s.left)
    rightBuffer.push(s.right)
```

`advance(chunk)` calls `step(chunk)` on CH1, CH2, CH3, and CH4, then adds `chunk` to `frameCycles`. Every time `frameCycles` reaches 8192, it subtracts 8192 and clocks the frame sequencer:

```text
step = frameSeq++ & 7
```

| Step | Clocks |
| --- | --- |
| 0 | Length on CH1–CH4 |
| 2 | Length on CH1–CH4, then sweep on CH1 |
| 4 | Length on CH1–CH4 |
| 6 | Length on CH1–CH4, then sweep on CH1 |
| 7 | Envelope on CH1, CH2, and CH4 |

On each length step the channel calls `length.clock()`, and then clears `enabled` when that length counter is enabled and its count is 0. Sweep is `ch1.clockSweep()`. Envelope is `envelope.clock()` on CH1, CH2, and CH4. Steps 1, 3, and 5 advance `frameSeq` and leave each channel as it was.

Power-on sets `frameSeq` to 0, so the first clock is step 0. From `sampleAcc` 0, `step(8192)` crosses `cyclesPerSample` 86 times. Each buffer’s length is 86, and each pushed pair is the `mixSample()` result above, `{ left: 0, right: 0 }`.

## The tests

Each test builds a fresh `Apu`.

The power-bit test writes `0x80` to `0xFF26` and expects `read(0xFF26) & 0x80` to be `0x80`. It then writes `0x00` and expects `read(0xFF26) & 0x80` to be `0`.

The next test writes `0x80` to `0xFF26` and expects `read(0xFF26)` to be `0xF0`. It writes `0x00` and expects `read(0xFF26)` to be `0x70`.

The read-back test writes `0x80` to `0xFF26`, `0x77` to `0xFF24`, and `0xFF` to `0xFF25`. `read(0xFF24)` is `0x77`. `read(0xFF25)` is `0xFF`.

The clear test writes those same three values, then writes `0x00` to `0xFF26`. `read(0xFF24)` is `0` and `read(0xFF25)` is `0`.

The powered-off write test writes `0x80` to `0xFF26`, then `0x00`. It writes `0x11` to `0xFF24`. `read(0xFF24)` is `0`. It writes `0x80` to `0xFF26` again, and `read(0xFF24)` is `0`.

The finite test writes `0x80` to `0xFF26`, `0x77` to `0xFF24`, and `0xFF` to `0xFF25`, then calls `mixSample()`. `Number.isFinite` is true for `left` and for `right`.

The silence test writes those same three values and expects `mixSample()` to equal `{ left: 0, right: 0 }`.

The powered-off mix test writes `0x00` to `0xFF26` and expects `mixSample()` to equal `{ left: 0, right: 0 }`.

The step test writes `0x80` to `0xFF26` and calls `step(8192)`. `leftBuffer.length` is 86 and `rightBuffer.length` is 86.

## Files to edit

- `src/apu/apu.ts`

CH1–CH4 waveform generation is lessons 21 and 22. `drainSamples` playback is lesson 23.
