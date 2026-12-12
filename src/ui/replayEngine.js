import { periodAt, sampleAt } from './replay.js';

/**
 * Plays a tracking replay: the clock, the minute-long chunks of frames it
 * needs, and everyone who draws from it. It lives outside React, so the
 * pitches can draw 60 times a second while the page updates about 5.
 *   watch(fn)      called whenever there is something new to draw
 *   subscribe(fn)  the same for React (useSyncExternalStore), with snapshot()
 */
export class ReplayEngine {
  constructor(meta, load, clock = {}) {
    this.meta = meta;
    this.load = load;
    this.now = clock.now || (() => performance.now());
    this.raf = clock.raf || ((fn) => requestAnimationFrame(fn));
    this.cancel = clock.cancel || ((id) => cancelAnimationFrame(id));
    this.t = 0;
    this.end = meta.total_duration_seconds || 5400;
    this.speed = 1;
    this.skipBreaks = true;
    this.playing = false;
    this.waiting = false;
    this.failed = false;
    this.chunks = new Map();
    this.pending = new Set();
    this.watchers = new Set();
    this.listeners = new Set();
    this.told = 0;
    this.handle = null;
    this.state = this.freeze();
    this.chunkOf = (n) => this.chunks.get(n);
    this.subscribe = (fn) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
    this.watch = (fn) => { this.watchers.add(fn); fn(); return () => this.watchers.delete(fn); };
    this.snapshot = () => this.state;
  }

  freeze() {
    return { t: this.t, playing: this.playing, speed: this.speed, skipBreaks: this.skipBreaks, waiting: this.waiting, failed: this.failed };
  }

  /** Something changed: draw it, and tell the page (now, or at most every 200 ms while playing). */
  changed(now = true) {
    this.watchers.forEach((fn) => fn());
    const at = this.now();
    if (!now && at - this.told < 200) return;
    this.told = at;
    this.state = this.freeze();
    this.listeners.forEach((fn) => fn());
  }

  start() {
    this.stopped = false;
    this.need();
  }

  stop() {
    this.stopped = true;
    this.pause();
  }

  /** Loads the minute being watched, the next, and the one before (a break can begin there). */
  need() {
    const n = Math.floor(this.t / 60);
    [n, n + 1, n - 1].forEach((i) => this.fetch(i));
  }

  async fetch(n) {
    const total = this.meta.total_chunks ?? Math.ceil(this.end / 60);
    if (n < 0 || n >= total || this.chunks.has(n) || this.pending.has(n) || this.stopped) return;
    this.pending.add(n);
    try {
      for (let tries = 0; ; tries += 1) {
        try {
          this.chunks.set(n, await this.load(n));
          break;
        } catch (err) {
          if (tries >= 2) throw err;
          await new Promise((r) => { setTimeout(r, 800 * (tries + 1)); });
        }
      }
      if (n === Math.floor(this.t / 60)) this.failed = false;
      this.changed();
    } catch {
      // Only worth saying when it's the minute on screen.
      if (n === Math.floor(this.t / 60)) {
        this.failed = true;
        this.pause();
      }
    } finally {
      this.pending.delete(n);
    }
  }

  retry() {
    this.failed = false;
    this.changed();
    this.need();
  }

  sample() {
    if (!this.last || this.last.t !== this.t || this.last.size !== this.chunks.size) {
      this.last = { t: this.t, size: this.chunks.size, at: sampleAt(this.chunkOf, this.t) };
    }
    return this.last.at;
  }

  period() {
    return periodAt(this.meta, this.t).period;
  }

  play() {
    if (this.playing || this.failed) return;
    if (this.t >= this.end) this.t = 0;
    this.playing = true;
    this.from = this.now();
    const step = () => {
      this.handle = this.raf(step);
      this.tick();
    };
    this.handle = this.raf(step);
    this.need();
    this.changed();
  }

  pause() {
    if (this.handle != null) this.cancel(this.handle);
    this.handle = null;
    this.playing = false;
    this.waiting = false;
    this.changed();
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  tick() {
    const at = this.now();
    // A tab left in the background comes back where it was.
    const dt = Math.min(0.25, (at - this.from) / 1000);
    this.from = at;
    // The frames aren't in yet: the clock waits for them.
    if (!this.chunks.has(Math.floor(this.t / 60))) {
      this.need();
      if (!this.waiting) {
        this.waiting = true;
        this.changed();
      }
      return;
    }
    const was = this.waiting;
    this.waiting = false;
    let t = this.t + dt * this.speed;
    if (this.skipBreaks) {
      const s = sampleAt(this.chunkOf, t);
      // Back a second early, so play is seen starting.
      if (s && !s.tracked && s.resumes != null && s.resumes - t > 1.5) t = s.resumes - 1;
    }
    this.t = Math.min(this.end, t);
    this.need();
    if (this.t >= this.end) this.pause();
    else this.changed(was);
  }

  seek(t) {
    this.t = Math.max(0, Math.min(this.end, t));
    this.failed = false;
    this.need();
    this.changed();
  }

  set(key, value) {
    this[key] = value;
    this.changed();
  }
}
