import { describe, expect, it } from 'vitest';
import { createCartridge } from '@emu/cartridge/index.js';
import { Mbc2Cartridge } from '@emu/cartridge/mbc2.js';
import { Mbc3Cartridge } from '@emu/cartridge/mbc3.js';

describe('lesson 19 — MBC2 & MBC3', () => {
  it('MBC2 RAM is 4-bit', () => {
    const rom = new Uint8Array(0x8000);
    const cart = new Mbc2Cartridge(rom, 2);
    cart.write(0x0000, 0x0a); // enable (bit8 clear)
    cart.write(0xa000, 0xab);
    expect(cart.read(0xa000)).toBe(0xfb);
  });

  it('MBC2 RAM enable follows address bit 8', () => {
    const rom = new Uint8Array(0x8000);
    const cart = new Mbc2Cartridge(rom, 2);
    cart.write(0x0100, 0x0a);
    cart.write(0xa000, 0x0b);
    expect(cart.read(0xa000)).toBe(0xff);
    cart.write(0x0000, 0x0a);
    cart.write(0xa000, 0x0b);
    expect(cart.read(0xa000)).toBe(0xfb);
  });

  it('MBC2 ROM bank', () => {
    const rom = new Uint8Array(0x10000);
    rom[1 * 0x4000] = 0x11;
    rom[2 * 0x4000] = 0x22;
    const cart = new Mbc2Cartridge(rom, 4);
    cart.write(0x2100, 0x02);
    expect(cart.read(0x4000)).toBe(0x22);
    cart.write(0x2100, 0x00);
    expect(cart.read(0x4000)).toBe(0x11);
  });

  it('MBC2 RAM mirror', () => {
    const rom = new Uint8Array(0x8000);
    const cart = new Mbc2Cartridge(rom, 2);
    cart.write(0x0000, 0x0a);
    cart.write(0xa000, 0x0c);
    expect(cart.read(0xa200)).toBe(0xfc);
  });

  it('MBC3 ROM banking', () => {
    const rom = new Uint8Array(0x10000);
    rom[0x8000] = 0x77; // bank 2
    const cart = new Mbc3Cartridge(rom, 4, 0x2000);
    cart.write(0x2000, 0x02);
    expect(cart.read(0x4000)).toBe(0x77);
  });

  it('MBC3 ROM bank 0 selects bank 1', () => {
    const rom = new Uint8Array(0x8000);
    rom[0x0000] = 0x10;
    rom[0x4000] = 0x21;
    const cart = new Mbc3Cartridge(rom, 2, 0);
    cart.write(0x2000, 0x00);
    expect(cart.read(0x0000)).toBe(0x10);
    expect(cart.read(0x4000)).toBe(0x21);
  });

  it('MBC3 RTC register select', () => {
    const cart = new Mbc3Cartridge(new Uint8Array(0x8000), 2, 0);
    cart.write(0x0000, 0x0a);
    cart.write(0x4000, 0x08); // RTC seconds
    cart.write(0xa000, 0x1e);
    expect(cart.read(0xa000)).toBe(0x1e);
  });

  it('MBC3 RTC minutes are independent of seconds', () => {
    const cart = new Mbc3Cartridge(new Uint8Array(0x8000), 2, 0);
    cart.write(0x0000, 0x0a);
    cart.write(0x4000, 0x08);
    cart.write(0xa000, 0x1e);
    cart.write(0x4000, 0x09);
    cart.write(0xa000, 0x2b);
    expect(cart.read(0xa000)).toBe(0x2b);
    cart.write(0x4000, 0x08);
    expect(cart.read(0xa000)).toBe(0x1e);
  });

  it('MBC3 RTC read stays on the live byte', () => {
    const cart = new Mbc3Cartridge(new Uint8Array(0x8000), 2, 0);
    cart.write(0x0000, 0x0a);
    cart.write(0x4000, 0x08);
    cart.write(0xa000, 0x1e);
    cart.write(0x6000, 0x00);
    cart.write(0x6000, 0x01);
    expect(cart.read(0xa000)).toBe(0x1e);
    cart.write(0xa000, 0x2a);
    expect(cart.read(0xa000)).toBe(0x2a);
  });

  it('MBC3 RAM banking', () => {
    const rom = new Uint8Array(0x8000);
    const cart = new Mbc3Cartridge(rom, 2, 0x4000);
    cart.write(0x0000, 0x0a);
    cart.write(0x4000, 0x01);
    cart.write(0xa000, 0x66);
    cart.write(0x4000, 0x00);
    expect(cart.read(0xa000)).toBe(0x00);
    cart.write(0x4000, 0x01);
    expect(cart.read(0xa000)).toBe(0x66);
  });

  it('factory maps MBC2', () => {
    const rom = new Uint8Array(0x8000);
    rom[0x147] = 0x05;
    rom[0x148] = 0x00; // 2 banks
    const cart = createCartridge(rom);
    cart.write(0x0000, 0x0a);
    cart.write(0xa000, 0xab);
    expect(cart.read(0xa000)).toBe(0xfb);
  });

  it('factory maps MBC2 type 0x06', () => {
    const rom = new Uint8Array(0x8000);
    rom[0x147] = 0x06;
    rom[0x148] = 0x00; // 2 banks
    const cart = createCartridge(rom);
    cart.write(0x0000, 0x0a);
    cart.write(0xa000, 0xab);
    expect(cart.read(0xa000)).toBe(0xfb);
  });

  it('factory maps MBC3', () => {
    const rom = new Uint8Array(0x10000);
    rom[0x147] = 0x10;
    rom[0x148] = 0x01; // 4 banks
    rom[0x8000] = 0x77; // bank 2
    const cart = createCartridge(rom);
    cart.write(0x2000, 0x02);
    expect(cart.read(0x4000)).toBe(0x77);
  });

  it('factory maps MBC3 type 0x13', () => {
    const rom = new Uint8Array(0x10000);
    rom[0x147] = 0x13;
    rom[0x148] = 0x01; // 4 banks
    rom[0x8000] = 0x77; // bank 2
    const cart = createCartridge(rom);
    cart.write(0x2000, 0x02);
    expect(cart.read(0x4000)).toBe(0x77);
  });
});
