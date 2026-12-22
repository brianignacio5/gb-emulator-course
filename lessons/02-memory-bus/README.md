# Lesson 02: Memory bus

The Game Boy CPU sees one flat 16-bit address space. Your `Bus` routes each range to ROM, VRAM, WRAM, OAM, I/O, HRAM, or IE.

Pan Docs: https://gbdev.io/pandocs/Memory_Map.html

Echo RAM (`0xE000–0xFDFF`) mirrors `0xC000–0xDDFF`.

Cartridge reads and writes in `0x0000–0x7FFF` and `0xA000–0xBFFF` go to `cartridge.read` and `cartridge.write`. Writes in those windows include MBC register writes and cartridge RAM. A write to VRAM at `0x8000–0x9FFF` stays on the bus.

## I/O (`0xFF00–0xFF7F`)

Reads and writes in this window go through `handlers`. The written byte is still stored in `io`. A missing handler falls back to that stored byte, except `0xFF0F`, which is the interrupt flag.

| Address | Read | Write |
| --- | --- | --- |
| `0xFF00` | `readJoypad()` | `writeJoypad(value)` |
| `0xFF04`–`0xFF07` | `readTimer(addr)` | `writeTimer(addr, value)` |
| `0xFF0F` | `(ifFlag & 0x1F) \| 0xE0` | `ifFlag = value & 0x1F` |
| `0xFF10`–`0xFF3F` | `readApu(addr)` | `writeApu(addr, value)` |
| `0xFF46` | `readPpu(addr)` | `onDma(value)` |
| `0xFF40`–`0xFF4B` except `0xFF46` | `readPpu(addr)` | `writePpu(addr, value)` |

`0xFF46` sits inside the PPU range. A write there calls `onDma` and does not call `writePpu`. A read of `0xFF46` still calls `readPpu`.

## Files to edit

- `src/memory/bus.ts`
