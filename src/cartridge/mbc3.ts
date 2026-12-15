import type { u8, u16 } from '../types.js';
import type { CartridgeLike } from '../memory/bus.js';

/** Lesson 19 */
export class Mbc3Cartridge implements CartridgeLike {
  private ramEnable = false;
  private romBank = 1;
  private ramBank = 0;
  private readonly rom: Uint8Array;
  private readonly romBanks: number;
  private readonly ram: Uint8Array;
  private readonly ramBanks: number;
  private rtc = [0, 0, 0, 0, 0];
  private latchedRtc = [0, 0, 0, 0, 0];
  private latchClock = 0;

  constructor(
    _rom: Uint8Array,
    _romBanks: number,
    private ramSizeBytes: number,
  ) {
    this.romBanks = Math.min(16, Math.max(2, _romBanks));
    this.ramBanks = ramSizeBytes > 0 ? Math.max(1, Math.ceil(ramSizeBytes / 0x2000)) : 0;
    this.rom = _rom;
    const ramBufferLength = Math.max(ramSizeBytes, this.ramBanks * 0x2000);
    this.ram = new Uint8Array(ramBufferLength);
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
    if (_addr >= 0xa000 && _addr <= 0xbfff) {
      if (!this.ramEnable) return 0xff;
      if (this.ramBank >= 0x08 && this.ramBank <= 0x0c) {
        return this.rtc[this.ramBank - 0x08]! & 0xff;
      }
      if (this.ramBanks === 0) return 0xff;
      const bank = this.ramBank % this.ramBanks;
      return this.ram[bank * 0x2000 + (_addr - 0xa000)] ?? 0xff;
    }
    return 0xff;
  }

  write(_addr: u16, _value: u8): void {
    if (_addr <= 0x1fff) {
      this.ramEnable = (_value & 0x0f) === 0x0a;
      return;
    }
    if (_addr <= 0x3fff) {
      this.romBank = _value & 0x7f;
      if (this.romBank === 0) this.romBank = 1;
      return;
    }
    if (_addr <= 0x5fff) {
      this.ramBank = _value;
      return;
    }
    if (_addr <= 0x7fff) {
      if (this.latchClock === 0 && (_value & 1) === 1) {
        this.latchedRtc = this.rtc.slice();
      }
      this.latchClock = _value & 1;
      return;
    }
    if (_addr >= 0xa000 && _addr <= 0xbfff) {
      if (!this.ramEnable) return;
      if (this.ramBank >= 0x08 && this.ramBank <= 0x0c) {
        this.rtc[this.ramBank - 0x08] = _value & 0xff;
        return;
      }
      if (this.ramBanks === 0) return;
      const bank = this.ramBank % this.ramBanks;
      this.ram[bank * 0x2000 + (_addr - 0xa000)] = _value & 0xff;
    }
  }
}
