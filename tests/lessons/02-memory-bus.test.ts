import { describe, expect, it } from 'vitest';
import { Bus } from '@emu/memory/bus.js';

describe('lesson 02 — memory bus', () => {
  it('reads and writes WRAM and mirrors Echo RAM', () => {
    const bus = new Bus();
    bus.write(0xc000, 0x42);
    expect(bus.read(0xc000)).toBe(0x42);
    expect(bus.read(0xe000)).toBe(0x42);
    bus.write(0xe100, 0x99);
    expect(bus.read(0xc100)).toBe(0x99);
  });

  it('maps VRAM OAM HRAM IE', () => {
    const bus = new Bus();
    bus.write(0x8000, 0x11);
    expect(bus.read(0x8000)).toBe(0x11);
    bus.write(0xfe00, 0x22);
    expect(bus.read(0xfe00)).toBe(0x22);
    bus.write(0xff80, 0x33);
    expect(bus.read(0xff80)).toBe(0x33);
    bus.write(0xffff, 0x1f);
    expect(bus.read(0xffff)).toBe(0x1f);
  });

  it('unused FEA0-FEFF returns 0xff', () => {
    const bus = new Bus();
    expect(bus.read(0xfea0)).toBe(0xff);
  });

  it('routes cartridge ROM region', () => {
    const bus = new Bus();
    bus.cartridge = {
      read: (a) => (a === 0x0100 ? 0xc3 : 0xff),
      write: () => {},
    };
    expect(bus.read(0x0100)).toBe(0xc3);
  });

  it('routes cartridge writes', () => {
    const bus = new Bus();
    const writes: [number, number][] = [];
    bus.cartridge = {
      read: () => 0xff,
      write: (addr, value) => writes.push([addr, value]),
    };
    bus.write(0x0000, 0x0a);
    bus.write(0x2000, 0x03);
    bus.write(0xa000, 0x55);
    bus.write(0x8000, 0x11);
    expect(writes).toEqual([
      [0x0000, 0x0a],
      [0x2000, 0x03],
      [0xa000, 0x55],
    ]);
  });

  it('round-trips an unmapped I/O register', () => {
    const bus = new Bus();
    bus.write(0xff01, 0xab);
    expect(bus.read(0xff01)).toBe(0xab);
  });

  it('routes joypad through handlers and falls back to io', () => {
    const plain = new Bus();
    plain.write(0xff00, 0x10);
    expect(plain.read(0xff00)).toBe(0x10);

    const bus = new Bus();
    const writes: number[] = [];
    bus.handlers.writeJoypad = (value) => writes.push(value);
    bus.handlers.readJoypad = () => 0xdf;
    bus.write(0xff00, 0x10);
    expect(writes).toEqual([0x10]);
    expect(bus.read(0xff00)).toBe(0xdf);
    expect(bus.io[0]).toBe(0x10);
  });

  it('routes the timer range through handlers', () => {
    const bus = new Bus();
    const writes: [number, number][] = [];
    bus.handlers.writeTimer = (addr, value) => writes.push([addr, value]);
    bus.handlers.readTimer = (addr) => addr - 0xff04;
    for (let addr = 0xff04; addr <= 0xff07; addr++) {
      bus.write(addr, 0x40 + (addr - 0xff04));
      expect(bus.read(addr)).toBe(addr - 0xff04);
    }
    expect(writes).toEqual([
      [0xff04, 0x40],
      [0xff05, 0x41],
      [0xff06, 0x42],
      [0xff07, 0x43],
    ]);
  });

  it('reads and writes the interrupt flag at 0xff0f', () => {
    const bus = new Bus();
    expect(bus.read(0xff0f)).toBe(0xe1);
    bus.write(0xff0f, 0xff);
    expect(bus.ifFlag).toBe(0x1f);
    expect(bus.read(0xff0f)).toBe(0xff);
    bus.write(0xff0f, 0x05);
    expect(bus.ifFlag).toBe(0x05);
    expect(bus.read(0xff0f)).toBe(0xe5);
  });

  it('routes the APU range through handlers', () => {
    const bus = new Bus();
    const writes: [number, number][] = [];
    bus.handlers.writeApu = (addr, value) => writes.push([addr, value]);
    bus.handlers.readApu = (addr) => (addr === 0xff10 ? 0x11 : 0x3f);
    bus.write(0xff10, 0xaa);
    bus.write(0xff3f, 0xbb);
    expect(writes).toEqual([
      [0xff10, 0xaa],
      [0xff3f, 0xbb],
    ]);
    expect(bus.read(0xff10)).toBe(0x11);
    expect(bus.read(0xff3f)).toBe(0x3f);
  });

  it('routes PPU registers and sends DMA to onDma', () => {
    const bus = new Bus();
    const ppuWrites: [number, number][] = [];
    const dma: number[] = [];
    bus.handlers.writePpu = (addr, value) => ppuWrites.push([addr, value]);
    bus.handlers.readPpu = (addr) => addr & 0xff;
    bus.handlers.onDma = (page) => dma.push(page);

    bus.write(0xff40, 0x91);
    bus.write(0xff4b, 0x07);
    bus.write(0xff46, 0xc0);

    expect(ppuWrites).toEqual([
      [0xff40, 0x91],
      [0xff4b, 0x07],
    ]);
    expect(dma).toEqual([0xc0]);
    expect(bus.read(0xff40)).toBe(0x40);
    expect(bus.read(0xff46)).toBe(0x46);
    expect(bus.read(0xff4b)).toBe(0x4b);
  });
});
