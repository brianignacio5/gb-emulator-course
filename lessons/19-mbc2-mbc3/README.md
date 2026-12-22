# Lesson 19: MBC2 & MBC3

Lesson 18 added MBC1. This lesson adds MBC2 (cart types `0x05`–`0x06`) and MBC3 (cart types `0x0F`–`0x13`). MBC2 banks ROM through address bit 8 and stores 512 bytes of 4-bit RAM. MBC3 banks ROM and RAM, and stores five RTC bytes.

Pan Docs: https://gbdev.io/pandocs/MBC2.html and https://gbdev.io/pandocs/MBC3.html

## MBC2

`Mbc2Cartridge` is constructed as `(rom, romBanks)`. The stored ROM bank count is `Math.min(16, Math.max(2, romBanks))`. RAM is `new Uint8Array(512)`, starting at zero. `ramEnable` starts clear and `romBank` starts at 1. `saveRam` returns that 512-byte buffer.

For cart types `0x05` and `0x06`, a RAM size code of `0x00` makes `parseCartridgeHeader` report `ramSizeBytes` of 512. The class allocates the 512 bytes itself. The factory passes `header.romBanks`.

Bit 8 of the address is `0x0100`. On `0x0000`–`0x3FFF`, a clear bit 8 is the RAM-enable write and a set bit 8 is the ROM-bank write.

| Address | Write |
| --- | --- |
| `0x0000`–`0x3FFF`, `(addr & 0x0100) === 0` | `ramEnable` is set when `(value & 0x0F) === 0x0A` |
| `0x0000`–`0x3FFF`, bit 8 set | `romBank = value & 0x0F`, and 0 is stored as 1 |
| `0xA000`–`0xA1FF`, RAM enabled | `ram[addr - 0xA000] = value & 0x0F` |
| `0xA200`–`0xBFFF`, RAM enabled | `ram[(addr - 0xA000) & 0x1FF] = value & 0x0F` |

A RAM write with `ramEnable` clear returns immediately. A RAM read with `ramEnable` clear returns `0xFF`. An enabled read returns the stored nibble with the high nibble forced to `0xF`:

```text
(ram[i] & 0x0F) | 0xF0
```

`i` is `addr - 0xA000` on `0xA000`–`0xA1FF`, and `(addr - 0xA000) & 0x1FF` on `0xA200`–`0xBFFF`. The window is `0x2000` bytes and the array is 512, so the upper addresses repeat those 512 bytes. `0xA200 - 0xA000` is `0x200`, and `0x200 & 0x1FF` is 0, the same byte as `0xA000`.

ROM reads:

| Address | Byte |
| --- | --- |
| `0x0000`–`0x3FFF` | `rom[addr]`, bank 0 |
| `0x4000`–`0x7FFF` | the bank formula below |

```text
bank = (romBank || 1) % romBanks
rom[bank * 0x4000 + (addr - 0x4000)]
```

An index past the end of `rom` reads as `0xFF`. An address outside the ROM window and the RAM window reads as `0xFF`. A write outside the ranges in the table returns immediately.

## MBC3

`Mbc3Cartridge` is constructed as `(rom, romBanks, ramSizeBytes)`. The stored ROM bank count is `Math.max(2, romBanks)`. When `ramSizeBytes` is 0, `ramBanks` is 0. Otherwise `ramBanks` is `Math.max(1, Math.ceil(ramSizeBytes / 0x2000))`. The RAM buffer length is `Math.max(ramSizeBytes, ramBanks * 0x2000)`. `0x2000` is one RAM bank, mapped at `0xA000`–`0xBFFF`, so `0x4000` bytes is two banks. `saveRam` returns that buffer.

`ramEnable` starts clear, `romBank` starts at 1, and `ramBank` starts at 0. `rtc` and `latchedRtc` each start as five zeros. `latchClock` starts at 0.

| Address | Write |
| --- | --- |
| `0x0000`–`0x1FFF` | `ramEnable` is set when `(value & 0x0F) === 0x0A` |
| `0x2000`–`0x3FFF` | `romBank = value & 0x7F`, and 0 is stored as 1 |
| `0x4000`–`0x5FFF` | `ramBank = value`, the whole byte |
| `0x6000`–`0x7FFF` | the latch edge below |
| `0xA000`–`0xBFFF`, RAM enabled | RTC or RAM, below |

```text
if latchClock === 0 and (value & 1) === 1:
  latchedRtc = rtc.slice()
latchClock = value & 1
```

`read` on `0x0000`–`0x3FFF` returns `rom[addr]`, bank 0. `read` on `0x4000`–`0x7FFF` uses the same bank formula as MBC2, `(romBank || 1) % romBanks`. An index past the end of `rom` reads as `0xFF`. An address outside the ROM window and `0xA000`–`0xBFFF` reads as `0xFF`. A write outside the table returns immediately.

`0xA000`–`0xBFFF` requires `ramEnable`. With `ramEnable` clear, a read returns `0xFF` and a write returns immediately.

With `ramEnable` set, `ramBank` values `0x08`–`0x0C` select the five RTC bytes. Any other value is a RAM bank. When `ramBanks` is 0, that RAM read returns `0xFF` and that RAM write returns immediately. Otherwise the bank is `ramBank % ramBanks` and the byte is `ram[bank * 0x2000 + (addr - 0xA000)]`.

| `ramBank` | `rtc` index | Byte |
| --- | --- | --- |
| `0x08` | 0 | seconds |
| `0x09` | 1 | minutes |
| `0x0A` | 2 | hours |
| `0x0B` | 3 | days |
| `0x0C` | 4 | days high |

A write stores `value & 0xFF` in `rtc[ramBank - 0x08]`. A read returns that live byte, `rtc[ramBank - 0x08] & 0xFF`. The five entries stay at the values written there. The 0-to-1 edge copies them into `latchedRtc` and leaves `rtc` as the array `read` returns. In the latch test the live seconds byte is `0x1E` on the read after the edge, and `0x2A` on the read after the later seconds write. `latchedRtc` holds the copy taken on the edge, with seconds `0x1E`.

## The factory

`createCartridge` calls `parseCartridgeHeader`. Types `0x01`–`0x03` already return `Mbc1Cartridge`. This lesson adds the next two ranges.

```text
if cartType is 0x05 or 0x06:
  return new Mbc2Cartridge(rom, header.romBanks)
if cartType is 0x0F through 0x13:
  return new Mbc3Cartridge(rom, header.romBanks, header.ramSizeBytes)
```

| Cart type | Mapper |
| --- | --- |
| `0x05` | MBC2 |
| `0x06` | MBC2 + battery |
| `0x0F` | MBC3 + timer + battery |
| `0x10` | MBC3 + timer + RAM + battery |
| `0x11` | MBC3 |
| `0x12` | MBC3 + RAM |
| `0x13` | MBC3 + RAM + battery |

Every type in a range constructs the same class. `header.romBanks` comes from ROM size code `0x0148`:

| Code | Banks | Bytes |
| --- | --- | --- |
| `0x00` | 2 | `0x8000` |
| `0x01` | 4 | `0x10000` |
| `0x02` | 8 | `0x20000` |
| `0x03` | 16 | `0x40000` |
| `0x04` | 32 | `0x80000` |
| `0x05` | 64 | `0x100000` |
| `0x06` | 128 | `0x200000` |
| `0x07` | 256 | `0x400000` |
| `0x08` | 512 | `0x800000` |

Code `0x01` places bank 2 at index `0x8000`. MBC2 stores at most 16 of those banks. For cart types `0x05` and `0x06`, RAM size code `0x00` reports 512 bytes, and `Mbc2Cartridge` allocates its own 512-byte buffer. The factory passes `header.romBanks`.

## The tests

`MBC2 RAM is 4-bit` builds `new Uint8Array(0x8000)` and `new Mbc2Cartridge(rom, 2)`. `write(0x0000, 0x0A)` enables RAM. `write(0xA000, 0xAB)` stores `0x0B`. `read(0xA000)` is `0xFB`.

`MBC2 RAM enable follows address bit 8` builds `new Uint8Array(0x8000)` and `new Mbc2Cartridge(rom, 2)`. `write(0x0100, 0x0A)` has bit 8 set, so RAM stays disabled. `write(0xA000, 0x0B)` then `read(0xA000)` is `0xFF`. `write(0x0000, 0x0A)` enables RAM. `write(0xA000, 0x0B)` then `read(0xA000)` is `0xFB`.

`MBC2 ROM bank` builds a `0x10000`-byte ROM and `new Mbc2Cartridge(rom, 4)`. Index `1 * 0x4000` (`0x4000`) is `0x11`. Index `2 * 0x4000` (`0x8000`) is `0x22`. `write(0x2100, 0x02)` has bit 8 set and selects bank 2, so `read(0x4000)` is `0x22`. `write(0x2100, 0x00)` selects bank 1, so `read(0x4000)` is `0x11`.

`MBC2 RAM mirror` builds `new Uint8Array(0x8000)` and `new Mbc2Cartridge(rom, 2)`. `write(0x0000, 0x0A)` enables RAM. `write(0xA000, 0x0C)` stores `0x0C` at index 0. `read(0xA200)` is `0xFC`.

`MBC3 ROM banking` builds a `0x10000`-byte ROM with `rom[0x8000] = 0x77` and `new Mbc3Cartridge(rom, 4, 0x2000)`. `write(0x2000, 0x02)` selects bank 2. `read(0x4000)` is `0x77`.

`MBC3 ROM bank 0 selects bank 1` builds a `0x8000`-byte ROM with `0x10` at index 0 and `0x21` at index `0x4000`, and calls `new Mbc3Cartridge(rom, 2, 0)`. `write(0x2000, 0x00)` selects bank 1. `read(0x0000)` is `0x10`. `read(0x4000)` is `0x21`.

`MBC3 RTC register select` calls `new Mbc3Cartridge(new Uint8Array(0x8000), 2, 0)`. `write(0x0000, 0x0A)` enables access. `write(0x4000, 0x08)` selects seconds. `write(0xA000, 0x1E)` stores `0x1E`. `read(0xA000)` is `0x1E`.

`MBC3 RTC minutes are independent of seconds` calls `new Mbc3Cartridge(new Uint8Array(0x8000), 2, 0)`. It writes `0x0A` to `0x0000`, `0x08` to `0x4000`, and `0x1E` to `0xA000`. It writes `0x09` to `0x4000` and `0x2B` to `0xA000`. `read(0xA000)` is `0x2B`. It writes `0x08` to `0x4000` again, and `read(0xA000)` is `0x1E`.

`MBC3 RTC read stays on the live byte` calls `new Mbc3Cartridge(new Uint8Array(0x8000), 2, 0)`. It writes `0x0A` to `0x0000`, `0x08` to `0x4000`, and `0x1E` to `0xA000`. `write(0x6000, 0x00)` then `write(0x6000, 0x01)` is the 0-to-1 edge. `read(0xA000)` is `0x1E`. `write(0xA000, 0x2A)` then `read(0xA000)` is `0x2A`. Both reads are the live seconds byte.

`MBC3 RAM banking` builds `new Uint8Array(0x8000)` and `new Mbc3Cartridge(rom, 2, 0x4000)`. `write(0x0000, 0x0A)` enables RAM. `write(0x4000, 0x01)` selects RAM bank 1. `write(0xA000, 0x66)` stores `0x66` there. `write(0x4000, 0x00)` selects RAM bank 0, and `read(0xA000)` is `0x00`, the zero that bank started with. `write(0x4000, 0x01)` selects bank 1 again, and `read(0xA000)` is `0x66`.

`factory maps MBC2` builds `new Uint8Array(0x8000)`, sets `rom[0x147] = 0x05` and `rom[0x148] = 0x00` (2 ROM banks), and calls `createCartridge(rom)`. `write(0x0000, 0x0A)`, `write(0xA000, 0xAB)`, and `read(0xA000)` is `0xFB`. `factory maps MBC2 type 0x06` is that sequence with `rom[0x147] = 0x06`, and the read is `0xFB`.

`factory maps MBC3` builds `new Uint8Array(0x10000)`, sets `rom[0x147] = 0x10`, `rom[0x148] = 0x01` (4 ROM banks), and `rom[0x8000] = 0x77`, and calls `createCartridge(rom)`. `write(0x2000, 0x02)` and `read(0x4000)` is `0x77`. `factory maps MBC3 type 0x13` is that sequence with `rom[0x147] = 0x13`, and the read is `0x77`.

## Files to edit

- `src/cartridge/mbc2.ts`
- `src/cartridge/mbc3.ts`
- `src/cartridge/index.ts`
