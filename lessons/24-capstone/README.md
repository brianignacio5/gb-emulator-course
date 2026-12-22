# Lesson 24: Capstone

Lessons 00–23 built the pieces: the bus, the cartridge, the CPU, interrupts, the timer, the joypad, the PPU, the APU, and the canvas. This lesson is the wired `Emulator`, save RAM, and the limits of this course.

`loadRom`, `stepInstruction`, and `stepFrame` run those pieces as one machine. `getFramebuffer` is the picture the canvas draws. `getSaveRam` is the battery RAM a save file stores. The reference wiring is `solutions/complete/emulator.ts`.

Pan Docs for the header bytes below: https://gbdev.io/pandocs/The_Cartridge_Header.html

## The machine

`loadRom(rom)` calls `createCartridge(rom)` and stores the cartridge on the emulator and on `bus.cartridge`. It then calls `cpu.resetPostBoot()`, so `pc` is `0x0100` and the registers hold the post-boot DMG values. It sets `cpu.ime` to false, `interrupts.ie` to `0`, and `interrupts.ifFlag` to `0x01`, and copies IE and IF onto the bus. It zeroes the frame cycle counter. It sets `ppu.lcdc` to `0x91`, `ppu.stat` to `0x85`, and `ppu.bgp` to `0xFC`.

`stepInstruction` copies IE and IF from the bus into the interrupt controller, calls `cpu.step()`, then copies IE from the bus so a CPU write to `0xFFFF` sticks. If the CPU changed IF at `0xFF0F`, that bus value is copied too; otherwise the controller keeps the IF value after an interrupt acknowledge. It then passes that T-cycle count to `timer.step`, `ppu.step`, and `apu.step`. It writes IE and IF back to the bus, adds the count to the frame cycle counter, and returns the count.

`stepFrame` calls `stepInstruction` while the counter is below 70224, then subtracts 70224. Lesson 15’s frame is `154 * 456` dots, which is 70224 T-cycles. A ROM whose bytes are `0x00` spends that frame on `NOP`. The call returns once the counter has covered one frame. Cycles past 70224 stay in the counter as the start of the next frame.

`getFramebuffer` returns `ppu.framebuffer`. The buffer length is `160 * 144`. `stepInstruction` and `stepFrame` leave that length in place.

## Save RAM

`getSaveRam` returns `this.cartridge?.saveRam ?? null`.

`RomOnlyCartridge` has no `saveRam`. A ROM-only image takes the `?? null` path, and `getSaveRam()` is `null`.

On `Mbc1Cartridge`, `saveRam` is the cartridge RAM `Uint8Array`. That array is the live RAM. A write to `0xA000–0xBFFF` while RAM is enabled stores the byte in the same buffer `getSaveRam()` returns. Restoring a save is copying bytes into that buffer.

RAM enables when a write in `0x0000–0x1FFF` has low nibble `0xA`. The bus forwards `0x0000–0x7FFF` and `0xA000–0xBFFF` to the cartridge, so `bus.write` reaches the mapper.

`ROM_BANKS` and `RAM_SIZE_BYTES` in `src/cartridge/header.ts` decode the size bytes. `createCartridge` maps cart types `0x01–0x03` to `Mbc1Cartridge` and passes `header.romBanks` and `header.ramSizeBytes`.

| Address | Value | `header.ts` |
| --- | --- | --- |
| `0x147` | `0x00` | ROM only |
| `0x147` | `0x03` | MBC1 + RAM + battery |
| `0x148` | `0x00` | 2 ROM banks, `2 * 0x4000` bytes |
| `0x148` | `0x02` | 8 ROM banks, `8 * 0x4000` bytes |
| `0x149` | `0x00` | 0 bytes of RAM |
| `0x149` | `0x02` | 8 KiB of RAM (`8 * 1024`) |

An image that claims 8 banks is `8 * 0x4000` bytes long. The byte at `0x100` in these tests is `0x00`, a `NOP`, which is the first instruction `resetPostBoot` fetches.

## Accuracy notes

- The PPU is a scanline PPU, not a pixel FIFO. Mid-scanline effects can differ.
- MBC3 RTC is the simple register surface from lesson 19: a live read of the five registers (RAM banks `0x08–0x0C`).
- The serial link is not emulated.
- The boot ROM is skipped. `loadRom` uses `resetPostBoot`.

## The tests

Each emulator test builds a fresh `Emulator` and calls `loadRom` before any other call on that emulator.

The IE test builds `new Uint8Array(0x8000)`. It sets `rom[0x100] = 0xe0`, `rom[0x101] = 0xff` (`LDH (FF), A`), `rom[0x147] = 0x00`, `rom[0x148] = 0x00`, and `rom[0x149] = 0x00`. `resetPostBoot` leaves `A` at `0x01`. After `loadRom` and one `stepInstruction()`, `expect(emu.bus.read(0xffff)).toBe(0x01)`.

The IF test builds `new Uint8Array(0x8000)`. It sets `rom[0x100] = 0xaf` (`XOR A`), `rom[0x101] = 0xe0`, `rom[0x102] = 0x0f` (`LDH (0F), A`), `rom[0x147] = 0x00`, `rom[0x148] = 0x00`, and `rom[0x149] = 0x00`. `loadRom` plants `ifFlag = 0x01`. After two `stepInstruction()` calls, `expect(emu.bus.read(0xff0f)).toBe(0xe0)`.

The ROM-only test builds `new Uint8Array(0x8000)`. It sets `rom[0x100] = 0x00`, `rom[0x147] = 0x00`, `rom[0x148] = 0x00`, and `rom[0x149] = 0x00`. The loop `for (let i = 0; i < 10; i++) rom[0x134 + i] = 'CAPSTONE'.charCodeAt(i) || 0` writes the title. `'CAPSTONE'` is eight characters, so indexes 8 and 9 store `0`. `loadRom` then `stepInstruction`. `expect(emu.getFramebuffer().length).toBe(160 * 144)`.

The frame test builds that same `0x8000` image, title loop included. `loadRom` then `stepFrame()`. `stepFrame` runs one frame of `NOP`s, 70224 cycles, and returns. `expect(emu.getFramebuffer().length).toBe(160 * 144)`.

The save test builds `new Uint8Array(8 * 0x4000)`. It sets `rom[0x100] = 0x00`, `rom[0x147] = 0x03`, `rom[0x148] = 0x02`, and `rom[0x149] = 0x02`. After `loadRom`, `emu.bus.write(0x0000, 0x0A)` enables RAM and `emu.bus.write(0xA000, 0x55)` stores `0x55` at the start of that RAM. `const save = emu.getSaveRam()`, then `expect(save).not.toBeNull()` and `expect(save![0]).toBe(0x55)`.

The README test resolves `lessons/24-capstone/README.md` from the test file. `expect(existsSync(readme)).toBe(true)`. It reads the file as UTF-8 and `expect(text.toLowerCase()).toContain('scanline')`.

## Playing a ROM

`npm run dev` serves `index.html`. The page is a 160×144 canvas and a file input, and the script tag loads `src/ui/main.ts`. Put a ROM you legally own in `roms/` and choose that file in the page. `main.ts` passes the file bytes to `loadRom`. Each animation frame calls `stepFrame`, draws `getFramebuffer()` onto the canvas, and maps the keyboard through `setButton`: arrow keys are the D-pad, Z is A, X is B, Enter is Start, and Shift is Select. The working UI is `solutions/complete/ui/main.ts`.

Optional Blargg and Mooneye ROMs go under `fixtures/blargg/`.

Homebrew is listed at https://gbdev.io/.

## Files to edit

- `src/emulator.ts`
- `src/ui/main.ts`
