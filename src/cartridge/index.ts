import type { CartridgeLike } from '../memory/bus.js';
import { RomOnlyCartridge } from './romOnly.js';
import { Mbc1Cartridge } from './mbc1.js';
import { Mbc2Cartridge } from './mbc2.js';
import { Mbc3Cartridge } from './mbc3.js';
import { parseCartridgeHeader } from './header.js';

export type Cartridge = CartridgeLike & { saveRam?: Uint8Array };

/** Lesson 03 / 18 / 19 — expand factory as you add MBCs. */
export function createCartridge(_rom: Uint8Array): Cartridge {
  const header = parseCartridgeHeader(_rom);
  const cartType = header.cartType;
  switch (cartType) {
    case 0x00:
    case 0x08:
    case 0x09:
      return new RomOnlyCartridge(_rom);
    case 0x01:
    case 0x02:
    case 0x03:
      return new Mbc1Cartridge(_rom, header.romBanks, header.ramSizeBytes);
    case 0x05:
    case 0x06:
      return new Mbc2Cartridge(_rom, header.romBanks);
    case 0x0F:
    case 0x10:
    case 0x11:
    case 0x12:
    case 0x13:
      return new Mbc3Cartridge(_rom, header.romBanks, header.ramSizeBytes);
    default:
      throw new Error(`Unknown cartridge type: ${cartType}`);
  }
}
