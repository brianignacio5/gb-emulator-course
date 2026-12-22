import { describe, expect, it } from 'vitest';
import { createCartridge } from '@emu/cartridge/index.js';
import { Mbc1Cartridge } from '@emu/cartridge/mbc1.js';

function romWithBanks(banks: number): Uint8Array {
  const rom = new Uint8Array(banks * 0x4000);
  for (let b = 0; b < banks; b++) {
    rom[b * 0x4000] = b & 0xff;
  }
  return rom;
}

describe('lesson 18 — MBC1', () => {
  it('switches ROM bank', () => {
    const cart = new Mbc1Cartridge(romWithBanks(8), 8, 0x2000);
    expect(cart.read(0x4000)).toBe(1); // bank 1 default
    cart.write(0x2000, 0x03);
    expect(cart.read(0x4000)).toBe(3);
  });

  it('maps a lower bank of 0 to bank 1', () => {
    const cart = new Mbc1Cartridge(romWithBanks(8), 8, 0x2000);
    cart.write(0x2000, 0x00);
    expect(cart.read(0x4000)).toBe(1);
  });

  it('enables and writes RAM', () => {
    const cart = new Mbc1Cartridge(romWithBanks(4), 4, 0x2000);
    cart.write(0x0000, 0x0a);
    cart.write(0xa000, 0x55);
    expect(cart.read(0xa000)).toBe(0x55);
  });

  it('ignores RAM until it is enabled', () => {
    const cart = new Mbc1Cartridge(romWithBanks(4), 4, 0x2000);
    expect(cart.read(0xa000)).toBe(0xff);
    cart.write(0xa000, 0x55);
    expect(cart.read(0xa000)).toBe(0xff);
  });

  it('mixes the upper bits into the ROM bank in mode 0', () => {
    const cart = new Mbc1Cartridge(romWithBanks(64), 64, 0x2000);
    cart.write(0x2000, 0x01);
    cart.write(0x4000, 0x01);
    expect(cart.read(0x4000)).toBe(33);
  });

  it('banks RAM and the low ROM window in mode 1', () => {
    const cart = new Mbc1Cartridge(romWithBanks(64), 64, 0x8000);
    cart.write(0x0000, 0x0a);
    cart.write(0x4000, 0x01);
    cart.write(0x6000, 0x01);
    expect(cart.read(0x0000)).toBe(32);
    cart.write(0xa000, 0x42);
    cart.write(0x4000, 0x00);
    expect(cart.read(0xa000)).toBe(0x00);
    cart.write(0x4000, 0x01);
    expect(cart.read(0xa000)).toBe(0x42);
  });

  it('exposes the RAM buffer from saveRam', () => {
    const cart = new Mbc1Cartridge(romWithBanks(4), 4, 0x2000);
    cart.write(0x0000, 0x0a);
    cart.write(0xa000, 0x55);
    expect(cart.saveRam[0]).toBe(0x55);
  });

  it('factory maps MBC1', () => {
    const rom = romWithBanks(8);
    rom[0x147] = 0x01;
    rom[0x148] = 0x02; // 8 banks
    const cart = createCartridge(rom);
    expect(cart.read(0x4000)).toBe(1);
    cart.write(0x2000, 0x03);
    expect(cart.read(0x4000)).toBe(3);
  });

  it('factory maps MBC1+RAM', () => {
    const rom = romWithBanks(8);
    rom[0x147] = 0x02;
    rom[0x148] = 0x02; // 8 banks
    const cart = createCartridge(rom);
    expect(cart.read(0x4000)).toBe(1);
    cart.write(0x2000, 0x03);
    expect(cart.read(0x4000)).toBe(3);
  });

  it('factory maps MBC1+RAM+Battery', () => {
    const rom = romWithBanks(8);
    rom[0x147] = 0x03;
    rom[0x148] = 0x02; // 8 banks
    rom[0x149] = 0x00;
    const cart = createCartridge(rom);
    expect(cart.read(0x4000)).toBe(1);
    cart.write(0x2000, 0x03);
    expect(cart.read(0x4000)).toBe(3);
  });
});
