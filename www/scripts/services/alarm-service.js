/**
 * Motor de alertas sonoras con Web Audio API (sin archivos de audio externos).
 */
let audioCtx = null;
const lastPlayed = new Map();

function ensureAudioContext() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playToneSequence(notes, volume = 0.16) {
  const ctx = ensureAudioContext();
  if (!ctx) return;

  let offset = ctx.currentTime + 0.02;
  notes.forEach(({ freq, dur, gap = 0.05 }) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, offset);

    gain.gain.setValueAtTime(0.001, offset);
    gain.gain.exponentialRampToValueAtTime(volume, offset + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, offset + dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(offset);
    osc.stop(offset + dur + 0.02);
    offset += dur + gap;
  });
}

export function playWaitAlert() {
  playToneSequence([
    { freq: 523.25, dur: 0.14 },
    { freq: 659.25, dur: 0.22 },
  ], 0.18);
}

export function playKitchenAlert() {
  playToneSequence([
    { freq: 783.99, dur: 0.13 },
    { freq: 880.0, dur: 0.13 },
    { freq: 783.99, dur: 0.24 },
  ], 0.22);
}

export function playTapFeedback() {
  playToneSequence([{ freq: 440, dur: 0.04 }], 0.06);
}

export function triggerAlertWithCooldown(alertKey, type, soundEnabled, cooldownMs = 60000) {
  if (!soundEnabled) return;
  const now = Date.now();
  const prev = lastPlayed.get(alertKey) || 0;
  if (now - prev < cooldownMs) return;
  lastPlayed.set(alertKey, now);

  if (type === 'kitchen') {
    playKitchenAlert();
  } else {
    playWaitAlert();
  }
}

export function clearAlertCooldown(alertKey) {
  lastPlayed.delete(alertKey);
}
