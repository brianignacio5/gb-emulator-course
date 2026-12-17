import type { u8, u16 } from '../types.js';


const CPU_HZ = 4194304;

class Channel {
  enabled = false;
  volume = 0;
  frequency = 0;
  phase = 0;
  length = {
    length: 0,
    clock () {
      return;
    },
    enabled: false,
  };

  sample(): number {
    return 0;
  }

  step(cycles: number): void {
    return;
  }
}

export class ChannelWithEnvelope extends Channel {
  envelope = {
    volume: 0,
    initial: 0,
    increase: false,
    period: 0,
    timer: 0,
    clock: () => {
      return;
    },
  };
}

export class Channel1 extends ChannelWithEnvelope {
  clockSweep(): void {
    return;
  }
}

/** Lessons 20–22 */
export class Apu {
  readonly sampleRate = 44100;
  leftBuffer: number[] = [];
  rightBuffer: number[] = [];
  powered = false;
  nr50: u8 = 0;
  nr51: u8 = 0;
  frameSeq = 0;
  frameCycles = 0;
  framePeriod = 8192;
  sampleAcc = 0;
  ch1 = new Channel1();
  ch2 = new ChannelWithEnvelope();
  ch3 = new Channel();
  ch4 = new ChannelWithEnvelope();

  read(_addr: u16): u8 {
    if (_addr === 0xff26) { //NR52
      let v = this.powered ? 0x80 : 0;
      if (this.ch1.enabled) v |= 1;
      if (this.ch2.enabled) v |= 2;
      if (this.ch3.enabled) v |= 4;
      if (this.ch4.enabled) v |= 8;
      return v | 0x70;
    }
    if (_addr === 0xff24) return this.nr50;
    if (_addr === 0xff25) return this.nr51;
    return 0xFF;
  }

  write(_addr: u16, _value: u8): void {
    _value &= 0xff;
    if (_addr === 0xff26) {
      let on = (_value & 0x80) !== 0;
      if (!on) {
        for (let a = 0xff10; a <= 0xff25; a++) this.writePowered(a, 0);
        this.powered = false;
      } else if (!this.powered) {
        this.powered = true;
        this.frameSeq = 0;
      }
      return;
    }
    if (!this.powered && _addr !== 0xff26) return;
    this.writePowered(_addr, _value);
  }

  writePowered(_addr: u16, _value: u8): void {
    const i = _addr - 0xff10;

    switch (_addr) {
      case 0xff24:
        this.nr50 = _value;
        break;
      case 0xff25:
        this.nr51 = _value;
        break;
      default:
        break;
    }
  }

  step(_cycles: number): void {
    if (!this.powered) {
      this.sampleAcc += _cycles;
      return;
    }
    const cyclesPerSample = CPU_HZ / this.sampleRate;
    let remaining = _cycles;
    while (remaining > 0) {
      const untilSample = Math.ceil(cyclesPerSample - this.sampleAcc);
      const chunk = Math.min(remaining, Math.max(untilSample, 1));
      this.advance(chunk);
      remaining -= chunk;
      this.sampleAcc += chunk;
      while (this.sampleAcc >= cyclesPerSample) {
        this.sampleAcc -= cyclesPerSample;
        const s = this.mixSample();
        this.leftBuffer.push(s.left);
        this.rightBuffer.push(s.right);
      }
    }
  }

  advance(cycles: number): void {
    this.ch1.step(cycles);
    this.ch2.step(cycles);
    this.ch3.step(cycles);
    this.ch4.step(cycles);
    this.frameCycles += cycles;
    while (this.frameCycles >= this.framePeriod) {
      this.frameCycles -= this.framePeriod;
      this.clockFrameSequencer();
    }
  }

  clockFrameSequencer(): void {
    const step = this.frameSeq++ & 7;
    if (step === 0 || step === 2 || step === 4 || step === 6) {
      this.ch1.length.clock();
      this.ch2.length.clock();
      this.ch3.length.clock();
      this.ch4.length.clock();
      if (!this.ch1.length.enabled) this.ch1.enabled = false;
      if (!this.ch2.length.enabled) this.ch2.enabled = false;
      if (!this.ch3.length.enabled) this.ch3.enabled = false;
      if (!this.ch4.length.enabled) this.ch4.enabled = false;
    }
    if (step === 2 || step === 6) this.ch1.clockSweep();
    if (step === 7) {
      this.ch1.envelope.clock();
      this.ch2.envelope.clock();
      this.ch4.envelope.clock();
    }
  }

  mixSample(): { left: number; right: number } {
    if (!this.powered) {
      return { left: 0, right: 0 };
    }
    let left = 0;
    let right = 0;
    const s = [this.ch1.sample(), this.ch2.sample(), this.ch3.sample(), this.ch4.sample()];
    for (let i = 0; i < 4; i++) {
      if (this.nr51 & (1 << i)) right += s[i]!;
      if (this.nr51 & (1 << (i + 4))) left += s[i]!;
    }
    const volL = ((this.nr50 >> 4) & 7) + 1;
    const volR = (this.nr50 & 7) + 1;
    return { left: (left * volL) / 480, right: (right * volR) / 480 };
  }

  drainSamples(): { left: Float32Array; right: Float32Array } {
    throw new Error('TODO: lesson-23');
  }
}
