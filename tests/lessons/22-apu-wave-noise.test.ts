import { describe, expect, it } from 'vitest';
import { Apu } from '@emu/apu/apu.js';

describe('lesson 22 — wave & noise', () => {
  it('writes wave RAM', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    apu.write(0xff30, 0xab);
    expect(apu.read(0xff30)).toBe(0xab);
  });

  it('triggers noise channel', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    apu.write(0xff24, 0x77);
    apu.write(0xff25, 0xff);
    apu.write(0xff21, 0xf0);
    apu.write(0xff22, 0x00);
    apu.write(0xff23, 0x80);
    apu.step(4096);
    expect(apu.read(0xff26) & 0x08).toBe(0x08);
    const { left } = apu.drainSamples();
    const energy = left.reduce((a, b) => a + Math.abs(b), 0);
    expect(energy).toBeGreaterThan(0);
  });

  it('plays CH3 from wave RAM', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    apu.write(0xff24, 0x77);
    apu.write(0xff25, 0xff);
    apu.write(0xff30, 0xff);
    apu.write(0xff1a, 0x80);
    apu.write(0xff1c, 0x20);
    apu.write(0xff1e, 0x80);
    apu.step(4096);
    expect(apu.read(0xff26) & 0x04).toBe(0x04);
    const { left } = apu.drainSamples();
    const energy = left.reduce((a, b) => a + Math.abs(b), 0);
    expect(energy).toBeGreaterThan(0);
  });

  it('mutes CH3 when the volume code is 0', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    apu.write(0xff24, 0x77);
    apu.write(0xff25, 0xff);
    apu.write(0xff30, 0xff);
    apu.write(0xff1a, 0x80);
    apu.write(0xff1c, 0x00);
    apu.write(0xff1e, 0x80);
    apu.step(4096);
    expect(apu.read(0xff26) & 0x04).toBe(0x04);
    const { left, right } = apu.drainSamples();
    const leftEnergy = left.reduce((a, b) => a + Math.abs(b), 0);
    const rightEnergy = right.reduce((a, b) => a + Math.abs(b), 0);
    expect(leftEnergy).toBe(0);
    expect(rightEnergy).toBe(0);
  });

  it('accepts the noise width bit', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    apu.write(0xff24, 0x77);
    apu.write(0xff25, 0xff);
    apu.write(0xff21, 0xf0);
    apu.write(0xff22, 0x08);
    apu.write(0xff23, 0x80);
    apu.step(4096);
    expect(apu.read(0xff26) & 0x08).toBe(0x08);
    const { left } = apu.drainSamples();
    const energy = left.reduce((a, b) => a + Math.abs(b), 0);
    expect(energy).toBeGreaterThan(0);
  });
});
