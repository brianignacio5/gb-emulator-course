export type SampleDrain = () => { left: Float32Array; right: Float32Array };

/** Lesson 23 */
export function createAudioPump(_drain: SampleDrain): {
  resume(): void;
  pump(): void;
} {
  let ctx : AudioContext | undefined;
  let nextTime = 0;

  function ensureContext(): AudioContext | null {
    if (typeof AudioContext === 'undefined' && typeof (globalThis as { webkitAudioContext?: AudioContext }).webkitAudioContext === 'undefined') {
      return null;
    }
    if (!ctx) {
      const ctor = typeof AudioContext !== 'undefined' ? AudioContext : (globalThis as { webkitAudioContext?: AudioContext }).webkitAudioContext;
      if (!ctor || typeof ctor !== 'function') {
        return null;
      }
      ctx = new ctor({ sampleRate: 44100 });
      nextTime = ctx.currentTime;
    }
    return ctx;
  }

  return {
    resume: () => {
      const ctx = ensureContext();
      void ctx?.resume();
    },
    pump: () => {
      const ctx = ensureContext();
      if (!ctx) return;
      const { left, right } = _drain();
      if (left.length === 0) return;
      const buffer = ctx.createBuffer(2, left.length, ctx.sampleRate);
      buffer.copyToChannel(left as Float32Array<ArrayBuffer>, 0);
      buffer.copyToChannel(
        (right.length === left.length ? right : left) as Float32Array<ArrayBuffer>,
        1,
      );
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      const start = Math.max(ctx.currentTime, nextTime);
      src.start(start);
      nextTime = start + buffer.duration;
    },
  };
}
