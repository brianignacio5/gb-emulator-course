# Lesson 18: MBC1

Lesson 03 mapped ROM-only types `0x00`, `0x08`, and `0x09`. This lesson adds MBC1 for types `0x01`–`0x03`. `createCartridge` returns `Mbc1Cartridge` for those three types. The cartridge selects a `0x4000`-byte ROM bank at `0x4000`–`0x7FFF` and, once RAM is enabled, a `0x2000`-byte RAM bank at `0xA000`–`0xBFFF`.

Pan Docs: https://gbdev.io/pandocs/MBC1.html

## Constructor

`new Mbc1Cartridge(rom, romBanks, ramSizeBytes)` keeps the ROM array. The stored bank count is `Math.max(2, romBanks)`. `ramBanks` is 0 when `ramSizeBytes` is 0, and `Math.max(1, Math.ceil(ramSizeBytes / 0x2000))` otherwise. The RAM buffer length is `Math.max(ramSizeBytes, ramBanks * 0x2000)`, filled with `0x00`. `saveRam` returns that buffer. Reads and writes at `0xA000`–`0xBFFF` use it.

A new cartridge starts with `ramEnable` false, `romBankLower` 1, `bankUpper` 0, and `mode` 0. The first read of `0x4000` therefore comes from ROM bank 1.

## Writes

| Address | Effect |
| --- | --- |
| `0x0000`–`0x1FFF` | `ramEnable = (value & 0x0F) === 0x0A` |
| `0x2000`–`0x3FFF` | `romBankLower = value & 0x1F` |
| `0x4000`–`0x5FFF` | `bankUpper = value & 0x03` |
| `0x6000`–`0x7FFF` | `mode = value & 0x01` |

A write at `0xA000`–`0xBFFF` stores the byte at `ramBank * 0x2000 + (addr - 0xA000)` when `ramEnable` is true and `ramBanks` > 0 and the offset lies inside the buffer. While `ramEnable` is false, or while `ramBanks` is 0, that write returns at once and a read of the window returns `0xFF`.

Any other write returns at once. Any other read returns `0xFF`.

## Mode 0 and mode 1

The switchable ROM bank starts from the low five bits. A value of 0 becomes 1. Mode 0 then mixes in `bankUpper`. The result is reduced with `% romBanks`.

```text
low5 = romBankLower & 0x1F
if low5 == 0:
  low5 = 1
if mode == 0:
  highBank = (low5 | ((bankUpper & 3) << 5)) % romBanks
else:
  highBank = low5 % romBanks

if mode == 1:
  lowBank = ((bankUpper & 3) << 5) % romBanks
else:
  lowBank = 0

if mode == 1 and ramBanks > 1:
  ramBank = (bankUpper & 3) % ramBanks
else:
  ramBank = 0
```

| Window | Mode 0 | Mode 1 |
| --- | --- | --- |
| `0x0000`–`0x3FFF` | ROM bank 0 | `((bankUpper & 3) << 5) % romBanks` |
| `0x4000`–`0x7FFF` | `(low5 OR ((bankUpper & 3) << 5)) % romBanks` | `low5 % romBanks` |
| `0xA000`–`0xBFFF` | RAM bank 0 | `(bankUpper & 3) % ramBanks` when `ramBanks` > 1; RAM bank 0 when `ramBanks` is 1 |

OR in that table is the bitwise or in the listing. `low5` is the value after 0 becomes 1. The RAM row is the bank used once the enable check has opened the window.

The low ROM byte is `rom[lowBank * 0x4000 + addr]`. The high ROM byte is `rom[highBank * 0x4000 + (addr - 0x4000)]`. An index past the end of the ROM reads as `0xFF`. A RAM read past the end of the buffer is `0xFF`.

Mode 0 with `low5` 1 and `bankUpper` 1 selects high bank `1 | (1 << 5)`, which is 33. Mode 1 with `bankUpper` 1 selects low bank `1 << 5`, which is 32. `ramSizeBytes` of `0x8000` is 4 RAM banks, so that same `bankUpper` selects RAM bank `1 % 4`, which is 1.

## createCartridge

`createCartridge` calls `parseCartridgeHeader(rom)`. Cart types `0x01` (MBC1), `0x02` (MBC1+RAM), and `0x03` (MBC1+RAM+Battery) each return `new Mbc1Cartridge(rom, header.romBanks, header.ramSizeBytes)`. Types `0x00`, `0x08`, and `0x09` stay on `RomOnlyCartridge`.

ROM size code `0x02` at `0x0148` is 8 banks in the table in `header.ts`, so bank 3 modulo 8 is 3. RAM size code `0x00` at `0x0149` is 0 bytes, so the constructor’s `ramBanks` is 0.

## The tests

`romWithBanks(banks)` allocates `banks * 0x4000` bytes and writes `b & 0xff` at the first byte of bank `b`. `read(0x4000)` returns that byte for `highBank`. `read(0x0000)` returns it for `lowBank`.

`new Mbc1Cartridge(romWithBanks(8), 8, 0x2000)` reads `0x4000` as 1. `write(0x2000, 0x03)` then `read(0x4000)` is 3.

A second cartridge with those arguments calls `write(0x2000, 0x00)`. `read(0x4000)` is 1.

`new Mbc1Cartridge(romWithBanks(4), 4, 0x2000)` calls `write(0x0000, 0x0A)` and `write(0xA000, 0x55)`. `read(0xA000)` is `0x55`.

Another cartridge with those arguments reads `0xA000` as `0xFF`. `write(0xA000, 0x55)` leaves `read(0xA000)` at `0xFF`.

`new Mbc1Cartridge(romWithBanks(64), 64, 0x2000)` calls `write(0x2000, 0x01)` and `write(0x4000, 0x01)`. `1 | (1 << 5)` is 33 and `33 % 64` is 33, so `read(0x4000)` is 33.

`new Mbc1Cartridge(romWithBanks(64), 64, 0x8000)` calls `write(0x0000, 0x0A)`, `write(0x4000, 0x01)`, and `write(0x6000, 0x01)`. `(1 << 5) % 64` is 32, so `read(0x0000)` is 32. `bankUpper` is 1 and `mode` is 1, so the RAM bank is 1. `write(0xA000, 0x42)` stores `0x42` in that bank. `write(0x4000, 0x00)` sets the RAM bank to 0, and `read(0xA000)` is `0x00`. `write(0x4000, 0x01)` sets the RAM bank to 1, and `read(0xA000)` is `0x42`.

One more `new Mbc1Cartridge(romWithBanks(4), 4, 0x2000)` calls `write(0x0000, 0x0A)` and `write(0xA000, 0x55)`. `saveRam[0]` is `0x55`.

`createCartridge` on `romWithBanks(8)` with `rom[0x147] = 0x01` and `rom[0x148] = 0x02` reads `0x4000` as 1. `write(0x2000, 0x03)` then `read(0x4000)` is 3. A new `romWithBanks(8)` with `rom[0x147] = 0x02` and `rom[0x148] = 0x02` does that read, write, and read, and the values are 1 then 3. A new `romWithBanks(8)` with `rom[0x147] = 0x03`, `rom[0x148] = 0x02`, and `rom[0x149] = 0x00` does that sequence, and the values are 1 then 3.

## Files to edit

- `src/cartridge/mbc1.ts`
- `src/cartridge/index.ts`

Leave MBC2 and MBC3 for lesson 19.
