import { describe, expect, it } from 'vitest';
import { Apu } from '@emu/apu/apu.js';

describe('lesson 21 — square channels', () => {
  it('triggers CH2 and produces non-zero samples after stepping', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    apu.write(0xff24, 0x77);
    apu.write(0xff25, 0xff);
    apu.write(0xff16, 0x80); // duty
    apu.write(0xff17, 0xf0); // volume envelope
    apu.write(0xff18, 0x00);
    apu.write(0xff19, 0x87); // trigger
    apu.step(8192);
    expect(apu.read(0xff26) & 0x02).toBe(0x02);
    const { left } = apu.drainSamples();
    const energy = left.reduce((a, b) => a + Math.abs(b), 0);
    expect(energy).toBeGreaterThan(0);
  });

  it('triggers CH1 and produces non-zero samples after stepping', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    apu.write(0xff24, 0x77);
    apu.write(0xff25, 0xff);
    apu.write(0xff10, 0x00); // sweep
    apu.write(0xff11, 0x80); // duty
    apu.write(0xff12, 0xf0); // volume envelope
    apu.write(0xff13, 0x00);
    apu.write(0xff14, 0x87); // trigger
    apu.step(8192);
    expect(apu.read(0xff26) & 0x01).toBe(0x01);
    const { left } = apu.drainSamples();
    const energy = left.reduce((a, b) => a + Math.abs(b), 0);
    expect(energy).toBeGreaterThan(0);
  });

  it('stays silent when the CH2 DAC is off', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    apu.write(0xff24, 0x77);
    apu.write(0xff25, 0xff);
    apu.write(0xff16, 0x80); // duty
    apu.write(0xff17, 0x00); // DAC off
    apu.write(0xff18, 0x00);
    apu.write(0xff19, 0x87); // trigger
    apu.step(8192);
    expect(apu.read(0xff26) & 0x02).toBe(0);
    const { left } = apu.drainSamples();
    const energy = left.reduce((a, b) => a + Math.abs(b), 0);
    expect(energy).toBe(0);
  });

  it('routes CH2 to the right when NR51 is 0x0F', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    apu.write(0xff24, 0x77);
    apu.write(0xff25, 0x0f); // right
    apu.write(0xff16, 0x80); // duty
    apu.write(0xff17, 0xf0); // volume envelope
    apu.write(0xff18, 0x00);
    apu.write(0xff19, 0x87); // trigger
    apu.step(8192);
    const { left, right } = apu.drainSamples();
    const leftEnergy = left.reduce((a, b) => a + Math.abs(b), 0);
    const rightEnergy = right.reduce((a, b) => a + Math.abs(b), 0);
    expect(leftEnergy).toBe(0);
    expect(rightEnergy).toBeGreaterThan(0);
  });
});
