import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Chatbot } from '../src/components/Chatbot.js';
import { simulator } from '../src/simulation/simulator.js';

vi.mock('../src/simulation/simulator.js', () => ({
  simulator: {
    mode: 'normal',
    blockedZones: new Set(),
    state: {
      zones: [
        { id: 'gate_a', name: 'Gate A', density: 0.35 },
        { id: 'gate_b', name: 'Gate B', density: 0.2 },
        { id: 'section_101', name: 'Section 101', density: 0.7 },
        { id: 'food_court', name: 'Main Food Court', density: 0.92 },
        { id: 'restroom_north', name: 'North Restrooms', density: 0.6 },
      ],
      waitTimes: [
        { id: 'food', name: 'Burger Stand 1', time: 12 },
        { id: 'rest', name: 'Restroom North', time: 4 },
        { id: 'merch', name: 'Merch Tent A', time: 20 },
      ],
    },
  },
}));

describe('Chatbot — Normal & Emergency Awareness', () => {
  let bot;

  beforeEach(() => {
    simulator.mode = 'normal';
    simulator.blockedZones = new Set();
    bot = new Chatbot();
  });

  it('constructs safely without DOM elements', () => {
    expect(() => new Chatbot()).not.toThrow();
  });

  it('recommends shortest wait food stand in normal mode', () => {
    const reply = bot.getResponse('where can I get food quickly?');
    expect(reply).toContain('Burger Stand 1');
    expect(reply).not.toContain('Restroom North');
  });

  it('never recommends food or amenities during active emergency evacuation', () => {
    simulator.mode = 'emergency';
    simulator.blockedZones = new Set(['food_court', 'restroom_north']);

    const reply = bot.getResponse('where is the best food with lowest wait?');
    expect(reply).toContain('EMERGENCY EVACUATION');
    expect(reply).toContain('Gate B'); // clearest open exit (20% vs Gate A 35%)
    expect(reply).not.toContain('Burger Stand');
    expect(reply).not.toContain('Merch Tent');
    expect(reply).toContain('Avoid blocked areas');
  });

  it('guides attendees away from blocked zones during emergency', () => {
    simulator.mode = 'emergency';
    simulator.blockedZones = new Set(['food_court', 'restroom_north', 'gate_b']);

    const reply = bot.getResponse('where should I go?');
    expect(reply).toContain('Gate A');
    expect(reply).not.toContain('proceed immediately to Gate B');
  });

  it('sanitizes input safely and handles empty queries', () => {
    const reply = bot.getResponse('<script>alert(1)</script>');
    expect(reply).not.toContain('<script>');
    expect(bot.getResponse('')).toBeTruthy();
  });
});
