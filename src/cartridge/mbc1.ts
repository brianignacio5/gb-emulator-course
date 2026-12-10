import type { u8, u16 } from '../types.js';
import type { CartridgeLike } from '../memory/bus.js';

/** Lesson 18 */
export class Mbc1Cartridge implements CartridgeLike {
  private ramBanks: number;
  private romBanks: number;
  private ram: Uint8Array;
  private ramEnable: boolean;
  private romBankLower: number;
  private bankUpper: number;
  private mode: number;

  constructor(
    private _rom: Uint8Array,
    _romBanks: number,
    _ramSizeBytes: number,
  ) {
    this.romBanks = Math.max(2, _romBanks);
    this.ramBanks = _ramSizeBytes > 0 ? Math.max(1, Math.ceil(_ramSizeBytes / 0x2000)) : 0;
    this.ram = new Uint8Array(Math.max(_ramSizeBytes, this.ramBanks * 0x2000));
    this.ramEnable = false;
    this.romBankLower = 1;
    this.bankUpper = 0;
    this.mode = 0;
  }

  get saveRam(): Uint8Array {
    return this.ram;
  }

  private lowBank(): number {
    if (this.mode === 1) {
      return ((this.bankUpper & 0x03) << 5) % this.romBanks;
    }
    return 0;
  }

  private highBank(): number {
    let bank = this.romBankLower & 0x1f;
    if (bank === 0) bank = 1;
    if (this.mode === 0) {
      bank |= (this.bankUpper & 0x03) << 5;
    }
    return bank % this.romBanks;
  }

  private ramBank(): number {
    if (this.mode === 1 && this.ramBanks > 1) {
      return (this.bankUpper & 0x03) % this.ramBanks;
    }
    return 0;
  }

  read(_addr: u16): u8 {
    if (_addr <= 0x3fff) {
      const base = this.lowBank() * 0x4000;
      return this._rom[base + _addr] ?? 0xff;
    }
    if (_addr <= 0x7fff) {
      const base = this.highBank() * 0x4000;
      return this._rom[base + (_addr - 0x4000)] ?? 0xff;
    }
    if (_addr >= 0xa000 && _addr <= 0xbfff) {
      if (!this.ramEnable || this.ramBanks === 0) return 0xff;
      const offset = this.ramBank() * 0x2000 + (_addr - 0xa000);
      return this.ram[offset] ?? 0xff;
    }
    return 0xff;
  }

  write(_addr: u16, _value: u8): void {
    if (_addr >= 0x0000 && _addr <= 0x1fff) {
      this.ramEnable = (_value & 0x0f) === 0x0a;
      return;
    }
    if (_addr >= 0x2000 && _addr <= 0x3fff) {
      this.romBankLower = _value & 0x1f;
      return;
    }
    if (_addr >= 0x4000 && _addr <= 0x5fff) {
      this.bankUpper = _value & 0x03;
      return;
    }
    if (_addr >= 0x6000 && _addr <= 0x7fff) {
      this.mode = _value & 0x01;
      return;
    }
    if (_addr >= 0xA000 && _addr <= 0xBfff) {
      if (this.ramEnable && this.ramBanks > 0) {
        const offset = (this.ramBank() * 0x2000) + ((_addr - 0xA000) & 0x1fff);
        this.ram[offset] = _value;
      }
      return;
    }
  }
}
