# Lesson 16: Sprites & OAM DMA

Lesson 15’s `step` runs each line for 456 dots, uses modes 2, 3, and 0 on the visible lines, advances `ly` at the end of the line, holds lines 144–153 in mode 1, and reports the mode and the LYC flag through `read(0xFF41)`. Clearing LCDC bit 7 resets `ly`, `dots`, and the mode. `renderScanline` runs once on the cycle that enters HBlank and fills that line’s background. This lesson draws the window and the sprites on that same line, copies 160 bytes into OAM with `doDma`, and calls `onStat` when a STAT source rises.

Pan Docs: https://gbdev.io/pandocs/OAM.html and https://gbdev.io/pandocs/LCDC.html for the window bits.

A fresh `Ppu` draws line 0 when `step(252)` enters HBlank. The render fixtures write tiles through `bus.vram` and construct the `Ppu` with that bus. Address `0x8000` is `vram[0]`, map `0x9800` is `vram[0x1800]`, and map `0x9C00` is `vram[0x1C00]`.

## OAM DMA

`doDma(page, bus)` copies `0xA0` bytes. The source page is shifted up eight bits, and each byte is moved with `bus.read` and `bus.write`.

```text
src = (page & 0xFF) << 8
for i from 0 through 0x9F:
  bus.write(0xFE00 + i, bus.read((src + i) & 0xFFFF))
```

Page `0xC0` reads `0xC000` through `0xC09F` and writes `0xFE00` through `0xFE9F`. The copy finishes inside the call. Lesson 17 wires `onDma` so a write to `0xFF46` reaches this function. The DMA test calls `ppu.doDma(0xc0, bus)`.

## Registers

`read` and `write` already store these fields. This lesson’s renderer reads them.

| Address | Field | Role |
| --- | --- | --- |
| `0xFF40` | `lcdc` | LCD control. Bits 6–0 select the window and the sprites. |
| `0xFF41` | `stat` | Bits 6–3 enable `onStat`. |
| `0xFF47` | `bgp` | Background and window palette. |
| `0xFF48` | `obp0` | Sprite palette 0. |
| `0xFF49` | `obp1` | Sprite palette 1. |
| `0xFF4A` | `wy` | Window Y, compared with `ly`. |
| `0xFF4B` | `wx` | Window X. The screen origin is `wx - 7`. |

`write(0xFF41)` replaces bits 6–3 and leaves bits 2–0 with the PPU:

```text
stat = (stat & 0x07) | (value & 0x78)
```

`stat` starts at `0x85`. `ly` and `lyc` start at 0. `mode` starts at 2.

## LCDC

| Bit | Mask | Role on this line |
| --- | --- | --- |
| 7 | `0x80` | LCD enable. `step` returns immediately while this bit is clear. |
| 6 | `0x40` | Window tile map. `1` is `0x9C00`. `0` is `0x9800`. |
| 5 | `0x20` | Window enable. |
| 4 | `0x10` | Background and window tile data. `1` is unsigned at `0x8000`. `0` is signed at `0x9000`. |
| 3 | `0x08` | Background tile map. `1` is `0x9C00`. `0` is `0x9800`. |
| 2 | `0x04` | Sprite height. `1` is 16. `0` is 8. |
| 1 | `0x02` | Sprite enable. |
| 0 | `0x01` | Background and window enable. |

## Order on the scanline

`renderScanline` builds one row, then copies it to `framebuffer[ly * 160]`. Two working buffers cover the 160 pixels. `rowBg` holds shades. `rowPri` holds sprite priority: `1` lets a behind-sprite through, and `0` blocks it.

```text
if ly >= 144: return
rowBg = 0, rowPri = 1
if LCDC bit 0:
  draw the background into rowBg and rowPri
if LCDC bit 5 and bit 0 and ly >= wy and wx <= 166:
  draw the window over that row
  if the window plotted a pixel: windowLine += 1
if LCDC bit 1:
  collect up to 10 sprites, sort them, draw them
framebuffer[ly * 160 .. +160] = rowBg
```

With bit 0 clear, the row stays shade 0 and `rowPri` stays 1, and the window block is skipped. The sprite tests that use `lcdc = 0x82` and `lcdc = 0x86` start from that row.

The background pass is lesson 14’s pass. For each `x`, `bgX = (scx + x) & 0xFF` and `bgY = (scy + ly) & 0xFF`, then the map byte and the tile row come from the same addresses as before. Bit 4 set uses `0x8000 + index * 16`. Bit 4 clear uses `0x9000 + signedIndex * 16`, and an index `>= 128` becomes `index - 256`. The new write next to the shade is the priority bit:

```text
rowBg[x] = (bgp >> (colorIndex * 2)) & 3
rowPri[x] = colorIndex === 0 ? 1 : 0
```

That shift is `applyPalette`. `bgp = 0xE4` maps color indexes 0, 1, 2, and 3 to shades 0, 1, 2, and 3, so in these fixtures the shade and the color index are the same number. `rowPri` is taken from the color index.

## The window

The window runs only when all four of these are true: LCDC bit 5 is set, LCDC bit 0 is set, `ly >= wy`, and `wx <= 166`.

The window map base is `0x9C00` when bit 6 is set and `0x9800` when it is clear. Tile data uses bit 4, the same unsigned and signed addresses as the background. The palette is `bgp`. Each plotted pixel replaces `rowBg` and `rowPri` with the same pair the background writes. Color index 0 stores priority 1. Any other color index stores priority 0, which blocks a behind-sprite.

The screen x where the window begins is `wx - 7`. The loop visits `x` from `max(0, wx - 7)` through 159. The window-local column is `x - (wx - 7)`, and that column is split into a tile and a pixel the same way `bgX` is.

The window’s row is `windowLine`, an internal counter. It starts at 0. `tileY = windowLine >> 3` and `row = windowLine & 7`. `ly` selects the framebuffer row and is the value compared with `wy`. After the loop, `windowLine` increments when the loop plotted at least one pixel. A line that misses the four conditions leaves the counter unchanged. The counter returns to 0 when `ly` wraps to 0 at the end of the frame.

The first window fixture sets `lcdc = 0xF1`, `bgp = 0xE4`, `wy = 0`, and `wx = 15`. `0xF1` is bits 7, 6, 5, 4, and 0: the LCD is on, the window map is `0x9C00`, the window is enabled, tile data is unsigned, the background map is `0x9800`, and the background is enabled. Tile 0’s sixteen bytes alternate `0xFF, 0x00`, so every pixel is color 1. Tile 1 is sixteen `0xFF` bytes, color 3. `vram[0x1C00]` through `vram[0x1C1F]` are `1`. The background map is left at 0, so the background is tile 0.

```text
wx = 15, screen origin = 8, ly = 0, windowLine = 0
x = 0     background tile 0, color 1, shade 1
x = 8     window local x = 0, map byte 1, tile 1, color 3, shade 3
```

`step(252)` draws that line once. Pixels `0–7` are shade 1 and pixels `8–159` are shade 3. `ly` stays 0.

The second fixture uses the same `lcdc` and `bgp`, with `wy = 1` and `wx = 7`. The screen origin is 0, so a plotted window line covers all 160 pixels. Tile 1’s row 0, `vram[16]` and `vram[17]`, is `0xFF, 0xFF`, color 3, shade 3. Tile 1’s row 1, `vram[18]` and `vram[19]`, is `0x00, 0xFF`, color 2, shade 2. The window map row is tile 1. The background tile is 0, shade 0. `step(456 * 2 + 252)` draws lines 0, 1, and 2 and stops at dot 252 of line 2.

Line 0 has `ly` 0, which is below `wy`, so the window is skipped and `windowLine` stays 0. The line is shade 0. Line 1 is the first plotted window line, so it reads `windowLine` 0, tile row 0, shade 3, and then the counter becomes 1. Line 2 reads `windowLine` 1, tile row 1, shade 2.

## Sprites

Sprites run when LCDC bit 1 is set. OAM holds 40 entries. Entry `n` is the four bytes at `0xFE00 + n * 4`.

| Offset | Byte |
| --- | --- |
| 0 | Y. Screen Y is this byte minus 16. |
| 1 | X. Screen X is this byte minus 8. |
| 2 | Tile index. |
| 3 | Flags. |

A sprite with Y `16` and X `8` has screen position `(0, 0)`. It covers line 0 from pixel 0.

| Flag bit | Mask | Role |
| --- | --- | --- |
| 7 | `0x80` | Behind the background. Skip the pixel when `rowPri[x]` is 0. |
| 6 | `0x40` | Flip Y. |
| 5 | `0x20` | Flip X. |
| 4 | `0x10` | Palette. Set selects `obp1` (`0xFF49`). Clear selects `obp0` (`0xFF48`). |

Bit 2 of LCDC selects the height: 16 when it is set, 8 when it is clear. The sprite intersects the line when `ly >= screenY` and `ly < screenY + height`.

The walk is OAM index 0 through 39. A sprite that misses the line is skipped. The list stops once it holds 10 sprites that do intersect the line. Those 10 are the earliest matches in OAM order. The list is then sorted by screen X descending, and the sort keeps the existing order when two screen X values are equal. Drawing follows that sorted order. A smaller screen X is drawn later and overwrites. An equal screen X keeps OAM order, so the later entry is drawn later and overwrites.

Sprite tile bytes are read from `0x8000 + tileIndex * 16 + row * 2`. The palette test sets `lcdc` to `0x82`. Bit 4 of that value is clear, and the sprite pixel comes from the byte pair at `vram[0]`.

```text
row = ly - screenY
if flag bit 6: row = height - 1 - row
tileIndex = oam tile
if height is 16:
  tileIndex = tileIndex & 0xFE
  if row >= 8:
    tileIndex = tileIndex | 1
    row = row - 8
low, high = bytes at 0x8000 + tileIndex * 16 + row * 2
pixels = decodeTileRow(low, high)
```

Y is flipped before the tall-sprite split, so the flipped row is what crosses from the even tile into the next one. A sprite of height 16 forces the index even, and row 8 and above use the following tile.

For each column `col` from 0 through 7:

```text
px = screenX + (flag bit 5 ? 7 - col : col)
if px is outside 0..159: skip
colorIndex = pixels[col]
if colorIndex === 0: skip
if flag bit 7 and rowPri[px] === 0: skip
rowBg[px] = (palette >> (colorIndex * 2)) & 3
rowPri[px] = 0
```

Color index 0 is transparent: the shade already stored in `rowBg` stays. The palette is `obp1` when flag bit 4 is set and `obp0` otherwise. The shift is the same mapping the background uses for `bgp`. A sprite that writes a pixel stores `rowPri` 0, so a later behind-sprite skips that pixel.

The palette fixture puts `0x80, 0x00` at `vram[0]` and `vram[1]`. `decodeTileRow` returns `[1, 0, 0, 0, 0, 0, 0, 0]`. `obp0` is `0xE4`, so color 1 is shade 1. `obp1` is `0x08`, so color 1 is shade 2 (`0x08 >> 2` is 2). Sprite 0 is Y `16`, X `8`, tile 0, flags `0`: pixel 0 is shade 1 and pixels `1–7` stay 0. Sprite 1 is Y `16`, X `16`, tile 0, flags `0x10`: pixel 8 is shade 2 and pixels `9–15` stay 0. `lcdc` is `0x82`, so the line started at shade 0.

Flag `0x20` on that same tile moves the color-1 column to pixel 7. Flag `0x40` on a tile whose row 0 is `0xFF, 0x00` and whose row 7 is `0xFF, 0xFF` makes line 0 read row 7, eight pixels of shade 3.

The behind-background fixture sets `lcdc` to `0x93` (`0x91` with bit 1 set), `bgp` to `0xE4`, and `obp0` to `0xE4`. Tile 1 is sixteen `0xFF` bytes, color 3. Tile 2, from `vram[32]`, is color 1 in every column. `vram[0x1800] = 1`, so screen pixels `0–7` are background color 3 and `rowPri` 0, and pixels `8–15` are background color 0 and `rowPri` 1. Both sprites use tile 2 and flags `0x80`. The one at X `8` covers the color-3 cell and is skipped, leaving shade 3. The one at X `16` covers the color-0 cell and writes shade 1.

The window uses the same `rowPri` assignment. The fixture sets `lcdc` to `0xF3` (the `0xF1` window setup with bit 1 set), `bgp` to `0xE4`, `obp0` to `0xE4`, `wy` to 0, and `wx` to 7. Tile 1 is color 3 and fills the window map, so the window covers the line with color 3 and `rowPri` 0. The background tile is 0. The behind sprite at X `8` is tile 2, color index 1, which `obp0` maps to shade 1. Pixels `0–7` stay shade 3.

Eleven sprites on one line, each a single color-3 column, show the limit of 10. `vram[0]` and `vram[1]` are `0x80, 0x80`, so column 0 is color 3 and the other columns are 0. Sprite `i` for `i` from 0 through 10 is Y `16`, X `8 + i`, tile 0, flags 0, which puts that column on screen pixel `i`. The walk keeps indexes 0 through 9. Pixel `10` stays 0. `obp0` is `0xE4`, so each drawn column is shade 3. `lcdc` is `0x82`.

The order fixture uses the same `lcdc` and `obp0`. Tile 0 is sixteen `0xFF` bytes, shade 3. Tile 1 is color 1, shade 1. Sprite 0 at X `8` uses tile 1 and covers pixels `0–7`. Sprite 1 at X `12` uses tile 0 and covers pixels `4–11`. Screen X 4 is drawn first and screen X 0 is drawn second, so pixels `0–7` are shade 1, pixels `8–11` are shade 3, and pixel 12 stays 0. A second `Ppu` puts both sprites at X `8`, tile 0 then tile 1. Equal X keeps OAM order, the later sprite overwrites, and pixels `0–7` are shade 1.

The height-16 fixture sets `lcdc` to `0x86` (bits 7, 2, and 1) and `obp0` to `0xE4`. The OAM tile index is 1, Y is 16, and X is 8. `vram[0]` and `vram[1]` are `0xFF, 0xFF`. `vram[16]` and `vram[17]` are `0xFF, 0x00`. Line 0 forces the index to 0 and reads row 0, shade 3, which is `framebuffer[0]`. `step(456 * 8)` then reaches line 8. Row 8 selects tile 1, row 0, color 1, shade 1, which is `framebuffer[8 * 160]`.

## STAT

`onStat` is the rising edge of one combined condition. `checkStatIrq` computes it from the enable bits in `stat` and the PPU’s current `ly`, `lyc`, and `mode`:

```text
fire = (bit 6 and ly === lyc)
    or (bit 5 and mode === 2)
    or (bit 4 and mode === 1)
    or (bit 3 and mode === 0)
if fire and statIrqLine is false:
  call onStat
statIrqLine = fire
```

`statIrqLine` starts false. While `fire` stays true, later checks leave `onStat` alone. A check that finds `fire` false stores that, so the next rise calls `onStat` again.

`setMode` writes the mode and calls `checkStatIrq` only when the mode actually changes. The same mode returns first:

```text
if mode === next: return
mode = next
checkStatIrq()
```

`write(0xFF41)` stores bits 6–3 and leaves this check for later. `write(0xFF45)` stores `lyc` and calls `checkStatIrq`. The end of a line calls it too, after `ly` advances:

```text
ly += 1
if ly === 144:
  setMode(1)
  call onVBlank
  checkStatIrq()
if ly >= 154:
  ly = 0
  windowLine = 0
  setMode(2)
checkStatIrq()
```

The HBlank test uses bit 3, mask `0x08`. A fresh `Ppu` has mode 2, `ly` 0, `lyc` 0, and `stat` `0x85`. `lcdc` is set to `0x80` and `onStat` is assigned. `write(0xFF41, 0x08)` sets bit 3. `step(252)` walks the line. Dots `1–79` are mode 2, and `setMode(2)` returns before `checkStatIrq`. Dot 80 enters mode 3. Bit 3 is set and the mode is 3, so `fire` is false. Dot 252 enters mode 0, `fire` becomes true, and `onStat` runs once. Dots `253–455` call `setMode(0)`, which returns before another check. The test’s `step(203)` after `step(252)` is those remaining HBlank dots. `ly` is 0, the mode bits are 0, and the call count is 1.

## The tests

`line(ppu, ly)` is `framebuffer` from `ly * 160` through 159 bytes later. The default `ly` is 0. `oam(bus, index, y, x, tile, flags)` writes those four bytes at `0xFE00 + index * 4`.

The DMA test writes `bus.wram[i] = i & 0xff` for `i` from 0 through `0x9F`, constructs a `Ppu` on that bus, and calls `ppu.doDma(0xc0, bus)`. `bus.read(0xFE00)` is 0, `bus.read(0xFE10)` is `0x10`, and `bus.read(0xFE9F)` is `0x9F`.

The window test fills every tile-0 row with `0xFF, 0x00`, fills `vram[16]` through `vram[31]` with `0xFF`, and writes `1` to `vram[0x1C00]` through `vram[0x1C1F]`. It sets `lcdc = 0xF1`, `bgp = 0xE4`, `wy = 0`, and `wx = 15`, then calls `step(252)`. Pixels `0–7` are shade 1, pixels `8–159` are shade 3, and `ly` is 0.

The window-line test writes `vram[16] = 0xFF`, `vram[17] = 0xFF`, `vram[18] = 0x00`, and `vram[19] = 0xFF`, and writes `1` across `vram[0x1C00]` through `vram[0x1C1F]`. It sets `lcdc = 0xF1`, `bgp = 0xE4`, `wy = 1`, and `wx = 7`, then calls `step(456 * 2 + 252)`. `ly` is 2. Line 0 is shade 0, line 1 is shade 3, and line 2 is shade 2, each across all 160 pixels.

The palette test writes `vram[0] = 0x80` and `vram[1] = 0x00`, then `oam(bus, 0, 16, 8, 0, 0x00)` and `oam(bus, 1, 16, 16, 0, 0x10)`. It sets `lcdc = 0x82`, `obp0 = 0xE4`, and `obp1 = 0x08`, then calls `step(252)`. Pixel 0 is 1, pixels `1–7` are 0, pixel 8 is 2, pixels `9–15` are 0, and pixel 16 is 0.

The flip test builds two PPUs. The X case writes `vram[0] = 0x80` and `vram[1] = 0x00`, calls `oam(bus, 0, 16, 8, 0, 0x20)`, sets `lcdc = 0x82` and `obp0 = 0xE4`, and calls `step(252)`. Pixels `0–7` are `[0, 0, 0, 0, 0, 0, 0, 1]`. The Y case writes `vram[0] = 0xFF`, `vram[1] = 0x00`, `vram[14] = 0xFF`, and `vram[15] = 0xFF`, calls `oam(bus, 0, 16, 8, 0, 0x40)`, uses the same `lcdc` and `obp0`, and calls `step(252)`. Pixels `0–7` are shade 3.

The behind-background test fills `vram[16]` through `vram[31]` with `0xFF` and fills tile 2, from `vram[32]`, with `0xFF, 0x00` on every row. It sets `vram[0x1800] = 1`, calls `oam(bus, 0, 16, 8, 2, 0x80)` and `oam(bus, 1, 16, 16, 2, 0x80)`, sets `lcdc = 0x93`, `bgp = 0xE4`, and `obp0 = 0xE4`, and calls `step(252)`. Pixels `0–7` are shade 3 and pixels `8–15` are shade 1.

The behind-window test fills tile 1 and tile 2 the same way, writes `1` across `vram[0x1C00]` through `vram[0x1C1F]`, and calls `oam(bus, 0, 16, 8, 2, 0x80)`. It sets `lcdc = 0xF3`, `bgp = 0xE4`, `obp0 = 0xE4`, `wy = 0`, and `wx = 7`, then calls `step(252)`. Pixels `0–7` are shade 3.

The ten-sprite test writes `vram[0] = 0x80` and `vram[1] = 0x80`, then `oam(bus, i, 16, 8 + i, 0, 0)` for `i` from 0 through 10. It sets `lcdc = 0x82` and `obp0 = 0xE4` and calls `step(252)`. Pixels `0–9` are shade 3 and pixel 10 is 0.

The order test fills tile 0 with `0xFF` and tile 1 with `0xFF, 0x00` on every row. The first `Ppu` calls `oam(bus, 0, 16, 8, 1, 0)` and `oam(bus, 1, 16, 12, 0, 0)`, sets `lcdc = 0x82` and `obp0 = 0xE4`, and calls `step(252)`. Pixels `0–7` are shade 1, pixels `8–11` are shade 3, and pixel 12 is 0. The second `Ppu` uses the same tiles, `lcdc`, and `obp0`, calls `oam(bus, 0, 16, 8, 0, 0)` and `oam(bus, 1, 16, 8, 1, 0)`, and calls `step(252)`. Pixels `0–7` are shade 1.

The height-16 test writes `vram[0] = 0xFF`, `vram[1] = 0xFF`, `vram[16] = 0xFF`, and `vram[17] = 0x00`, and calls `oam(bus, 0, 16, 8, 1, 0)`. It sets `lcdc = 0x86` and `obp0 = 0xE4`. `step(252)` leaves `framebuffer[0]` at 3. `step(456 * 8)` leaves `ly` at 8 and `framebuffer[8 * 160]` at 1.

The STAT test sets `lcdc = 0x80`, assigns `onStat` to a `vi.fn()`, and calls `write(0xFF41, 0x08)`. `step(252)` leaves `ly` at 0, `read(0xFF41) & 3` at 0, and the callback at one call. `step(203)` leaves `ly` at 0, the mode bits at 0, and the callback at one call.

## Files to edit

- `src/ppu/ppu.ts`
