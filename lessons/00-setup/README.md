# Lesson 00: Project setup

Install dependencies, learn the folder layout, and read the emulator skeleton that already lives in `src/`. Later lessons fill that skeleton one piece at a time.

## Commands

```bash
npm install
npm run test:lesson -- 00
npm run test:solutions   # verify reference implementation
npm run dev              # canvas UI (from lesson 17)
```

`npm run test:lesson -- 00` runs `tests/lessons/00-setup.test.ts` against your `src/` tree. `npm run test:solutions` sets `USE_SOLUTIONS=1`, which points the `@emu` alias at `solutions/complete/` in `vitest.config.ts`. Use that command to confirm the reference emulator still passes.

## Layout

- `src/` — stubs you implement
- `lessons/` — theory + tasks
- `tests/lessons/` — Vitest suites
- `solutions/complete/` — full reference emulator
- `solutions/NN-*/` — per-lesson snapshots
- `roms/` — your `.gb` files (gitignored)
- `fixtures/` — tiny synthetic test data (optional Blargg ROMs go in `fixtures/blargg/`, which stays gitignored)

## How the course is wired

You implement files under `src/`. Tests import those files through the `@emu` alias. Lesson 01, for example, starts with:

```ts
import { Registers, FLAG_Z, FLAG_N, FLAG_H, FLAG_C } from '@emu/cpu/registers.js';
```

`vitest.config.ts` maps `@emu` to `src/` unless `USE_SOLUTIONS=1`.

The project is TypeScript with `"module": "ESNext"` in `tsconfig.json`. Local imports end in `.js` even though the files on disk are `.ts`. `src/cpu/cpu.ts` imports `./registers.js` for that reason.

The browser page is already built. `index.html` has canvas `#screen`, ROM input `#rom`, a mute button, and a script tag that loads `/src/ui/main.ts`. `src/ui/main.ts` is a stub until lesson 17. `npm run dev` becomes useful from that lesson onward.

Unimplemented methods throw `TODO: lesson-NN`. That throw is expected. Lesson 00 checks that the course folders exist and that `wrap8` / `wrap16` in `src/types.ts` wrap correctly.

## Shared contracts in `src/types.ts`

`src/types.ts` is already complete. Every later module imports from it.

| Export | Role |
| --- | --- |
| `u8`, `u16` | Numbers that stand for 8-bit and 16-bit values |
| `wrap8`, `wrap16` | Mask a number to 8 or 16 bits (`n & 0xff`, `n & 0xffff`) |
| `bit`, `setBit` | Read or write one bit of a register or flag byte |
| `Memory` | `read(addr)` and `write(addr, value)` |
| `Clocked` | `step(cycles)` |

The CPU talks to memory through `Memory`. It calls `read` and `write` on whatever object it was given. In the finished machine that object is the `Bus`.

Timer, PPU, and APU each expose `step(cycles)`, matching `Clocked`. After `Cpu.step()` returns a T-cycle count, those chips advance by the same count.

## Module map

Every hardware piece already has a class, fields, and method signatures. You fill the bodies.

| File | What is already there | Lesson that fills it |
| --- | --- | --- |
| `src/types.ts` | Helpers and `Memory` / `Clocked` | complete |
| `src/cpu/registers.ts` | Eight 8-bit registers, `SP`, `PC`, flag constants | 01 |
| `src/memory/bus.ts` | RAM arrays, `CartridgeLike`, `IoHandlers` | 02 |
| `src/cartridge/header.ts` | `CartridgeHeader` shape | 03 |
| `src/cartridge/romOnly.ts` | `RomOnlyCartridge` | 03 |
| `src/cartridge/index.ts` | `createCartridge` factory | 03, then 18–19 |
| `src/cpu/cpu.ts` | `Registers`, `ime`, `halt`, `resetPostBoot` | 04–09 |
| `src/interrupts/interrupts.ts` | Bit constants, `getIe` / `setIe` / `getIf` / `setIf` | 09 |
| `src/timer/timer.ts` | `tima`, `tma`, `tac`, `onOverflow` | 11 |
| `src/joypad/joypad.ts` | `Button` names, `onInterrupt` | 12 |
| `src/ppu/tiles.ts` | `decodeTileRow`, `decodeTile`, `applyPalette` signatures | 13 |
| `src/ppu/ppu.ts` | LCD registers, `160 * 144` framebuffer, VBlank/STAT hooks | 14–16 |
| `src/emulator.ts` | Owns every chip; `getFramebuffer` and `getSaveRam` work | 17, 24 |
| `src/ui/main.ts` | Logs a stub message | 17 |
| `src/cartridge/mbc1.ts` | `Mbc1Cartridge` | 18 |
| `src/cartridge/mbc2.ts`, `mbc3.ts` | `Mbc2Cartridge`, `Mbc3Cartridge` | 19 |
| `src/apu/apu.ts` | Sample rate and left/right buffers | 20–22 |
| `src/ui/audio.ts` | `createAudioPump` signature | 23 |

Leave the fields that already exist. `Bus` already allocates `vram`, `wram`, `oam`, `hram`, and `io`. `Ppu` already starts with post-boot LCD values and a framebuffer of `160 * 144` bytes. `Cpu` already owns a `Registers` instance. `Emulator` already constructs `Bus`, `InterruptController`, `Timer`, `Joypad`, `Apu`, `Ppu(bus)`, and `Cpu(bus, interrupts)`.

`getFramebuffer()` already returns `ppu.framebuffer`. `getSaveRam()` already returns `cartridge.saveRam` when a cartridge is present.

## How the finished machine fits together

The root README shows the same picture in a shorter form. This is the intended data flow once later lessons fill the stubs.

```mermaid
flowchart TB
  UI["UI main.ts"] --> Emu["Emulator"]
  Emu --> CPU["Cpu"]
  Emu --> Bus["Bus"]
  CPU -->|"Memory.read/write"| Bus
  Bus --> Cart["Cartridge"]
  Bus --> RAM["VRAM WRAM OAM HRAM"]
  Bus -->|"IoHandlers"| Chips["Timer PPU APU Joypad"]
  CPU --> IRQ["InterruptController"]
  Chips -->|"onVBlank onOverflow onInterrupt"| IRQ
```

`Emulator` in `src/emulator.ts` is the orchestrator. Its constructor creates the objects. Lesson 17 connects the interrupt hooks and `bus.handlers`, then implements `loadRom`, `stepInstruction`, and `stepFrame`.

The CPU reaches every address through `Memory.read` and `Memory.write`. `Bus` routes those addresses. Cartridge windows go to `cartridge`. RAM windows go to the arrays on `Bus`. I/O windows go through `handlers`, which later point at the timer, PPU, APU, and joypad.

After each instruction, `stepInstruction` passes the returned T-cycle count to `timer.step`, `ppu.step`, and `apu.step`. That is why `Clocked.step(cycles)` exists.

Until lesson 17, tests construct `Bus`, `Cpu`, `Ppu`, and the other chips directly. Early lessons can pass while `Emulator.loadRom` and `Emulator.stepInstruction` still throw.

## How to read a stub

Open `src/memory/bus.ts`. The class, the RAM fields, `cartridge`, `handlers`, and the `read` / `write` signatures are the API tests call. The `throw new Error('TODO: lesson-02 ...')` lines are the work for lesson 02.

The same pattern repeats across `src/`. Comments name the lesson. Method signatures stay stable so tests can import them from lesson 00 onward.

When you are stuck, compare with `solutions/NN-*/` for that lesson, or with the full tree in `solutions/complete/`.

## Files to edit

None yet — confirm the project runs, then read the architecture above before lesson 01.
