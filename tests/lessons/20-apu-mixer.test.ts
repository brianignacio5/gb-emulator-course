import { describe, expect, it } from 'vitest';
import { Apu } from '@emu/apu/apu.js';

describe('lesson 20 — APU mixer & power', () => {
  it('NR52 power bit', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    expect(apu.read(0xff26) & 0x80).toBe(0x80);
    apu.write(0xff26, 0x00);
    expect(apu.read(0xff26) & 0x80).toBe(0);
  });

  it('reads NR52 as 0xF0 while on and 0x70 while off', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    expect(apu.read(0xff26)).toBe(0xf0);
    apu.write(0xff26, 0x00);
    expect(apu.read(0xff26)).toBe(0x70);
  });

  it('reads NR50 and NR51 back while powered', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    apu.write(0xff24, 0x77);
    apu.write(0xff25, 0xff);
    expect(apu.read(0xff24)).toBe(0x77);
    expect(apu.read(0xff25)).toBe(0xff);
  });

  it('clears NR50 and NR51 when power turns off', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    apu.write(0xff24, 0x77);
    apu.write(0xff25, 0xff);
    apu.write(0xff26, 0x00);
    expect(apu.read(0xff24)).toBe(0);
    expect(apu.read(0xff25)).toBe(0);
  });

  it('keeps NR50 at 0 when written while powered off', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    apu.write(0xff26, 0x00);
    apu.write(0xff24, 0x11);
    expect(apu.read(0xff24)).toBe(0);
    apu.write(0xff26, 0x80);
    expect(apu.read(0xff24)).toBe(0);
  });

  it('mixSample returns finite stereo values', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    apu.write(0xff24, 0x77);
    apu.write(0xff25, 0xff);
    const s = apu.mixSample();
    expect(Number.isFinite(s.left)).toBe(true);
    expect(Number.isFinite(s.right)).toBe(true);
  });

  it('mixes silence with full volume and every route enabled', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    apu.write(0xff24, 0x77);
    apu.write(0xff25, 0xff);
    expect(apu.mixSample()).toEqual({ left: 0, right: 0 });
  });

  it('mixSample returns silence while powered off', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x00);
    expect(apu.mixSample()).toEqual({ left: 0, right: 0 });
  });

  it('step(8192) pushes 86 samples into each buffer', () => {
    const apu = new Apu();
    apu.write(0xff26, 0x80);
    apu.step(8192);
    expect(apu.leftBuffer.length).toBe(86);
    expect(apu.rightBuffer.length).toBe(86);
  });
});
