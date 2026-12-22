import { describe, expect, it } from 'vitest';
import { Emulator } from '@emu/emulator.js';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

describe('lesson 24 — capstone', () => {
  it('keeps a CPU write to IE at 0xFFFF', () => {
    const rom = new Uint8Array(0x8000);
    rom[0x100] = 0xe0; // LDH (FF), A
    rom[0x101] = 0xff;
    rom[0x147] = 0x00;
    rom[0x148] = 0x00;
    rom[0x149] = 0x00;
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
    rom[0x149] = 0x00;
    const emu = new Emulator();
    emu.loadRom(rom);
    emu.stepInstruction();
    emu.stepInstruction();
    expect(emu.bus.read(0xff0f)).toBe(0xe0);
  });

  it('emulator can load a synthetic ROM-only image', () => {
    const rom = new Uint8Array(0x8000);
    rom[0x100] = 0x00; // NOP
    rom[0x147] = 0x00;
    rom[0x148] = 0x00;
    rom[0x149] = 0x00;
    for (let i = 0; i < 10; i++) rom[0x134 + i] = 'CAPSTONE'.charCodeAt(i) || 0;
    const emu = new Emulator();
    emu.loadRom(rom);
    emu.stepInstruction();
    expect(emu.getFramebuffer().length).toBe(160 * 144);
  });

  it('stepFrame returns after one frame of NOPs', () => {
    const rom = new Uint8Array(0x8000);
    rom[0x100] = 0x00; // NOP
    rom[0x147] = 0x00;
    rom[0x148] = 0x00;
    rom[0x149] = 0x00;
    for (let i = 0; i < 10; i++) rom[0x134 + i] = 'CAPSTONE'.charCodeAt(i) || 0;
    const emu = new Emulator();
    emu.loadRom(rom);
    emu.stepFrame();
    expect(emu.getFramebuffer().length).toBe(160 * 144);
  });

  it('getSaveRam returns the MBC1 RAM buffer', () => {
    const rom = new Uint8Array(8 * 0x4000);
    rom[0x100] = 0x00;
    rom[0x147] = 0x03; // MBC1+RAM+BATTERY
    rom[0x148] = 0x02; // 8 banks
    rom[0x149] = 0x02; // 8 KiB RAM
    const emu = new Emulator();
    emu.loadRom(rom);
    emu.bus.write(0x0000, 0x0A);
    emu.bus.write(0xA000, 0x55);
    const save = emu.getSaveRam();
    expect(save).not.toBeNull();
    expect(save![0]).toBe(0x55);
  });

  it('documents accuracy notes in lesson 24', () => {
    const readme = path.resolve(__dirname, '../../lessons/24-capstone/README.md');
    expect(existsSync(readme)).toBe(true);
    const text = readFileSync(readme, 'utf8');
    expect(text.toLowerCase()).toContain('scanline');
  });
});
