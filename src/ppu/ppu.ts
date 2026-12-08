import type { Memory, u8, u16 } from '../types.js';
import { applyPalette, decodeTileRow } from './tiles.js';

const MODE_HBLANK = 0;
const MODE_VBLANK = 1;
const MODE_OAM = 2;
const MODE_TRANSFER = 3;

const VISIBLE_LINES = 144;
const DOTS_PER_LINE = 456;
const LINES_PER_FRAME = 154;
const SCREEN_W = 160;
const SCREEN_H = 144;

/** Lessons 14–16 */
export class Ppu {
  lcdc = 0x91;
  stat = 0x85;
  scy = 0;
  scx = 0;
  ly = 0;
  lyc = 0;
  bgp = 0xfc;
  obp0 = 0xff;
  obp1 = 0xff;
  wy = 0;
  wx = 0;
  framebuffer = new Uint8Array(SCREEN_W * SCREEN_H);
  onVBlank: (() => void) | null = null;
  onStat: (() => void) | null = null;
  dots = 0;
  mode = MODE_OAM;
  windowLine = 0;
  statIrqLine = false;

  constructor(private _mem: Memory) { }

  read(_addr: u16): u8 {
    switch (_addr) {
      case 0xff40: return this.lcdc;
      case 0xff41: return 0x80 | (this.stat & 0x78) | (this.ly === this.lyc ? 0x04 : 0) | (this.mode & 3);
      case 0xff42: return this.scy;
      case 0xff43: return this.scx;
      case 0xff44: return this.ly;
      case 0xff45: return this.lyc;
      case 0xff47: return this.bgp;
      case 0xff48: return this.obp0;
      case 0xff49: return this.obp1;
      case 0xff4a: return this.wy;
      case 0xff4b: return this.wx;
      default: return 0xff;
    }
  }

  write(_addr: u16, _value: u8): void {
    switch (_addr) {
      case 0xff40: {
        const wasOn = (this.lcdc & 0x80) !== 0;
        if (wasOn && (_value & 0x80) === 0) {
          this.ly = 0;
          this.mode = MODE_HBLANK;
          this.dots = 0;
        }
        this.lcdc = _value;
        break;
      };
      case 0xff41: this.stat = (this.stat & 0x07) | (_value & 0x78); break;
      case 0xff42: this.scy = _value; break;
      case 0xff43: this.scx = _value; break;
      case 0xff44: this.ly = _value; break;
      case 0xff45:
        this.lyc = _value;
        this.checkStatIrq();
        break;
      case 0xff47: this.bgp = _value; break;
      case 0xff48: this.obp0 = _value; break;
      case 0xff49: this.obp1 = _value; break;
      case 0xff4a: this.wy = _value; break;
      case 0xff4b: this.wx = _value; break;
    }
  }

  step(_cycles: number): void {
    if ((this.lcdc & 0x80) === 0) return;

    for (let i = 0; i < _cycles; i++) {
      this.dots++;
      this.updateMode();
      if (this.dots >= DOTS_PER_LINE) {
        this.dots -= DOTS_PER_LINE;
        this.endOfLine();
      }
    }
  }

  private updateMode(): void {
    if (this.ly >= VISIBLE_LINES) {
      this.setMode(MODE_VBLANK);
      return;
    }
    if (this.dots < 80) {
      this.setMode(MODE_OAM);
    } else if (this.dots < 80 + 172) {
      this.setMode(MODE_TRANSFER);
    } else {
      if (this.mode !== MODE_HBLANK) {
        this.renderScanline();
      }
      this.setMode(MODE_HBLANK);
    }
  }

  private setMode(mode: number): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.checkStatIrq();
  }

  private endOfLine(): void {
    if (this.ly < VISIBLE_LINES && this.mode !== MODE_HBLANK) {
      this.renderScanline();
    }
    this.ly++;
    if (this.ly === VISIBLE_LINES) {
      this.setMode(MODE_VBLANK);
      this.onVBlank?.();
      this.checkStatIrq();
    }
    if (this.ly >= LINES_PER_FRAME) {
      this.ly = 0;
      this.windowLine = 0;
      this.setMode(MODE_OAM);
    }
    this.checkStatIrq();
  }

  private checkStatIrq(): void {
    const lycEq = this.ly === this.lyc;
    let fire = false;
    if ((this.stat & 0x40) && lycEq) fire = true;
    if ((this.stat & 0x20) && this.mode === MODE_OAM) fire = true;
    if ((this.stat & 0x10) && this.mode === MODE_VBLANK) fire = true;
    if ((this.stat & 0x08) && this.mode === MODE_HBLANK) fire = true;
    if (fire && !this.statIrqLine) {
      this.onStat?.();
    }
    this.statIrqLine = fire;
  }

  private tilePixel(tileIndex: number, row: number, col: number, signed: boolean, base: number): u8 {
    let idx = tileIndex;
    if (signed) {
      idx = tileIndex < 128 ? tileIndex : tileIndex - 256;
    }
    const addr = signed
      ? 0x9000 + idx * 16 + row * 2
      : base + idx * 16 + row * 2;
    const lo = this._mem.read(addr & 0xffff);
    const hi = this._mem.read((addr + 1) & 0xffff);
    return decodeTileRow(lo, hi)[col]!;
  }

  private renderScanline(): void {
    if (this.ly >= VISIBLE_LINES) return;
    const rowBg = new Uint8Array(SCREEN_W);
    const rowPri = new Uint8Array(SCREEN_W);

    if (this.lcdc & 0x01) {
      const mapBaseAddress = this.lcdc & 0x08 ? 0x9c00 : 0x9800;
      const signed = (this.lcdc & 0x10) === 0;
      const tileDataBaseAddress = signed ? 0x9000 : 0x8000;
      const bgY = (this.scy + this.ly) & 0xff;
      const tileY = bgY >> 3;
      const row = bgY & 0x7;

      for (let x = 0; x < SCREEN_W; x++) {
        const bgX = (this.scx + x) & 0xff;
        const tileX = bgX >> 3;
        const col = bgX & 0x7;
        const mapAddress = mapBaseAddress + (tileY * 32) + tileX;
        const tileIndex = this._mem.read(mapAddress & 0xffff);
        const tilePixel = this.tilePixel(tileIndex, row, col, signed, tileDataBaseAddress);
        rowBg[x] = applyPalette(tilePixel, this.bgp);
        rowPri[x] = tilePixel === 0 ? 1 : 0;
      }
    } else {
      rowBg.fill(0);
      rowPri.fill(1);
    }

    if ((this.lcdc & 0x20) !== 0 && (this.lcdc & 0x01) !== 0 && this.ly >= this.wy && this.wx <= 166) {
      const mapBaseAddress = this.lcdc & 0x40 ? 0x9c00 : 0x9800;
      const signed = (this.lcdc & 0x10) === 0;
      const tileDataBaseAddress = signed ? 0x9000 : 0x8000;
      const wx = this.wx - 7;
      let rendered = false;
      const y = this.windowLine;
      const tileY = y >> 3;
      const row = y & 7;

      for (let x = Math.max(0, wx); x < SCREEN_W; x++) {
        const lx = x - wx;
        rendered = true;
        const tileX = lx >> 3;
        const col = lx & 7;
        const mapAddress = mapBaseAddress + (tileY * 32) + tileX;
        const tileIndex = this._mem.read(mapAddress & 0xffff);
        const tilePixel = this.tilePixel(tileIndex, row, col, signed, tileDataBaseAddress);
        rowBg[x] = applyPalette(tilePixel, this.bgp);
        rowPri[x] = tilePixel === 0 ? 1 : 0;
      }
      if (rendered) this.windowLine++;
    }

    if (this.lcdc & 0x02) {
      const tall = (this.lcdc & 0x04) !== 0;
      const height = tall ? 16 : 8;
      const sprites: { x: number; y: number; tile: number; attr: number }[] = [];

      for (let i = 0; i < 40; i++) {
        const base = 0xfe00 + i * 4;
        const oy = this._mem.read(base) - 16;
        const ox = this._mem.read(base + 1) - 8;
        const tile = this._mem.read(base + 2);
        const attr = this._mem.read(base + 3);
        if (this.ly < oy || this.ly >= oy + height) continue;
        sprites.push({ x: ox, y: oy, tile, attr });
        if (sprites.length >= 10) break;
      }

      sprites.sort((a, b) => b.x - a.x);

      for (const sp of sprites) {
        const pal = sp.attr & 0x10 ? this.obp1 : this.obp0;
        const flipX = (sp.attr & 0x20) !== 0;
        const flipY = (sp.attr & 0x40) !== 0;
        const behind = (sp.attr & 0x80) !== 0;
        let row = this.ly - sp.y;
        if (flipY) row = height - 1 - row;
        let tileIndex = sp.tile;
        if (tall) {
          tileIndex &= 0xfe;
          if (row >= 8) {
            tileIndex |= 1;
            row -= 8;
          }
        }
        const addr = 0x8000 + tileIndex * 16 + row * 2;
        const lo = this._mem.read(addr & 0xffff);
        const hi = this._mem.read((addr + 1) & 0xffff);
        const pixels = decodeTileRow(lo, hi);

        for (let col = 0; col < 8; col++) {
          const px = sp.x + (flipX ? 7 - col : col);
          if (px < 0 || px >= SCREEN_W) continue;
          const color = pixels[col]!;
          if (color === 0) continue;
          if (behind && rowPri[px] === 0) continue;
          rowBg[px] = applyPalette(color, pal);
          rowPri[px] = 0;
        }
      }
    }
    this.framebuffer.set(rowBg, this.ly * SCREEN_W);
  }

  doDma(_sourcePage: u8, _bus: Memory): void {
    const src = (_sourcePage & 0xff) << 8;
    for (let i = 0; i < 0xa0; i++) {
      _bus.write(0xfe00 + i, _bus.read((src + i) & 0xffff));
    }
  }
}
