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
   * @param {object} [context={}] Optional Seat-to-Destination planner context from React store.
   * @returns {string}
   */
  getResponse(query, context = {}) {
    const lower = Security.sanitize(String(query ?? '')).toLowerCase();
    const state = simulator.state;
    const isEmergency = simulator.mode === 'emergency';
    const blocked = simulator.blockedZones || new Set();

    const seatLabel = context?.selectedSeat
      ? `Sec ${context.selectedSeat.sectionId.replace('section_', '')} · ${context.selectedSeat.tier} · Row ${context.selectedSeat.row} Seat ${context.selectedSeat.seat}`
      : null;
    const destLabel = context?.destinationLabel || context?.destinationId || null;
    const wpLabel = context?.waypointLabel || context?.waypointId || null;
    const profileLabel = context?.routeProfile ? String(context.routeProfile).replace('_', ' ') : null;
    const bestWin = context?.bestDepartureWindow || null;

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
      const seatPrefix = seatLabel ? `From ${seatLabel}: ` : '';

      if (recommendedExit) {
        return `EMERGENCY EVACUATION ACTIVE. ${seatPrefix}Please do not stop for concessions or interior areas. Proceed immediately to ${recommendedExit.name} (${Math.round(recommendedExit.density * 100)}% density), currently the clearest open exit.${blockedNotice} Use Find Path to plot your evacuation route.`;
      }
      return `EMERGENCY EVACUATION ACTIVE. ${seatPrefix}Please follow venue staff instructions and proceed to the nearest open exit immediately.${blockedNotice}`;
    }

    // ── Seat Planner & Best-Time-to-Leave context responses ────
    if (lower.includes('when') || lower.includes('time to leave') || lower.includes('depart') || lower.includes('window')) {
      if (bestWin) {
        const savedText =
          bestWin.timeSavedSec > 10
            ? ` (saves ~${Math.round(bestWin.timeSavedSec / 60 * 10) / 10} min vs leaving now)`
            : '';
        const whenText = bestWin.offsetMin === 0 ? 'leaving now (0m)' : `in +${bestWin.offsetMin} min`;
        return `FORECAST · BEST WINDOW: ${whenText}${savedText} for ${seatLabel ? `${seatLabel} → ` : ''}${destLabel || 'your gate'} via ${profileLabel || 'selected'} route. Est. ETA ${bestWin.etaMin} min, peak zone congestion ${bestWin.peakDensityPct}%.`;
      }
    }

    if (lower.includes('my seat') || lower.includes('route') || lower.includes('plan') || lower.includes('accessible') || lower.includes('step-free') || lower.includes('step free')) {
      if (seatLabel && destLabel) {
        const stopText = wpLabel ? ` via ${wpLabel}` : '';
        const etaText = typeof context?.activeEtaMin === 'number' ? ` Est. ETA ${context.activeEtaMin} min.` : '';
        const stepText = context?.stepFreeOnly || context?.routeProfile === 'accessible' ? ' Step-free path prioritized.' : '';
        const winText = bestWin ? ` Best window: ${bestWin.offsetMin === 0 ? 'Now' : `+${bestWin.offsetMin}m`} (FORECAST).` : '';
        return `Active plan: ${seatLabel} → ${destLabel}${stopText} (${profileLabel || 'fastest'} profile).${etaText}${stepText}${winText}`;
      }
    }

    // ── Normal / peak advisory responses ───────────────────────
    const openZones = state.zones.filter((z) => !blocked.has(z.id));

    if (lower.includes('exit') || lower.includes('gate') || lower.includes('leave') || lower.includes('evac')) {
      const exits = openZones
        .filter((z) => EXIT_IDS.has(z.id))
        .sort((a, b) => a.density - b.density);
      if (exits.length > 0) {
        const suffix = bestWin ? ` Forecast best leave window: ${bestWin.offsetMin === 0 ? 'now' : `+${bestWin.offsetMin}m`}.` : '';
        return `${exits[0].name} is currently the least crowded exit at ${Math.round(exits[0].density * 100)}% density.${suffix}`;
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

    return seatLabel
      ? `Tracking ${seatLabel} → ${destLabel || 'Gate A'}. Ask about your route, best time to leave, shortest wait time, or clearest exit gate.`
      : 'Use the live map to check zone densities, or ask me about the least crowded area, shortest wait time, or best exit gate.';
  }

  /**
   * Returns a rich Copilot payload containing grounded live metric citations
   * and structured one-click actions rendered as interactive chips in ChatbotDrawer.
   *
   * @param {string} query
   * @param {object} [context={}]
   * @returns {{ text: string, actions: Array<{ id: string, label: string, type: string, value?: any }>, citations: string[] }}
   */
  getCopilotResponse(query, context = {}) {
    const text = this.getResponse(query, context);
    const state = simulator.state;
    const isEmergency = simulator.mode === 'emergency';
    const blocked = simulator.blockedZones || new Set();
    const actions = [];
    const citations = [];

    const openExits = state.zones
      .filter((z) => EXIT_IDS.has(z.id) && !blocked.has(z.id))
      .sort((a, b) => a.density - b.density);
    const peakZone = [...state.zones].sort((a, b) => b.density - a.density)[0];

    if (openExits.length > 0) {
      citations.push(`${openExits[0].name}: ${Math.round(openExits[0].density * 100)}%`);
    }
    if (peakZone) {
      citations.push(`Peak ${peakZone.name}: ${Math.round(peakZone.density * 100)}%`);
    }
    if (typeof context?.activeEtaMin === 'number') {
      citations.push(`ETA ${context.activeEtaMin}m`);
    }
    if (context?.prediction?.engine) {
      const band = context.prediction.varianceBandPct ?? 0;
      citations.push(`${context.prediction.engine} ±${band}%`);
    }
    if (Array.isArray(context?.gateLoadBalance) && context.gateLoadBalance.length === 2) {
      const [ga, gb] = context.gateLoadBalance;
      citations.push(`Split A ${ga.sharePct}% / B ${gb.sharePct}%`);
    }

    if (isEmergency) {
      if (openExits[0]) {
        actions.push({
          id: `switch_${openExits[0].id}`,
          label: `Route to ${openExits[0].name}`,
          type: 'set_destination',
          value: openExits[0].id,
        });
      }
      actions.push({
        id: 'enable_step_free',
        label: 'Enable Step-Free',
        type: 'enable_step_free',
        value: true,
      });
      actions.push({
        id: 'toggle_follow_through',
        label: 'Simulate Follow-Through',
        type: 'toggle_follow_through',
        value: true,
      });
      return { text, actions, citations };
    }

    // Recommend switching to the clearest open gate
    const bestExit = openExits[0];
    if (bestExit && context?.destinationId !== bestExit.id) {
      actions.push({
        id: `switch_${bestExit.id}`,
        label: `Switch to ${bestExit.name}`,
        type: 'set_destination',
        value: bestExit.id,
      });
    } else if (bestExit) {
      const other = openExits[1];
      if (other) {
        actions.push({
          id: `switch_${other.id}`,
          label: `Try ${other.name}`,
          type: 'set_destination',
          value: other.id,
        });
      }
    }

    // Apply best forecast departure window
    const bestWin = context?.bestDepartureWindow;
    if (bestWin && typeof bestWin.offsetMin === 'number' && bestWin.offsetMin !== context?.departureOffsetMin) {
      actions.push({
        id: `apply_win_${bestWin.offsetMin}`,
        label: bestWin.offsetMin === 0 ? 'Leave Now (0m)' : `Apply +${bestWin.offsetMin}m window`,
        type: 'apply_window',
        value: bestWin.offsetMin,
      });
    }

    // Block congested food court if >= 75% and still open
    const foodZone = state.zones.find((z) => z.id === 'food_court');
    if (foodZone && foodZone.density >= 0.75 && !blocked.has('food_court')) {
      actions.push({
        id: 'block_food_court',
        label: 'Block Food Court',
        type: 'toggle_block_zone',
        value: 'food_court',
      });
    }

    if (!context?.stepFreeOnly) {
      actions.push({
        id: 'enable_step_free',
        label: 'Enable Step-Free',
        type: 'enable_step_free',
        value: true,
      });
    }

    actions.push({
      id: 'toggle_follow_through',
      label: context?.followThroughEnabled ? 'Stop Follow-Through' : 'Start Follow-Through',
      type: 'toggle_follow_through',
      value: !context?.followThroughEnabled,
    });

    return { text, actions: actions.slice(0, 4), citations: citations.slice(0, 4) };
  }

  /** Alias kept for backwards compatibility. */
  getMockResponse(query) {
    return this.getResponse(query);
  }
}
