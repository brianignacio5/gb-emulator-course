import { describe, expect, it } from 'vitest';
import { createAudioPump } from '@emu/ui/audio.js';
import { Apu } from '@emu/apu/apu.js';

type RecordedCopy = { data: Float32Array; channel: number };

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];

  readonly sampleRate: number;
  readonly currentTime = 0;
  readonly destination = {};
  resumeCount = 0;
  readonly buffers: { channels: number; length: number; rate: number; copies: RecordedCopy[] }[] = [];
  readonly starts: number[] = [];

  constructor(options?: { sampleRate?: number }) {
    this.sampleRate = options?.sampleRate ?? Number.NaN;
    FakeAudioContext.instances.push(this);
  }

  resume(): void {
    this.resumeCount += 1;
  }

  createBuffer(channels: number, length: number, rate: number): {
    copyToChannel: (data: Float32Array, channel: number) => void;
    duration: number;
  } {
    const recorded = { channels, length, rate, copies: [] as RecordedCopy[] };
    this.buffers.push(recorded);
    return {
      copyToChannel: (data: Float32Array, channel: number) => {
        recorded.copies.push({ data, channel });
      },
      duration: length / rate,
    };
  }

  createBufferSource(): {
    buffer: unknown;
    connect: (dest: unknown) => void;
    start: (when: number) => void;
  } {
    return {
      buffer: null,
      connect: () => {},
      start: (when: number) => {
        this.starts.push(when);
      },
    };
  }
}

function withFakeAudioContext(run: () => void): void {
  const previous = globalThis.AudioContext;
  const ctor = FakeAudioContext as unknown as typeof AudioContext;
  FakeAudioContext.instances = [];
  globalThis.AudioContext = ctor;
  (global as unknown as { AudioContext: typeof AudioContext }).AudioContext = ctor;
  try {
    run();
  } finally {
    if (previous === undefined) {
      delete (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
    } else {
      globalThis.AudioContext = previous;
    }
  }
}

describe('lesson 23 — browser audio helper', () => {
  it('createAudioPump returns resume and pump', () => {
    const apu = new Apu();
    const pump = createAudioPump(() => apu.drainSamples());
    expect(typeof pump.resume).toBe('function');
    expect(typeof pump.pump).toBe('function');
    expect(() => {
      pump.resume();
      pump.pump();
    }).not.toThrow();
  });

  it('schedules a stereo buffer and skips an empty drain', () => {
    withFakeAudioContext(() => {
      const left = Float32Array.from([0.5, -0.25]);
      const right = Float32Array.from([0.25, 0.5]);
      const pump = createAudioPump(() => ({ left, right }));
      pump.resume();
      pump.pump();

      expect(FakeAudioContext.instances).toHaveLength(1);
      const ctx = FakeAudioContext.instances[0]!;
      expect(ctx.resumeCount).toBe(1);
      expect(ctx.buffers).toHaveLength(1);
      expect([ctx.buffers[0]!.channels, ctx.buffers[0]!.length, ctx.buffers[0]!.rate]).toEqual([
        2, 2, 44100,
      ]);
      expect(ctx.buffers[0]!.copies.map((copy) => copy.channel)).toEqual([0, 1]);
      expect(Array.from(ctx.buffers[0]!.copies[0]!.data)).toEqual([0.5, -0.25]);
      expect(Array.from(ctx.buffers[0]!.copies[1]!.data)).toEqual([0.25, 0.5]);
      expect(ctx.starts).toEqual([0]);

      const empty = createAudioPump(() => ({
        left: new Float32Array(0),
        right: new Float32Array(0),
      }));
      empty.pump();
      expect(FakeAudioContext.instances).toHaveLength(2);
      expect(FakeAudioContext.instances[1]!.buffers).toHaveLength(0);
    });
  });
});
