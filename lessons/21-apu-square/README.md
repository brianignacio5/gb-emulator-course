# Lesson 21: Square channels

Lesson 20 powers the APU, stores NR50, NR51, and NR52, and mixes four channel samples. This lesson makes CH1 and CH2 produce those samples.

Pan Docs: https://gbdev.io/pandocs/Audio_Registers.html

## Duty

A square channel loops an 8-step pattern. `duty` selects the row and `dutyPos` selects the column. `dutyPos` starts at 0. Each time the frequency timer expires, `dutyPos` becomes `(dutyPos + 1) & 7`.

| Duty | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| 2 | 1 | 0 | 0 | 0 | 0 | 1 | 1 | 1 |
| 3 | 0 | 1 | 1 | 1 | 1 | 1 | 1 | 0 |

`sample()` returns 0 when `enabled` is false, when `dacEnabled` is false, or when `length.active()` is false. Otherwise it returns `envelope.volume` when the selected entry is 1, and 0 when that entry is 0.

`length.active()` is true when length enable is clear or `length` is above 0.

While the channel is enabled, `step` spends cycles against `freqTimer`:

```text
if enabled is false:
  return
while cycles remain:
  if freqTimer <= cycles:
    cycles -= max(freqTimer, 1)
    freqTimer = (2048 - freq) * 4
    dutyPos = (dutyPos + 1) & 7
  else:
    freqTimer -= cycles
    cycles = 0
```

The expiry path subtracts `max(freqTimer, 1)`, then reloads the same `(2048 - freq) * 4` period trigger writes.

## Registers

CH1 is `new SquareChannel(true)`. CH2 is `new SquareChannel(false)`. `writeNrx0` returns immediately when `hasSweep` is false. `0xFF10` is wired to CH1.

| Address | Channel | Writer | Fields |
| --- | --- | --- | --- |
| `0xFF10` | CH1 | `writeNrx0` | Sweep period, negate, shift |
| `0xFF11` | CH1 | `writeNrx1` | Duty, length |
| `0xFF12` | CH1 | `writeNrx2` | Envelope, DAC |
| `0xFF13` | CH1 | `writeNrx3` | Frequency bits 7–0 |
| `0xFF14` | CH1 | `writeNrx4` | Frequency bits 10–8, length enable, trigger |
| `0xFF16` | CH2 | `writeNrx1` | Duty, length |
| `0xFF17` | CH2 | `writeNrx2` | Envelope, DAC |
| `0xFF18` | CH2 | `writeNrx3` | Frequency bits 7–0 |
| `0xFF19` | CH2 | `writeNrx4` | Frequency bits 10–8, length enable, trigger |

These writes apply while the APU is powered.

### NRx0

| Bits | Field |
| --- | --- |
| 6–4 | Sweep period, `(v >> 4) & 7` |
| 3 | Negate. Set stores `sweepNeg` |
| 2–0 | Sweep shift, `v & 7` |

### NRx1

| Bits | Field |
| --- | --- |
| 7–6 | Duty, `(v >> 6) & 3` |
| 5–0 | Length data. `length.length = 64 - (v & 0x3F)` |

### NRx2

| Bits | Field |
| --- | --- |
| 7–4 | Initial volume, `(v >> 4) & 0x0F` |
| 3 | Increase. Set stores `increase` |
| 2–0 | Envelope period, `v & 7` |
| 7–3 | DAC. `dacEnabled = (v & 0xF8) !== 0` |

The envelope load stores `volume = initial` and `timer = period`. When `dacEnabled` is false, the write sets `enabled` false.

### NRx3 and NRx4

Frequency is 11 bits.

| Register | Bits | Field |
| --- | --- | --- |
| NRx3 | 7–0 | Frequency bits 7–0 |
| NRx4 | 7 | Trigger |
| NRx4 | 6 | Length enable |
| NRx4 | 2–0 | Frequency bits 10–8 |

```text
writeNrx3: freq = (freq & 0x700) | v
writeNrx4: freq = (freq & 0xFF) | ((v & 0x07) << 8)
           length.enabled = (v & 0x40) !== 0
           bit 7 calls trigger()
```

## Trigger

```text
enabled = dacEnabled
if length.length == 0:
  length.length = 64
freqTimer = (2048 - freq) * 4
envelope.volume = envelope.initial
envelope.timer = envelope.period || 8
if hasSweep:
  shadowFreq = freq
  sweepTimer = sweepPeriod || 8
  sweepEnabled = sweepPeriod > 0 or sweepShift > 0
  if sweepShift > 0:
    sweepCalc(true)
```

```mermaid
flowchart TD
  bit["NRx4 bit 7"] --> en["enabled = dacEnabled"]
  en --> empty{"length is 0"}
  empty -->|yes| fill["length = 64"]
  empty -->|no| timer["freqTimer = (2048 - freq) * 4"]
  fill --> timer
  timer --> vol["volume = initial, timer = period or 8"]
  vol --> sweep{"hasSweep"}
  sweep -->|no| done["trigger done"]
  sweep -->|yes| arm["shadowFreq, sweep timer, sweepEnabled"]
  arm --> shift{"shift above 0"}
  shift -->|yes| calc["sweepCalc"]
  shift -->|no| done
  calc --> done
```

`sweepCalc(writeBack)`:

```text
delta = shadowFreq >> sweepShift
next = sweepNeg ? shadowFreq - delta : shadowFreq + delta
if next > 2047:
  enabled = false
if writeBack and sweepShift > 0 and next <= 2047:
  shadowFreq = next
  freq = next
```

Shift 1 with `shadowFreq` 1792 and negate clear produces `1792 + (1792 >> 1) = 2688`. That result is above 2047, so `enabled` becomes false. The CH1 test writes `0x00` to `0xFF10`. The period and the shift are both 0, `sweepEnabled` is false, and CH1 stays enabled.

## Clocks

`length.clock()` decrements `length` when length enable is set and `length` is above 0.

`envelope.clock()` returns immediately when `period` is 0. Otherwise it decrements `timer`. When that timer expires it reloads `timer` from `period`, then moves `volume` by one: up when `increase` is set and `volume` is below 15, down when `increase` is clear and `volume` is above 0.

CH1 `clockSweep` returns immediately when `hasSweep` is false or `sweepEnabled` is false. Otherwise it decrements `sweepTimer`. On expiry it reloads `sweepTimer` to `sweepPeriod || 8`. When `sweepPeriod` is above 0 it calls `sweepCalc(true)`, then calls `sweepCalc(false)` when that result is at most 2047 and `sweepShift` is above 0.

The frame sequencer period is 8192 cycles. Each tick reads `frameSeq & 7` and then adds 1 to `frameSeq`. A fresh APU clocks step 0 on the first tick, and `step(8192)` reaches that tick once.

| Sequencer step | Work |
| --- | --- |
| 0, 2, 4, 6 | Clock length. Then set the channel's `enabled` false where `length.active()` is false |
| 2, 6 | Clock CH1 sweep |
| 7 | Clock the CH1 and CH2 envelopes |

`0x87` leaves bit 6 clear, so length enable is clear, `length.active()` stays true, and the `enabled` flag from trigger remains set through that tick. This lesson clocks CH1 and CH2 there. Lesson 22 adds the wave and noise channels to the same tick.

## Mix and NR52

`mixSample` sums four `sample()` values. Index 0 is CH1, 1 is CH2, 2 is CH3, and 3 is CH4. CH3 and CH4 contribute 0 in this lesson.

```text
right += sample[i] when NR51 bit i is set
left  += sample[i] when NR51 bit i + 4 is set
volL = ((nr50 >> 4) & 7) + 1
volR = (nr50 & 7) + 1
left  = left * volL / 480
right = right * volR / 480
```

NR51 bits 0–3 feed the right sum and bits 4–7 feed the left sum. NR50 `0x77` sets both volumes to 8. One channel at volume 15, on a high duty step, routed to one side, mixes to `15 * 8 / 480`.

`read(0xFF26)` builds NR52:

```text
v = powered ? 0x80 : 0
if ch1.enabled: v |= 0x01
if ch2.enabled: v |= 0x02
if ch3.enabled: v |= 0x04
if ch4.enabled: v |= 0x08
return v | 0x70
```

| Bit | Value |
| --- | --- |
| 7 | 1 while the APU is powered |
| 6–4 | 1. The read ORs `0x70` |
| 3 | 1 when CH4 is enabled |
| 2 | 1 when CH3 is enabled |
| 1 | 1 when CH2 is enabled |
| 0 | 1 when CH1 is enabled |

CH3 and CH4 stay disabled in this lesson, so bits 2 and 3 stay clear.

While the APU is powered, `step` runs the channel timers and the frame sequencer, then pushes each `mixSample()` into `leftBuffer` and `rightBuffer`. The output rate is `4194304 / 44100` cycles per sample. `drainSamples` copies both buffers into `Float32Array`s and clears them.

## The tests

Each test builds a fresh `Apu`. Energy is the sum of absolute sample values.

`triggers CH2 and produces non-zero samples after stepping` writes `0xff26 = 0x80`, `0xff24 = 0x77`, `0xff25 = 0xff`, `0xff16 = 0x80`, `0xff17 = 0xf0`, `0xff18 = 0x00`, and `0xff19 = 0x87`, then calls `step(8192)`. `read(0xff26) & 0x02` is `0x02`. `drainSamples()` takes the left buffer. `energy`, `left.reduce((a, b) => a + Math.abs(b), 0)`, is greater than 0.

`0x80` selects duty 2, whose column 0 is 1. `0xf0` turns the DAC on and loads volume 15. `0x00` on NRx3 with `0x87` on NRx4 stores frequency `(0x87 & 0x07) << 8`, which is 1792, and a timer of `(2048 - 1792) * 4`, which is 1024. Bit 7 triggers. Bit 6 leaves length enable clear, so the sequencer tick inside `step(8192)` keeps CH2 enabled. The high duty steps reach the left buffer as nonzero floats.

`triggers CH1 and produces non-zero samples after stepping` writes `0xff26 = 0x80`, `0xff24 = 0x77`, `0xff25 = 0xff`, `0xff10 = 0x00`, `0xff11 = 0x80`, `0xff12 = 0xf0`, `0xff13 = 0x00`, and `0xff14 = 0x87`, then calls `step(8192)`. `read(0xff26) & 0x01` is `0x01`. The left `energy` is greater than 0. Sweep `0x00` stores period 0 and shift 0, so `sweepEnabled` is false and CH1 stays enabled.

`stays silent when the CH2 DAC is off` writes `0xff26 = 0x80`, `0xff24 = 0x77`, `0xff25 = 0xff`, `0xff16 = 0x80`, `0xff17 = 0x00`, `0xff18 = 0x00`, and `0xff19 = 0x87`, then calls `step(8192)`. `read(0xff26) & 0x02` is `0`. The left `energy` is 0. `(0x00 & 0xF8)` is 0, so the DAC write stores `dacEnabled` false and sets `enabled` false. Trigger stores `enabled = dacEnabled`, which is false, and every sample is 0.

`routes CH2 to the right when NR51 is 0x0F` writes `0xff26 = 0x80`, `0xff24 = 0x77`, `0xff25 = 0x0f`, `0xff16 = 0x80`, `0xff17 = 0xf0`, `0xff18 = 0x00`, and `0xff19 = 0x87`, then calls `step(8192)`. `drainSamples()` returns both sides. `leftEnergy` is 0 and `rightEnergy` is greater than 0. `0x77` sets both master volumes to 8. `0x0f` sets NR51 bits 0–3, so CH2 is added to the right sum. Bits 4–7 are clear, so the left sum stays 0.

## Files to edit

- `src/apu/apu.ts`

Leave the wave channel and the noise channel for lesson 22.
