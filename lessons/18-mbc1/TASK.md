# Task — Lesson 18

1. Implement `Mbc1Cartridge(rom, romBanks, ramSizeBytes)`.
   - Store the ROM.
   - Store `romBanks` as `Math.max(2, romBanks)`.
   - `ramBanks` is 0 when `ramSizeBytes` is 0, and `Math.max(1, Math.ceil(ramSizeBytes / 0x2000))` otherwise.
   - Allocate a RAM buffer of length `Math.max(ramSizeBytes, ramBanks * 0x2000)`, filled with `0x00`. `saveRam` returns that buffer.
   - Start with `ramEnable` false, `romBankLower` 1, `bankUpper` 0, and `mode` 0.

2. Implement the four register writes.
   - `0x0000`–`0x1FFF` sets `ramEnable = (value & 0x0F) === 0x0A`.
   - `0x2000`–`0x3FFF` sets `romBankLower = value & 0x1F`.
   - `0x4000`–`0x5FFF` sets `bankUpper = value & 0x03`.
   - `0x6000`–`0x7FFF` sets `mode = value & 0x01`.
   - Any other write outside `0xA000`–`0xBFFF` returns at once.

3. Implement `read` for the three windows. `romWithBanks(banks)` writes `b & 0xff` at the first byte of bank `b`, so `read(0x4000)` returns the high bank and `read(0x0000)` returns the low bank.
   - `0x0000`–`0x3FFF` returns `rom[lowBank * 0x4000 + addr]`. Mode 0 uses bank 0. Mode 1 uses `((bankUpper & 3) << 5) % romBanks`.
   - `0x4000`–`0x7FFF` takes `low5 = romBankLower & 0x1F`, replaces 0 with 1, ORs in `(bankUpper & 3) << 5` when `mode` is 0, then takes the result modulo `romBanks`. The byte is `rom[bank * 0x4000 + (addr - 0x4000)]`.
   - `0xA000`–`0xBFFF` returns `0xFF` when `ramEnable` is false or `ramBanks` is 0. Otherwise it returns `ram[ramBank * 0x2000 + (addr - 0xA000)]`. The RAM bank is 0 unless `mode` is 1 and `ramBanks` > 1, in which case it is `(bankUpper & 3) % ramBanks`.
   - Any other address returns `0xFF`.
   - An index past the end of `rom` returns `0xFF`.
   - An index past the end of `ram` returns `0xFF`.
   - `new Mbc1Cartridge(romWithBanks(8), 8, 0x2000)`: `read(0x4000)` is 1. After `write(0x2000, 0x03)`, `read(0x4000)` is 3.
   - Same arguments, `write(0x2000, 0x00)`: `read(0x4000)` is 1.
   - `new Mbc1Cartridge(romWithBanks(64), 64, 0x2000)`: `write(0x2000, 0x01)` and `write(0x4000, 0x01)`. `1 | (1 << 5)` is 33, so `read(0x4000)` is 33.
   - `new Mbc1Cartridge(romWithBanks(64), 64, 0x8000)`: `write(0x0000, 0x0A)`, `write(0x4000, 0x01)`, and `write(0x6000, 0x01)`. `(1 << 5) % 64` is 32, so `read(0x0000)` is 32.

4. Implement RAM writes. A write at `0xA000`–`0xBFFF` stores the byte at `ramBank * 0x2000 + (addr - 0xA000)` when `ramEnable` is true and `ramBanks` > 0. While `ramEnable` is false, or while `ramBanks` is 0, that write returns at once.
   - `new Mbc1Cartridge(romWithBanks(4), 4, 0x2000)`: `read(0xA000)` is `0xFF`. `write(0xA000, 0x55)` leaves `read(0xA000)` at `0xFF`.
   - Same arguments: `write(0x0000, 0x0A)`, `write(0xA000, 0x55)`, `read(0xA000)` is `0x55`, and `saveRam[0]` is `0x55`.
   - On the 64-bank cartridge with `0x8000` bytes of RAM from step 3: `write(0xA000, 0x42)` stores `0x42` in RAM bank 1. `write(0x4000, 0x00)` then `read(0xA000)` is `0x00`. `write(0x4000, 0x01)` then `read(0xA000)` is `0x42`.

5. In `createCartridge`, call `parseCartridgeHeader(rom)`. Types `0x01`, `0x02`, and `0x03` return `new Mbc1Cartridge(rom, header.romBanks, header.ramSizeBytes)`. Types `0x00`, `0x08`, and `0x09` stay on `RomOnlyCartridge`. ROM size code `0x02` is 8 banks. RAM size code `0x00` is 0 bytes.
   - `romWithBanks(8)` with `rom[0x147] = 0x01` and `rom[0x148] = 0x02`: `read(0x4000)` is 1. After `write(0x2000, 0x03)`, `read(0x4000)` is 3.
   - A new `romWithBanks(8)` with `rom[0x147] = 0x02` and `rom[0x148] = 0x02`: the same read and write return 1 then 3.
   - A new `romWithBanks(8)` with `rom[0x147] = 0x03`, `rom[0x148] = 0x02`, and `rom[0x149] = 0x00`: the same sequence returns 1 then 3.

6. Run `npm run test:lesson -- 18`. Edit `src/cartridge/mbc1.ts` and `src/cartridge/index.ts`. Leave MBC2 and MBC3 for lesson 19.
