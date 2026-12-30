import { simulator } from '../simulation/simulator.js';
import { Security } from '../utils/security.js';

const EXIT_IDS = new Set(['gate_a', 'gate_b']);

export class Chatbot {
  constructor() {
    this.fab = typeof document !== 'undefined' ? document.getElementById('open-chat') : null;
    this.window = typeof document !== 'undefined' ? document.getElementById('chat-window') : null;
    this.closeBtn = typeof document !== 'undefined' ? document.getElementById('close-chat') : null;
    this.messagesContainer = typeof document !== 'undefined' ? document.getElementById('chat-messages') : null;
    this.input = typeof document !== 'undefined' ? document.getElementById('chat-input-field') : null;
    this.sendBtn = typeof document !== 'undefined' ? document.getElementById('send-chat-btn') : null;

    this.bindEvents();
  }

  bindEvents() {
    if (this.fab && this.window) {
      this.fab.addEventListener('click', () => this.open());
    }
    if (this.closeBtn && this.window && this.fab) {
      this.closeBtn.addEventListener('click', () => this.close());
    }
    if (this.sendBtn) {
      this.sendBtn.addEventListener('click', () => this.handleSend());
      const form = this.sendBtn.closest?.('form');
      if (form) {
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          this.handleSend();
        });
      }
    }
    if (this.input) {
      this.input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.handleSend();
        } else if (e.key === 'Escape') {
          this.close();
        }
      });
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this.window && !this.window.classList.contains('hidden')) {
          this.close();
        }
      });
    }
  }

  open() {
    if (!this.window || !this.fab) return;
    this.window.classList.remove('hidden');
    this.fab.classList.add('hidden');
    this.fab.setAttribute('aria-expanded', 'true');
    this.input?.focus();
  }

  close() {
    if (!this.window || !this.fab) return;
    this.window.classList.add('hidden');
    this.fab.classList.remove('hidden');
    this.fab.setAttribute('aria-expanded', 'false');
    this.fab.focus();
  }

  handleSend() {
    if (!this.input) return;
    const text = this.input.value.trim();
    if (!text) return;

    this.addMessage(text, 'user');
    this.input.value = '';

    setTimeout(() => {
      const response = this.getResponse(text);
      this.addMessage(response, 'ai');
    }, 350);
  }

  addMessage(text, sender) {
    if (!this.messagesContainer) return;
    const el = document.createElement('div');
    el.className = `message ${sender === 'user' ? 'user' : 'ai'}`;
    // textContent prevents XSS injection regardless of input
    el.textContent = String(text ?? '');
    this.messagesContainer.appendChild(el);
    this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
  }

  /**
   * Generates a deterministic, state-aware assistant response.
   * During active emergency evacuation, NEVER recommends amenities or blocked zones.
   *
   * @param {string} query
   * @returns {string}
   */
  getResponse(query) {
    const lower = Security.sanitize(String(query ?? '')).toLowerCase();
    const state = simulator.state;
    const isEmergency = simulator.mode === 'emergency';
    const blocked = simulator.blockedZones || new Set();

    // ── Emergency override: safety & evacuation ONLY ───────────
    if (isEmergency) {
      const openExits = state.zones
        .filter((z) => EXIT_IDS.has(z.id) && !blocked.has(z.id))
        .sort((a, b) => a.density - b.density);

      const recommendedExit = openExits[0];
      const blockedNames = state.zones
        .filter((z) => blocked.has(z.id))
        .map((z) => z.name);

      const blockedNotice =
        blockedNames.length > 0 ? ` Avoid blocked areas: ${blockedNames.join(', ')}.` : '';

      if (recommendedExit) {
        return `EMERGENCY EVACUATION ACTIVE. Please do not stop for concessions or interior areas. Proceed immediately to ${recommendedExit.name} (${Math.round(recommendedExit.density * 100)}% density), currently the clearest open exit.${blockedNotice} Use Find Path to plot your evacuation route.`;
      }
      return `EMERGENCY EVACUATION ACTIVE. Please follow venue staff instructions and proceed to the nearest open exit immediately.${blockedNotice}`;
    }

    // ── Normal / peak advisory responses ───────────────────────
    const openZones = state.zones.filter((z) => !blocked.has(z.id));

    if (lower.includes('exit') || lower.includes('gate') || lower.includes('leave') || lower.includes('evac')) {
      const exits = openZones
        .filter((z) => EXIT_IDS.has(z.id))
        .sort((a, b) => a.density - b.density);
      if (exits.length > 0) {
        return `${exits[0].name} is currently the least crowded exit at ${Math.round(exits[0].density * 100)}% density.`;
      }
    }

    if (lower.includes('food') || lower.includes('eat')) {
      const foodOptions = state.waitTimes
        .filter((w) => w.id !== 'rest' && w.id !== 'merch')
        .sort((a, b) => a.time - b.time);
      const bestFood = foodOptions[0];
      if (bestFood) {
        return `Right now, ${bestFood.name} has the shortest food wait at approximately ${bestFood.time} minutes.`;
      }
    }

    if (lower.includes('lowest wait') || lower.includes('shortest wait')) {
      const bestWait = [...state.waitTimes].sort((a, b) => a.time - b.time)[0];
      if (bestWait) {
        return `Right now, ${bestWait.name} has the shortest wait overall at approximately ${bestWait.time} minutes.`;
      }
    }

    if (lower.includes('avoid') || lower.includes('crowd') || lower.includes('empty') || lower.includes('best')) {
      const sorted = [...openZones].sort((a, b) => a.density - b.density);
      const bestZone = sorted[0];
      const worstZone = sorted[sorted.length - 1];
      if (bestZone && worstZone) {
        return `${bestZone.name} is currently the least congested (${Math.round(bestZone.density * 100)}%). Avoid ${worstZone.name} (${Math.round(worstZone.density * 100)}%).`;
      }
    }

    if (lower.includes('restroom')) {
      const restroom = state.waitTimes.find((w) => w.id === 'rest');
      if (restroom) {
        return `North Restrooms currently have an estimated ${restroom.time}-minute wait.`;
      }
    }

    return 'Use the live map to check zone densities, or ask me about the least crowded area, shortest wait time, or best exit gate.';
  }

  /** Alias kept for backwards compatibility. */
  getMockResponse(query) {
    return this.getResponse(query);
  }
}
