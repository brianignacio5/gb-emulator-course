import { describe, expect, it, vi } from 'vitest';
import { Bus } from '@emu/memory/bus.js';
import { Ppu } from '@emu/ppu/ppu.js';

function line(ppu: Ppu, ly = 0): number[] {
  const start = ly * 160;
  return [...ppu.framebuffer.slice(start, start + 160)];
}

function oam(bus: Bus, index: number, y: number, x: number, tile: number, flags: number): void {
  const base = 0xfe00 + index * 4;
  bus.write(base, y);
  bus.write(base + 1, x);
  bus.write(base + 2, tile);
  bus.write(base + 3, flags);
}

describe('lesson 16 — sprites & OAM DMA', () => {
  it('DMA copies 0xA0 bytes into OAM', () => {
    const bus = new Bus();
    for (let i = 0; i < 0xa0; i++) bus.wram[i] = i & 0xff;
    const ppu = new Ppu(bus);
    ppu.doDma(0xc0, bus); // from 0xC000
    expect(bus.read(0xfe00)).toBe(0);
    expect(bus.read(0xfe10)).toBe(0x10);
    expect(bus.read(0xfe9f)).toBe(0x9f);
  });

  it('draws the window over the background from WX - 7', () => {
    const bus = new Bus();
    for (let row = 0; row < 8; row++) {
      bus.vram[row * 2] = 0xff;
      bus.vram[row * 2 + 1] = 0x00;
    }
    for (let i = 0; i < 16; i++) bus.vram[16 + i] = 0xff;
    for (let i = 0; i < 32; i++) bus.vram[0x1c00 + i] = 1;

    const ppu = new Ppu(bus);
    ppu.lcdc = 0xf1;
    ppu.bgp = 0xe4;
    ppu.wy = 0;
    ppu.wx = 15;
    ppu.step(252);

    const pixels = line(ppu);
    expect(pixels.slice(0, 8)).toEqual(Array(8).fill(1));
    expect(pixels.slice(8)).toEqual(Array(152).fill(3));
    expect(ppu.ly).toBe(0);
  });

  it('advances the window line only on a line that plotted the window', () => {
    const bus = new Bus();
    bus.vram[16] = 0xff;
    bus.vram[17] = 0xff;
    bus.vram[18] = 0x00;
    bus.vram[19] = 0xff;
    for (let i = 0; i < 32; i++) bus.vram[0x1c00 + i] = 1;

    const ppu = new Ppu(bus);
    ppu.lcdc = 0xf1;
    ppu.bgp = 0xe4;
    ppu.wy = 1;
    ppu.wx = 7;
    ppu.step(456 * 2 + 252);

    expect(ppu.ly).toBe(2);
    expect(line(ppu, 0)).toEqual(Array(160).fill(0));
    expect(line(ppu, 1)).toEqual(Array(160).fill(3));
    expect(line(ppu, 2)).toEqual(Array(160).fill(2));
  });

  it('draws sprites with OBP0 and OBP1 and leaves color 0 transparent', () => {
    const bus = new Bus();
    bus.vram[0] = 0x80;
    bus.vram[1] = 0x00;
    oam(bus, 0, 16, 8, 0, 0x00);
    oam(bus, 1, 16, 16, 0, 0x10);

    const ppu = new Ppu(bus);
    ppu.lcdc = 0x82;
    ppu.obp0 = 0xe4;
    ppu.obp1 = 0x08;
    ppu.step(252);

    const pixels = line(ppu);
    expect(pixels[0]).toBe(1);
    expect(pixels.slice(1, 8)).toEqual(Array(7).fill(0));
    expect(pixels[8]).toBe(2);
    expect(pixels.slice(9, 16)).toEqual(Array(7).fill(0));
    expect(pixels[16]).toBe(0);
  });

  it('flips a sprite on X and on Y', () => {
    const xBus = new Bus();
    xBus.vram[0] = 0x80;
    xBus.vram[1] = 0x00;
    oam(xBus, 0, 16, 8, 0, 0x20);
    const flippedX = new Ppu(xBus);
    flippedX.lcdc = 0x82;
    flippedX.obp0 = 0xe4;
    flippedX.step(252);
    expect(line(flippedX).slice(0, 8)).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);

    const yBus = new Bus();
    yBus.vram[0] = 0xff;
    yBus.vram[1] = 0x00;
    yBus.vram[14] = 0xff;
    yBus.vram[15] = 0xff;
    oam(yBus, 0, 16, 8, 0, 0x40);
    const flippedY = new Ppu(yBus);
    flippedY.lcdc = 0x82;
    flippedY.obp0 = 0xe4;
    flippedY.step(252);
    expect(line(flippedY).slice(0, 8)).toEqual(Array(8).fill(3));
  });

  it('hides a behind sprite where the background color is non-zero', () => {
    const bus = new Bus();
    for (let i = 0; i < 16; i++) bus.vram[16 + i] = 0xff;
    for (let row = 0; row < 8; row++) {
      bus.vram[32 + row * 2] = 0xff;
      bus.vram[32 + row * 2 + 1] = 0x00;
    }
    bus.vram[0x1800] = 1;
    oam(bus, 0, 16, 8, 2, 0x80);
    oam(bus, 1, 16, 16, 2, 0x80);

    const ppu = new Ppu(bus);
    ppu.lcdc = 0x93;
    ppu.bgp = 0xe4;
    ppu.obp0 = 0xe4;
    ppu.step(252);

    const pixels = line(ppu);
    expect(pixels.slice(0, 8)).toEqual(Array(8).fill(3));
    expect(pixels.slice(8, 16)).toEqual(Array(8).fill(1));
  });

  it('hides a behind sprite on a non-zero window color', () => {
    const bus = new Bus();
    for (let i = 0; i < 16; i++) bus.vram[16 + i] = 0xff;
    for (let row = 0; row < 8; row++) {
      bus.vram[32 + row * 2] = 0xff;
      bus.vram[32 + row * 2 + 1] = 0x00;
    }
    for (let i = 0; i < 32; i++) bus.vram[0x1c00 + i] = 1;
    oam(bus, 0, 16, 8, 2, 0x80);

    const ppu = new Ppu(bus);
    ppu.lcdc = 0xf3;
    ppu.bgp = 0xe4;
    ppu.obp0 = 0xe4;
    ppu.wy = 0;
    ppu.wx = 7;
    ppu.step(252);

    expect(line(ppu).slice(0, 8)).toEqual(Array(8).fill(3));
  });

  it('draws at most 10 sprites on a line', () => {
    const bus = new Bus();
    bus.vram[0] = 0x80;
    bus.vram[1] = 0x80;
    for (let i = 0; i < 11; i++) oam(bus, i, 16, 8 + i, 0, 0);

    const ppu = new Ppu(bus);
    ppu.lcdc = 0x82;
    ppu.obp0 = 0xe4;
    ppu.step(252);

    const pixels = line(ppu);
    expect(pixels.slice(0, 10)).toEqual(Array(10).fill(3));
    expect(pixels[10]).toBe(0);
  });

  it('lets a smaller screen X overwrite a larger one, and a later equal X overwrite', () => {
    const overlap = new Bus();
    for (let i = 0; i < 16; i++) overlap.vram[i] = 0xff;
    for (let row = 0; row < 8; row++) {
      overlap.vram[16 + row * 2] = 0xff;
      overlap.vram[16 + row * 2 + 1] = 0x00;
    }
    oam(overlap, 0, 16, 8, 1, 0);
    oam(overlap, 1, 16, 12, 0, 0);
    const ordered = new Ppu(overlap);
    ordered.lcdc = 0x82;
    ordered.obp0 = 0xe4;
    ordered.step(252);
    const orderedLine = line(ordered);
    expect(orderedLine.slice(0, 8)).toEqual(Array(8).fill(1));
    expect(orderedLine.slice(8, 12)).toEqual(Array(4).fill(3));
    expect(orderedLine[12]).toBe(0);

    const tied = new Bus();
    for (let i = 0; i < 16; i++) tied.vram[i] = 0xff;
    for (let row = 0; row < 8; row++) {
      tied.vram[16 + row * 2] = 0xff;
      tied.vram[16 + row * 2 + 1] = 0x00;
    }
    oam(tied, 0, 16, 8, 0, 0);
    oam(tied, 1, 16, 8, 1, 0);
    const sameX = new Ppu(tied);
    sameX.lcdc = 0x82;
    sameX.obp0 = 0xe4;
    sameX.step(252);
    expect(line(sameX).slice(0, 8)).toEqual(Array(8).fill(1));
  });

  it('draws an 8x16 sprite from an even tile and the next tile', () => {
    const bus = new Bus();
    bus.vram[0] = 0xff;
    bus.vram[1] = 0xff;
    bus.vram[16] = 0xff;
    bus.vram[17] = 0x00;
    oam(bus, 0, 16, 8, 1, 0);

    const ppu = new Ppu(bus);
    ppu.lcdc = 0x86;
    ppu.obp0 = 0xe4;
    ppu.step(252);
    expect(ppu.framebuffer[0]).toBe(3);

    ppu.step(456 * 8);
    expect(ppu.ly).toBe(8);
    expect(ppu.framebuffer[8 * 160]).toBe(1);
  });

  it('calls onStat once when HBlank begins', () => {
    const ppu = new Ppu(new Bus());
    ppu.lcdc = 0x80;
    const statIrq = vi.fn();
    ppu.onStat = statIrq;
    ppu.write(0xff41, 0x08);

    ppu.step(252);
    expect(ppu.ly).toBe(0);
    expect(ppu.read(0xff41) & 3).toBe(0);
    expect(statIrq).toHaveBeenCalledTimes(1);

    ppu.step(203);
    expect(ppu.ly).toBe(0);
    expect(ppu.read(0xff41) & 3).toBe(0);
    expect(statIrq).toHaveBeenCalledTimes(1);
  });
});
