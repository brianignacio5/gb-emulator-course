import type { u8, u16 } from '../types.js';
import type { CartridgeLike } from '../memory/bus.js';

/** Lesson 19 */
export class Mbc2Cartridge implements CartridgeLike {
  private ramEnable = false;
  private romBank = 1;
  private readonly rom: Uint8Array;
  private readonly romBanks: number;
  private readonly ram = new Uint8Array(512);

  constructor(
    _rom: Uint8Array,
    _romBanks: number,
  ) {
    this.romBanks = Math.min(16, Math.max(2, _romBanks));
    this.rom = _rom;
  }

  get saveRam(): Uint8Array {
    return this.ram;
  }

  read(_addr: u16): u8 {
    if (_addr <= 0x3fff) {
      return this.rom[_addr] ?? 0xff;
    }
    if (_addr <= 0x7fff) {
      const bank = (this.romBank || 1) % this.romBanks;
      return this.rom[bank * 0x4000 + (_addr - 0x4000)] ?? 0xff;
    }
    if (_addr >= 0xa000 && _addr <= 0xa1ff) {
      if (!this.ramEnable) return 0xff;
      return (this.ram[_addr - 0xa000]! & 0x0f) | 0xf0;
    }
    if (_addr >= 0xa200 && _addr <= 0xbfff) {
      if (!this.ramEnable) return 0xff;
      return (this.ram[(_addr - 0xa000) & 0x1ff]! & 0x0f) | 0xf0;
    }
    return 0xff;
  }

  write(_addr: u16, _value: u8): void {
    if (_addr <= 0x3fff) {
      if ((_addr & 0x0100) === 0) {
        this.ramEnable = (_value & 0x0f) === 0x0a;
      } else {
        this.romBank = _value & 0x0f;
        if (this.romBank === 0) this.romBank = 1;
      }
      return;
    }
    if (_addr >= 0xa000 && _addr <= 0xa1ff) {
      if (!this.ramEnable) return;
      this.ram[(_addr - 0xa000)] = _value & 0x0f;
      return;
    }
    if (_addr >= 0xa200 && _addr <= 0xbfff) {
      if (!this.ramEnable) return;
      this.ram[(_addr - 0xa000) & 0x1ff] = _value & 0x0f;
    }
  }
}
