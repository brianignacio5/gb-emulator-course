# Lesson 23: Browser audio

Lesson 22 fills `leftBuffer` and `rightBuffer`, and `drainSamples()` returns them. This lesson plays those buffers with an `AudioContext`.

`drainSamples()` copies the two arrays into `Float32Array`s, clears them, and returns `{ left, right }`. The APU records those samples at 44100 Hz. The pump plays them through the Web Audio API at that rate: one `AudioBuffer` frame per sample, queued on an `AudioContext`.

## The context

`createAudioPump(drain)` returns `{ resume, pump }`. `drain` is `() => ({ left, right })`. `ctx` and `nextTime` live in the closure, so one pump keeps a single context. Another call to `createAudioPump` has its own pair. Both methods start with `ensureContext`.

```text
ensureContext():
  if typeof AudioContext === "undefined" and globalThis.webkitAudioContext is undefined:
    return null
  if ctx is stored:
    return ctx
  if typeof AudioContext === "undefined":
    Ctor = globalThis.webkitAudioContext
  else:
    Ctor = AudioContext
  ctx = new Ctor({ sampleRate: 44100 })
  nextTime = ctx.currentTime
  return ctx
```

`resume` calls `ensureContext` and then `void c?.resume()`. A browser constructs the context suspended. `resume()` asks it to run. The `void` is there because `AudioContext.resume` returns a promise and this method returns nothing. When `ensureContext` returns null, the optional call does nothing.

## One pump

```text
pump():
  c = ensureContext()
  if c is null:
    return
  { left, right } = drain()
  if left.length === 0:
    return
  buffer = c.createBuffer(2, left.length, c.sampleRate)
  buffer.copyToChannel(left, 0)
  buffer.copyToChannel(right.length === left.length ? right : left, 1)
  src = c.createBufferSource()
  src.buffer = buffer
  src.connect(c.destination)
  startAt = max(c.currentTime, nextTime)
  src.start(startAt)
  nextTime = startAt + buffer.duration
```

`createBuffer(2, left.length, c.sampleRate)` is a stereo buffer with one frame per drained sample. Channel 0 receives `left`. Channel 1 receives `right` when `right.length === left.length`, and receives `left` when the lengths differ. `src.connect(c.destination)` sends the source to the speakers. `buffer.duration` is `left.length / sampleRate`.

`startAt` is the greater of `c.currentTime` and `nextTime`. The constructor stored `currentTime` in `nextTime`, so the first buffer starts at `currentTime`. After `start`, `nextTime` moves to `startAt + buffer.duration`, the end of that buffer. A later pump whose `nextTime` is still ahead of `currentTime` starts at `nextTime`, and the new buffer begins as the previous one ends. A later pump whose `nextTime` is already behind `currentTime` starts at `currentTime`.

```mermaid
flowchart TD
  pump["pump"] --> ensure["ensureContext"]
  ensure --> none{"context is null"}
  none -->|yes| stop["return"]
  none -->|no| take["drain left and right"]
  take --> empty{"left length is 0"}
  empty -->|yes| stop
  empty -->|no| make["createBuffer, 2 channels, left.length frames"]
  make --> copy["copy channel 0 from left, channel 1 from right or left"]
  copy --> play["connect a buffer source to destination"]
  play --> when["start at max of currentTime and nextTime"]
  when --> advance["nextTime = start plus buffer.duration"]
```

## The page

The tests do not execute `src/ui/main.ts`. They do not import it, and they do not look for a mute function. The calls belong in `src/ui/main.ts`.

```text
const audio = createAudioPump(() => emu.apu.drainSamples())
```

Call `audio.resume()` after `emu.loadRom`. Call `audio.resume()` from the mapped `keydown` listener too. That listener runs for every mapped key, and the first of those keys is a user gesture. The browser allows a suspended `AudioContext` to start from that gesture.

`audio.pump()` runs once per animation frame, after `emu.stepFrame()` and before the blit. The blit is `draw`, which writes the framebuffer with `putImageData`.

`index.html` has `<button id="mute" type="button">Mute</button>`. In `src/ui/main.ts`, clicking that button toggles a `muted` flag. While the flag is set, the frame calls `stepFrame` and the blit and skips `audio.pump()`. Samples stay in `leftBuffer` and `rightBuffer` until a later `pump` drains them.

```text
each animation frame, while the emulator is running:
  emu.stepFrame()
  when muted is clear:
    audio.pump()
  blit the framebuffer
```

## The tests

The first test builds an `Apu` and calls `createAudioPump(() => apu.drainSamples())`. `typeof pump.resume` is `'function'` and `typeof pump.pump` is `'function'`. It then calls `pump.resume()` and `pump.pump()` and expects that pair not to throw. Node has neither `AudioContext` nor `webkitAudioContext`, so `ensureContext` returns null and both methods return.

The second test saves `globalThis.AudioContext` and installs a fake constructor on `globalThis.AudioContext` and on `global.AudioContext`. A `finally` block restores the saved value. When the saved value was `undefined`, the block deletes the property. The fake's `currentTime` is `0` and `destination` is a plain object. The constructor sets `sampleRate` from the options it was given. `resume` counts its calls. `createBuffer(channels, length, rate)` records those three arguments and returns `{ copyToChannel, duration: length / rate }`. `copyToChannel` records the `Float32Array` and the channel index. `createBufferSource()` returns `{ buffer, connect, start }`, and `start` records the time it was given.

That test drains `left = Float32Array.from([0.5, -0.25])` and `right = Float32Array.from([0.25, 0.5])`, then calls `resume()` and `pump()`. One fake context exists. Its `resume` count is 1. `createBuffer` was called once, with channels `2`, length `2`, and rate `44100`. `copyToChannel` was called twice: channel 0 with `[0.5, -0.25]`, then channel 1 with `[0.25, 0.5]`. `start` was called once, with `0`. The fake's `currentTime` is `0`, and this first pump starts at `currentTime` because construction stored that value in `nextTime`.

A second `createAudioPump` returns an empty `left` `Float32Array` and an empty `right` `Float32Array`. `pump()` on it constructs a second context. That context's `createBuffer` list has length 0.

## Files to edit

- `src/ui/audio.ts`
- `src/ui/main.ts`
