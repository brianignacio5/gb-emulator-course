import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Emulator } from '@emu/emulator.js';
import type { Button } from '@emu/joypad/joypad.js';

type WithButtons = Emulator & {
  setButton(button: Button, down: boolean): void;
};

function loadNopRom(emu: Emulator): void {
  const rom = new Uint8Array(0x8000);
  rom[0x100] = 0x00;
  rom[0x147] = 0x00;
  rom[0x148] = 0x00;
  emu.loadRom(rom);
}

describe('lesson 17 — UI / emulator run loop', () => {
  it('emulator exposes framebuffer and stepFrame', () => {
    const emu = new Emulator();
    expect(emu.getFramebuffer().length).toBe(160 * 144);
    expect(typeof emu.stepFrame).toBe('function');
  });

  it('index.html exists for Vite', () => {
    expect(existsSync(path.resolve(__dirname, '../../index.html'))).toBe(true);
  });

  it('stepInstruction returns 4 for the NOP at 0x100', () => {
    const emu = new Emulator();
    loadNopRom(emu);
    expect(emu.stepInstruction()).toBe(4);
  });

  it('keeps a CPU write to IE at 0xFFFF', () => {
    const rom = new Uint8Array(0x8000);
    rom[0x100] = 0xe0; // LDH (FF), A
    rom[0x101] = 0xff;
    rom[0x147] = 0x00;
    rom[0x148] = 0x00;
    const emu = new Emulator();
    emu.loadRom(rom);
    emu.stepInstruction();
    expect(emu.bus.read(0xffff)).toBe(0x01);
  });

  it('keeps a CPU write to IF at 0xFF0F', () => {
    const rom = new Uint8Array(0x8000);
    rom[0x100] = 0xaf; // XOR A
    rom[0x101] = 0xe0; // LDH (0F), A
    rom[0x102] = 0x0f;
    rom[0x147] = 0x00;
    rom[0x148] = 0x00;
    const emu = new Emulator();
    emu.loadRom(rom);
    emu.stepInstruction();
    emu.stepInstruction();
    expect(emu.bus.read(0xff0f)).toBe(0xe0);
  });

  it('stepFrame keeps a 160 by 144 framebuffer', () => {
    const emu = new Emulator();
    loadNopRom(emu);
    emu.stepFrame();
    expect(emu.getFramebuffer().length).toBe(160 * 144);
  });

  it('setButton changes the byte read from 0xFF00', () => {
    const emu = new Emulator() as WithButtons;
    loadNopRom(emu);
    emu.bus.write(0xff00, 0x10);
    expect(emu.bus.read(0xff00)).toBe(0xdf);
    emu.setButton('a', true);
    expect(emu.bus.read(0xff00)).toBe(0xde);
    emu.setButton('a', false);
    expect(emu.bus.read(0xff00)).toBe(0xdf);
  });

  it('index.html names the canvas and the module script', () => {
    const html = readFileSync(path.resolve(__dirname, '../../index.html'), 'utf8');
    expect(html).toContain('id="screen"');
    expect(html).toContain('<script type="module" src="/src/ui/main.ts"></script>');
  });
});
