import { describe, expect, it, vi } from 'vitest';
import { Bus } from '@emu/memory/bus.js';
import { Ppu } from '@emu/ppu/ppu.js';

function fresh(): Ppu {
  const ppu = new Ppu(new Bus());
  ppu.lcdc = 0x80;
  return ppu;
}

function stat(ppu: Ppu): number {
  return ppu.read(0xff41);
}

describe('lesson 15 — PPU timing & STAT', () => {
  it('advances LY one line per 456 dots and wraps the frame', () => {
    const line = fresh();
    line.step(455);
    expect(line.ly).toBe(0);
    line.step(1);
    expect(line.ly).toBe(1);

    const ten = fresh();
    ten.step(456 * 10);
    expect(ten.ly).toBe(10);

    const frame = fresh();
    frame.step(456 * 154);
    expect(frame.ly).toBe(0);
  });

  it('reports OAM, transfer, and HBlank on a visible line', () => {
    const ppu = fresh();
    ppu.step(79);
    expect(stat(ppu) & 3).toBe(2);
    expect(ppu.ly).toBe(0);

    ppu.step(1);
    expect(stat(ppu) & 3).toBe(3);

    ppu.step(172);
    expect(stat(ppu) & 3).toBe(0);
    expect(ppu.ly).toBe(0);
  });

  it('enters VBlank once at line 144 and wraps after line 153', () => {
    const ppu = fresh();
    const vb = vi.fn();
    ppu.onVBlank = vb;
    ppu.step(456 * 144);
    expect(ppu.ly).toBe(144);
    expect(stat(ppu) & 3).toBe(1);
    expect(vb).toHaveBeenCalledTimes(1);

    ppu.step(456 * 9);
    expect(ppu.ly).toBe(153);
    expect(stat(ppu) & 3).toBe(1);
    expect(vb).toHaveBeenCalledTimes(1);

    ppu.step(456);
    expect(ppu.ly).toBe(0);
    expect(stat(ppu) & 3).toBe(2);
  });

  it('sets the coincidence flag from LY and LYC', () => {
    const ppu = fresh();
    ppu.write(0xff45, 5);
    ppu.step(456 * 4);
    expect(ppu.ly).toBe(4);
    expect(stat(ppu) & 0x04).toBe(0);

    ppu.step(456);
    expect(ppu.ly).toBe(5);
    expect(stat(ppu) & 0x04).toBe(0x04);

    const written = fresh();
    written.step(456);
    expect(written.ly).toBe(1);
    expect(stat(written) & 0x04).toBe(0);
    written.write(0xff45, 1);
    expect(stat(written) & 0x04).toBe(0x04);
  });

  it('keeps mode bits across a STAT write and ignores writes to LY', () => {
    const ppu = fresh();
    ppu.write(0xff41, 0xff);
    const value = stat(ppu);
    expect(value & 0x80).toBe(0x80);
    expect(value & 0x78).toBe(0x78);
    expect(value & 0x03).toBe(2);

    ppu.write(0xff44, 0x99);
    expect(ppu.read(0xff44)).toBe(ppu.ly);
  });

  it('resets the frame when the LCD turns off', () => {
    const ppu = fresh();
    ppu.step(400);
    expect(ppu.ly).toBe(0);

    ppu.write(0xff40, 0x00);
    expect(ppu.read(0xff44)).toBe(0);
    expect(stat(ppu) & 3).toBe(0);

    ppu.step(456 * 10);
    expect(ppu.ly).toBe(0);

    ppu.write(0xff40, 0x80);
    ppu.step(100);
    expect(ppu.ly).toBe(0);
  });
});
