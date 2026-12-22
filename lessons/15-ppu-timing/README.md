# Lesson 15: PPU timing

Lesson 14’s `step` counts dots inside one line and calls `renderScanline` on the cycle that enters HBlank. `dots` keeps climbing and `ly` stays 0. This lesson turns that counter into a frame. 456 dots finish a line, `ly` advances, lines 144–153 are VBlank, and `STAT` reports the mode and whether `ly` matches `lyc`.

Pan Docs: https://gbdev.io/pandocs/STAT.html

## What `step` already does

`dots` starts at 0 and `mode` starts at 2. Both live on the `Ppu` and survive from one `step` call to the next. `step(cycles)` returns at once while LCDC bit 7 is clear. Otherwise each cycle adds one to `dots` and picks a mode.

| Dots | Mode | Phase |
| --- | --- | --- |
| 0–79 | 2 | OAM scan |
| 80–251 | 3 | Pixel transfer |
| 252–455 | 0 | HBlank |

`renderScanline` runs on the cycle that changes `mode` into 0. A fresh `Ppu` reaches that cycle when `dots` becomes 252. Later HBlank dots find `mode` already 0, so the line is drawn once. Keep that draw. It still belongs to the `ly` of the line in progress, so lesson 14’s `step(252)` still fills line 0.

## The frame

One line is 456 dots. Lines 0–143 are the 144 visible lines and use the table above. Lines 144–153 are VBlank, ten lines, and stay in mode 1 for every dot. `ly` 154 does not exist: that increment wraps `ly` to 0 and returns to mode 2. One frame is `154 * 456` dots, which is 70224.

```text
ly        0 ............ 143 | 144 .......... 153 | (wrap)
phase     visible, modes 2/3/0 | VBlank, mode 1   | ly = 0, mode 2
dots      456 each line        | 456 each line    |
length    144 lines            | 10 lines         | 154 lines total
```

`renderScanline` stores `framebuffer[ly * 160 + x]`. The buffer is `160 * 144` bytes, so it covers lines 0–143. Lines 144–153 stay in mode 1 and leave the framebuffer alone. Running the visible-line thresholds on those lines would enter HBlank at dot 252 and write past the buffer.

## One cycle

While LCDC bit 7 is set, `step(cycles)` runs this `cycles` times. Pick the mode after adding the dot, and advance `ly` only after that, once `dots` has reached 456.

```text
dots += 1
if ly >= 144:
  mode = 1
else if dots < 80:
  mode = 2
else if dots < 252:
  mode = 3
else:
  if mode was not 0:
    renderScanline()
  mode = 0
if dots >= 456:
  dots -= 456
  ly += 1
  if ly == 144:
    mode = 1
    call onVBlank
  if ly == 154:
    ly = 0
    mode = 2
  set STAT bit 2 from (ly === lyc)
```

```mermaid
flowchart TD
  tick["one cycle, LCD on"] --> inc["dots plus 1"]
  inc --> visible{"ly under 144"}
  visible -->|yes| scan["mode 2, then 3, then 0"]
  scan --> draw["render once when mode becomes 0"]
  visible -->|no| vblank["mode 1, no draw"]
  draw --> wrap{"dots at least 456"}
  vblank --> wrap
  wrap -->|no| done["cycle ends"]
  wrap -->|yes| next["dots minus 456, ly plus 1"]
  next --> enter{"ly is 144"}
  enter -->|yes| irq["mode 1, call onVBlank"]
  enter -->|no| frame{"ly is 154"}
  irq --> flag["refresh STAT bit 2"]
  frame -->|yes| zero["ly = 0, mode 2"]
  frame -->|no| flag
  zero --> flag
```

The 456th dot of a visible line is still that line. Mode selection sees the old `ly` and a `dots` value of 456, which is already HBlank, so `renderScanline` does not run again. The wrap then moves `ly`. Line 143 is drawn at its own dot 252. The cycle that finishes that line sets `ly` to 144.

`onVBlank` runs on that transition and on no other line. Lines 145–153 find `ly` already past 144, so they keep mode 1 and leave the callback alone.

## The tests

Each test builds a fresh `Ppu` and sets `lcdc = 0x80`. `ly` starts at 0, `dots` at 0, and `mode` at 2. Mode and the coincidence flag are read back with `read(0xFF41)`. `stat` starts at `0x85`, so bit 2 of that field starts set. The tests accept a field update or a value computed inside `read`, as long as the byte from `read(0xFF41)` matches the formula in the next section.

`step(455)` leaves `ly` at 0. One more cycle finishes line 0: `dots` hits 456, `ly` becomes 1, and `dots` returns to 0. `step(456 * 10)` leaves `ly` at 10. `step(456 * 154)` wraps `ly` to 0.

| Call | `ly` afterwards | `dots` afterwards |
| --- | --- | --- |
| `step(455)` | 0 | 455 |
| `step(456)` | 1 | 0 |
| `step(456 * 10)` | 10 | 0 |
| `step(456 * 144)` | 144 | 0 |
| `step(456 * 154)` | 0 | 0 |

On one `Ppu`, `step(79)` reports mode 2, the next `step(1)` reports mode 3, and `step(172)` after that reports mode 0 with `ly` still 0. Those totals are dots 79, 80, and 252. The mode is `read(0xFF41) & 3`.

The VBlank test assigns `onVBlank` and calls `step(456 * 144)`. `ly` is 144, the mode bits are 1, and the callback has been called once. `step(456 * 9)` leaves `ly` at 153, mode 1, and the callback still at one call. The next `step(456)` wraps `ly` to 0 and reports mode 2.

The coincidence test writes `5` to `0xFF45` and calls `step(456 * 4)`. `ly` is 4 and bit 2 of `read(0xFF41)` is clear. `step(456)` leaves `ly` at 5 and sets that bit. A second `Ppu` calls `step(456)`, so `ly` is 1 and bit 2 is clear, then `write(0xFF45, 1)` sets bit 2 before another `step`.

`write(0xFF41, 0xFF)` on a fresh `Ppu` leaves bit 7 set, bits 6–3 set, and bits 1–0 equal to 2, the starting mode. `write(0xFF44, 0x99)` leaves `read(0xFF44)` at the current `ly`.

The LCD-off test calls `step(400)`, so `ly` is still 0 and `dots` is 400. `write(0xFF40, 0x00)` leaves `read(0xFF44)` at 0 and the mode bits at 0. `step(456 * 10)` while the LCD is off leaves `ly` at 0. `write(0xFF40, 0x80)` then `step(100)` still leaves `ly` at 0. That last result holds only when the off transition reset `dots`. If `dots` had stayed at 400, those 100 cycles would reach 456 and `ly` would become 1.

## STAT

`STAT` is `0xFF41`. The program owns the interrupt-enable bits. The PPU owns the coincidence flag and the mode.

| Bit | Role | Writer |
| --- | --- | --- |
| 7 | Reads as 1 | `read` |
| 6 | LYC=LY interrupt enable | `write(0xFF41)` |
| 5 | Mode 2 interrupt enable | `write(0xFF41)` |
| 4 | Mode 1 interrupt enable | `write(0xFF41)` |
| 3 | Mode 0 interrupt enable | `write(0xFF41)` |
| 2 | Coincidence, 1 when `ly === lyc` | end of line, and a write to `0xFF45` |
| 1–0 | Mode: 0 HBlank, 1 VBlank, 2 OAM, 3 transfer | the cycle above |

`write(0xFF41)` replaces bits 6–3 and leaves bits 2–0 with the PPU. Storing the whole written byte would let the program overwrite the mode and the coincidence flag.

`read(0xFF41)` assembles the byte the hardware returns:

```text
0x80 | (stat & 0x78) | (ly === lyc ? 0x04 : 0) | (mode & 3)
```

`0x78` is bits 6–3. The tests read this byte. Storing bit 2 on the `stat` field is valid when `read` includes it. Computing the bit from `ly === lyc` inside `read` returns the same value.

`step` is the only writer of `ly`. `write(0xFF44)` leaves `ly` as it is. `read(0xFF44)` returns `ly`.

`onStat` stays unused. The enable bits are stored for a later lesson. This lesson does not call `onStat`.

## LCD off

`step` already returns immediately while LCDC bit 7 is clear. When a write to `0xFF40` clears that bit and it was set, reset the frame position: `ly = 0`, `dots = 0`, and `mode = 0`. The LCD-off test covers that reset. After `step(400)`, turning the LCD off, stepping while it stays off, and turning it back on, `step(100)` leaves `ly` at 0.

## Files to edit

- `src/ppu/ppu.ts`

Leave the window, sprites, and `doDma` for lesson 16.
