# Task — Lesson 02

1. Implement `Bus.read` / `Bus.write` for the full memory map.
2. Mirror Echo RAM; return `0xFF` for `0xFEA0–0xFEFF`.
3. Delegate cartridge reads and writes for `0x0000–0x7FFF` and `0xA000–0xBFFF`.
4. Route `0xFF00–0xFF7F` through `handlers`: joypad `0xFF00`, timer `0xFF04–0xFF07`, IF `0xFF0F`, APU `0xFF10–0xFF3F`, DMA `0xFF46` (`onDma`, not `writePpu`), and PPU `0xFF40–0xFF4B`.
5. Run `npm run test:lesson -- 02`
