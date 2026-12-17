// Small synthesised sounds. Nothing to download, and nothing plays until the player has touched the page.
import { prefs } from './net.js';

let ctx = null;
export const sound = {
  on: prefs.get('sound', '1') === '1',
  toggle() { this.on = !this.on; prefs.set('sound', this.on ? '1' : '0'); },
  play(kind) {
    if (!this.on) return;
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      const now = ctx.currentTime;
      const knock = (t, freq, dur, vol) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'triangle'; o.frequency.setValueAtTime(freq, now + t); o.frequency.exponentialRampToValueAtTime(freq * 0.55, now + t + dur);
        g.gain.setValueAtTime(vol, now + t); g.gain.exponentialRampToValueAtTime(0.0008, now + t + dur);
        o.connect(g).connect(ctx.destination); o.start(now + t); o.stop(now + t + dur + 0.02);
      };
      if (kind === 'move') knock(0, 340, 0.07, 0.3);
      else if (kind === 'capture') { knock(0, 220, 0.09, 0.42); knock(0.03, 420, 0.06, 0.24); }
      else if (kind === 'check') { knock(0, 620, 0.08, 0.26); knock(0.09, 620, 0.1, 0.26); }
      else if (kind === 'end') { knock(0, 392, 0.16, 0.3); knock(0.14, 294, 0.28, 0.3); }
    } catch { /* no audio on this device */ }
  },
};
