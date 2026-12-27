/* All sound is synthesized, so there are no audio files to license. */
(function (root) {
  "use strict";
  const settings = root.ASTRION_SAVE.data.settings;
  let ctx, master, music, sfx, noise, step = 0, nextNote = 0;

  function apply() {
    if (!ctx) return;
    master.gain.value = settings.sound ? 1 : 0;
    music.gain.value = settings.music * 0.5;
    sfx.gain.value = settings.sfx * 0.6;
  }
  function unlock() {
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain(); master.connect(ctx.destination);
      music = ctx.createGain(); music.connect(master);
      sfx = ctx.createGain(); sfx.connect(master);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      apply();
      setInterval(schedule, 200);
    }
    if (ctx.state === "suspended" && !document.hidden) ctx.resume();
  }
  function tone(out, type, from, to, at, dur, vol, attack) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + (attack || 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g); g.connect(out);
    o.start(at); o.stop(at + dur + 0.05);
  }
  function boom(dur, freq, vol) {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
    src.buffer = noise;
    f.type = "lowpass"; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(sfx);
    src.start(t); src.stop(t + dur);
  }
  // Slow ambient progression; the root shifts every few minutes so long sessions do not loop audibly.
  const CHORDS = [[0, 3, 7], [-4, 0, 3], [-7, -4, 0], [-2, 2, 5]];
  const hz = (n) => 220 * Math.pow(2, n / 12);
  function schedule() {
    if (!ctx || ctx.state !== "running") return;
    if (nextNote < ctx.currentTime) nextNote = ctx.currentTime + 0.1;
    while (nextNote < ctx.currentTime + 0.6) {
      const shift = [0, 2, -3, 5][Math.floor(step / 512) % 4];
      const chord = CHORDS[Math.floor(step / 16) % 4];
      if (step % 16 === 0) chord.forEach((n) => tone(music, "sine", hz(n - 12 + shift), hz(n - 12 + shift), nextNote, 6.2, 0.22, 2));
      if (step % 2 === 0 && Math.random() < 0.55) {
        const n = chord[Math.floor(Math.random() * 3)] + shift + (Math.random() < 0.3 ? 12 : 0);
        tone(music, "triangle", hz(n), hz(n), nextNote, 0.7, 0.09);
      }
      nextNote += 0.375;
      step++;
    }
  }
  const effects = {
    fire: (t) => tone(sfx, "square", 880, 220, t, 0.12, 0.12),
    break: () => boom(0.45, 900, 0.7),
    clang: (t) => tone(sfx, "triangle", 1400, 900, t, 0.1, 0.2),
    hull: () => boom(0.3, 400, 0.9),
    destroyed: () => boom(1.1, 600, 1),
    hyperspace: (t) => tone(sfx, "sawtooth", 120, 1600, t, 0.4, 0.15),
    ufo: (t) => { tone(sfx, "sine", 500, 700, t, 0.25, 0.2); tone(sfx, "sine", 700, 500, t + 0.25, 0.25, 0.2); },
    won: (t) => [0, 4, 7, 12].forEach((n, i) => tone(sfx, "triangle", hz(n + 12), hz(n + 12), t + i * 0.13, 0.5, 0.25)),
    wave: (t) => tone(sfx, "sine", 440, 880, t, 0.35, 0.2),
    sector: (t) => tone(sfx, "sine", 330, 660, t, 0.8, 0.25),
    click: (t) => tone(sfx, "sine", 660, 880, t, 0.06, 0.12),
  };
  root.ASTRION_AUDIO = {
    unlock, apply,
    play(name) { if (ctx && ctx.state === "running" && effects[name]) effects[name](ctx.currentTime); },
    suspend(on) { if (ctx) on ? ctx.suspend() : ctx.resume(); },
  };
})(window);
