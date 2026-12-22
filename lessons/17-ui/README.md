# Lesson 17: Canvas UI

Earlier lessons left the CPU, the bus, the PPU, the timer, the joypad, and the interrupt controller as separate objects. This lesson adds one `Emulator` run loop that steps them for a frame, and the canvas page that shows the framebuffer and feeds the keyboard to the joypad.

The run loop lives in `solutions/complete/emulator.ts`. The page lives in `solutions/17-ui/ui/main.ts`, which matches `solutions/complete/ui/main.ts`.

## Constructor

`new Emulator()` builds `Bus`, `InterruptController`, `Timer`, `Joypad`, and `Apu`, then `Ppu(bus)` and `Cpu(bus, interrupts)`.

Four hooks request interrupts through the controller from lesson 09:

| Hook | Call |
| --- | --- |
| `timer.onOverflow` | `interrupts.request(INT_TIMER)` |
| `joypad.onInterrupt` | `interrupts.request(INT_JOYPAD)` |
| `ppu.onVBlank` | `interrupts.request(INT_VBLANK)` |
| `ppu.onStat` | `interrupts.request(INT_STAT)` |

`INT_VBLANK` is bit 0, `INT_STAT` is bit 1, `INT_TIMER` is bit 2, and `INT_JOYPAD` is bit 4.

`bus.handlers` forwards I/O into those objects:

| Handler | Body |
| --- | --- |
| `readJoypad` | `joypad.readP1()` |
| `writeJoypad` | `joypad.writeP1(value)` |
| `readTimer` | `timer.read(addr)` |
| `writeTimer` | `timer.write(addr, value)` |
| `readPpu` | `ppu.read(addr)` |
| `writePpu` | `ppu.write(addr, value)` |
| `readApu` | `apu.read(addr)` |
| `writeApu` | `apu.write(addr, value)` |
| `onDma` | `ppu.doDma(page, bus)` |

In `solutions/complete/memory/bus.ts`, a write to `0xff00` calls `writeJoypad` and a read of `0xff00` returns `readJoypad`. The same bus routes the timer (`0xff04`–`0xff07`), the APU (`0xff10`–`0xff3f`), the PPU (`0xff40`–`0xff4b`), and DMA (`0xff46`, which calls `onDma` with the written page).

`getFramebuffer()` returns `ppu.framebuffer`, a `Uint8Array` of `160 * 144` bytes created with the PPU. `getSaveRam()` returns `cartridge.saveRam` when the cartridge has that field, and `null` when `cartridge` is null or the field is absent. A cartridge type of `0x00` is ROM-only and has no save RAM, so `getSaveRam()` is `null` after the test ROM loads.

## `loadRom`

`loadRom` skips the boot ROM. It plants the post-boot DMG state and hands the cartridge to the bus.

```text
cartridge = createCartridge(rom)
bus.cartridge = cartridge
cpu.resetPostBoot()
cpu.ime = false
interrupts.ie = 0
interrupts.ifFlag = 0x01
push IE and IF onto the bus
cyclesThisFrame = 0
ppu.lcdc = 0x91
ppu.stat = 0x85
ppu.bgp = 0xfc
```

`resetPostBoot` writes the register file and clears IME, halt, the EI delay, and the pending-IME flag. `loadRom` sets `cpu.ime = false` again after that call.

| Register | Value |
| --- | --- |
| AF | `0x01b0` |
| BC | `0x0013` |
| DE | `0x00d8` |
| HL | `0x014d` |
| SP | `0xfffe` |
| PC | `0x0100` |

Header byte `0x147` is the cartridge type. `0x00` selects a ROM-only cartridge. Header byte `0x148` is the ROM size code. `0x00` means two 16KB banks, 32KB, which is the `0x8000`-byte buffer the test builds. Execution starts at PC `0x0100`, so the opcode at `rom[0x100]` is the first instruction.

`ifFlag = 0x01` sets the VBlank request bit. IE is 0 and IME is false, so that bit waits.

## `stepInstruction`

Each call copies IE and IF from the bus, runs one instruction, keeps CPU writes to `0xFFFF` and `0xFF0F`, keeps an interrupt acknowledge on the controller, catches the other chips up, and copies IE and IF back.

```text
interrupts.ie = bus.ie
interrupts.ifFlag = bus.ifFlag & 0x1f
ifBefore = bus.ifFlag & 0x1f
cycles = cpu.step()
interrupts.ie = bus.ie
if bus.ifFlag & 0x1f changed from ifBefore:
  interrupts.ifFlag = bus.ifFlag & 0x1f
timer.step(cycles)
ppu.step(cycles)
apu.step(cycles)
bus.ie = interrupts.ie
bus.ifFlag = interrupts.ifFlag
cyclesThisFrame += cycles
return cycles
```

The CPU writes IE and IF on the bus. Servicing an interrupt clears the IF bit on the controller. Copying IF back from the bus only when that register changed keeps both kinds of update.

The CPU finishes the instruction, and then the timer, the PPU, and the APU each step that same cycle count. `solutions/complete/apu/apu.ts` advances the mixer inside `step`. The `Apu` class in `src/apu/apu.ts` throws from `step` until lesson 20, so a `stepInstruction` aimed at `src` stops inside that throw. The return value recorded in the tests is what `solutions/complete` produces.

Opcode `0x00` is NOP and takes 4 T-cycles. With the test ROM, PC is `0x0100` and that byte is `0x00`, so the first `stepInstruction()` returns `4`.

## `stepFrame`

One frame is 70224 T-cycles, the `154 * 456` dots from lesson 15.

```text
while cyclesThisFrame < 70224:
  stepInstruction()
cyclesThisFrame -= 70224
```

The loop stops once the counter has reached 70224. The instruction that crosses that line stays fully executed, and the extra cycles remain in `cyclesThisFrame` for the next frame. A ROM of NOPs is 4 cycles each. From a counter of 0, `70224 / 4` instructions land on 70224 exactly, and the subtraction leaves 0.

## `setButton`

`setButton(button, down)` calls `joypad.setButton(button, down)`. The button names are `right`, `left`, `up`, `down`, `a`, `b`, `select`, and `start`. Lesson 12's `setButton` calls `onInterrupt` on a released-to-pressed edge, and the constructor points that hook at `INT_JOYPAD`.

`P1` (`0xff00`) is active-low, from lesson 12. `writeP1` stores `value & 0x30`. Bit 5 clear selects the action buttons. Bit 4 clear selects the d-pad. `readP1` returns `0xc0 | select | low`, where `low` starts at `0x0f` and a pressed button clears its bit. A is bit 0 of the action-button group.

Writing `0x10` stores select `0x10`: bit 5 clear selects the action buttons, and bit 4 set leaves the d-pad group unselected. With A released, `low` is `0x0f` and the read is `0xc0 | 0x10 | 0x0f`, which is `0xdf`. With A held, bit 0 clears and the read is `0xde`. Releasing A restores `0xdf`.

## The page

`src/ui/main.ts` exports `boot`. When `document` exists, a document that is still loading waits for `DOMContentLoaded`; otherwise `boot` runs immediately.

`boot` reads canvas `#screen`. A missing canvas logs `Missing #screen canvas` and returns. The bitmap is 160 by 144. `SCALE` is 4, so the inline style sets the CSS size to 640 by 576 pixels and `imageRendering` to `pixelated`. The stylesheet in `index.html` also gives `canvas` a width of 480px and a height of 432px. The inline width, height, and `imageRendering` from `boot` are the values this lesson applies.

The four DMG shades, indexed by `framebuffer[i] & 3`:

| Index | R | G | B |
| --- | --- | --- | --- |
| 0 | 224 | 248 | 208 |
| 1 | 136 | 192 | 112 |
| 2 | 52 | 104 | 86 |
| 3 | 8 | 24 | 32 |

`draw` builds one `ImageData` of 160 by 144 and writes every framebuffer byte into it:

```text
shade = framebuffer[i] & 3
rgb = COLORS[shade]
image.data[i * 4]     = rgb[0]
image.data[i * 4 + 1] = rgb[1]
image.data[i * 4 + 2] = rgb[2]
image.data[i * 4 + 3] = 255
putImageData(image, 0, 0)
```

`boot` constructs `createAudioPump(() => emu.apu.drainSamples())` from `./audio.js`. The import is part of this lesson. Lesson 23 implements the pump. `src/ui/audio.ts` throws from `createAudioPump` until that lesson. `solutions/complete/ui/audio.ts` returns a pump whose `resume` and `pump` return immediately when `AudioContext` is missing. `running` starts false.

```text
frame:
  if running:
    emu.stepFrame()
    audio.pump()
    draw()
  requestAnimationFrame(frame)
```

`boot` schedules the first `requestAnimationFrame(frame)` before it attaches the file and key listeners. The callback keeps scheduling itself. When `running` is false, the callback only schedules the next frame.

`#rom` listens for `change`. The handler reads `files[0]`, returns when that file is absent, and otherwise turns `arrayBuffer()` into a `Uint8Array`, calls `emu.loadRom`, calls `audio.resume()`, and sets `running` to true.

`index.html` includes button `#mute`. Lesson 23 wires that button. `solutions/17-ui/ui/main.ts` calls `audio.pump()` on every running frame. A mute flag that skips `audio.pump` can sit beside that call.

Keyboard codes map to joypad buttons:

| `e.code` | Button |
| --- | --- |
| `ArrowRight` | `right` |
| `ArrowLeft` | `left` |
| `ArrowUp` | `up` |
| `ArrowDown` | `down` |
| `KeyZ`, `KeyA` | `a` |
| `KeyX`, `KeyS` | `b` |
| `Enter` | `start` |
| `ShiftRight`, `Backspace` | `select` |

`keydown` and `keyup` look up `e.code`. A code absent from the table returns immediately. A mapped `keydown` calls `preventDefault`, then `emu.setButton(button, true)`, then `audio.resume()`. A mapped `keyup` calls `preventDefault`, then `emu.setButton(button, false)`. The hint already in `index.html` names the arrow keys, Z, X, Enter, and Shift.

## The tests

The tests run in Node. They construct an `Emulator`, read `0xff00`, and read the text of `index.html`.

`loadNopRom` builds `new Uint8Array(0x8000)`, assigns `rom[0x100] = 0x00`, `rom[0x147] = 0x00`, and `rom[0x148] = 0x00`, then calls `emu.loadRom(rom)`. A `Uint8Array` of that length starts filled with `0x00`, so those three stores keep the NOP, the ROM-only type, and the 32KB size code.

The first test calls `new Emulator()` and expects `getFramebuffer().length` to be `160 * 144`. It expects `typeof stepFrame` to be `'function'`.

The second test resolves `index.html` as `path.resolve(__dirname, '../../index.html')`, two directories above `tests/lessons/17-ui.test.ts`, and expects `existsSync` on that path to be `true`.

The third test calls `loadNopRom` and expects `stepInstruction()` to be `4`.

The fourth test builds `new Uint8Array(0x8000)`, sets `rom[0x100] = 0xe0`, `rom[0x101] = 0xff` (`LDH (FF), A`), `rom[0x147] = 0x00`, and `rom[0x148] = 0x00`. `resetPostBoot` leaves `A` at `0x01`. After `loadRom` and one `stepInstruction()`, `expect(emu.bus.read(0xffff)).toBe(0x01)`.

The fifth test builds `new Uint8Array(0x8000)`, sets `rom[0x100] = 0xaf` (`XOR A`), `rom[0x101] = 0xe0`, `rom[0x102] = 0x0f` (`LDH (0F), A`), `rom[0x147] = 0x00`, and `rom[0x148] = 0x00`. `loadRom` plants `ifFlag = 0x01`. After two `stepInstruction()` calls, `expect(emu.bus.read(0xff0f)).toBe(0xe0)`.

The sixth test calls `loadNopRom`, calls `stepFrame()`, and expects `getFramebuffer().length` to be `160 * 144`.

The seventh test calls `loadNopRom` on an `Emulator` cast to `WithButtons`, a type that adds `setButton(button, down)`. It calls `emu.bus.write(0xff00, 0x10)` and expects `emu.bus.read(0xff00)` to be `0xdf`. It calls `emu.setButton('a', true)` and expects the next read to be `0xde`. It calls `emu.setButton('a', false)` and expects the next read to be `0xdf`.

| After this call | `bus.read(0xff00)` |
| --- | --- |
| `bus.write(0xff00, 0x10)` | `0xdf` |
| `setButton('a', true)` | `0xde` |
| `setButton('a', false)` | `0xdf` |

The eighth test reads that same `index.html` path with `readFileSync` as `utf8`. It expects the text to contain `id="screen"` and `<script type="module" src="/src/ui/main.ts"></script>`.

## Files to edit

- `src/emulator.ts`
- `src/ui/main.ts`

Run `npm run test:lesson -- 17`. After the tests pass, `npm run dev` serves the page.
