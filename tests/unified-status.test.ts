import { describe, it, expect } from 'vitest';
import {
  slackPresence,
  toSlackProfile,
  toTeamsPresence,
  toTeamsStatusMessage,
  secondsToIsoDuration,
  gchatDnd,
} from '@/lib/unified-status';

describe('slack mapping', () => {
  it('maps presence to auto/away (dnd -> away)', () => {
    expect(slackPresence('online')).toBe('auto');
    expect(slackPresence('away')).toBe('away');
    expect(slackPresence('dnd')).toBe('away');
  });

  it('builds profile with shortcode emoji and expiry', () => {
    const p = toSlackProfile({ presence: 'away', text: 'On vacation', emoji: ':palm_tree:', expiresAt: 123 });
    expect(p).toEqual({ status_text: 'On vacation', status_emoji: ':palm_tree:', status_expiration: 123 });
  });

  it('defaults empty fields when clearing', () => {
    expect(toSlackProfile({ presence: 'online' })).toEqual({ status_text: '', status_emoji: '', status_expiration: 0 });
  });
});

describe('teams mapping', () => {
  it('maps presence to availability/activity', () => {
    expect(toTeamsPresence({ presence: 'online' }, 0).availability).toBe('Available');
    expect(toTeamsPresence({ presence: 'dnd' }, 0).availability).toBe('DoNotDisturb');
    expect(toTeamsPresence({ presence: 'away' }, 0).availability).toBe('Away');
  });

  it('adds expirationDuration only when expiry is in the future', () => {
    expect(toTeamsPresence({ presence: 'away' }, 100).expirationDuration).toBeUndefined();
    expect(toTeamsPresence({ presence: 'away', expiresAt: 100 + 3600 }, 100).expirationDuration).toBe('PT1H');
  });

  it('drops emoji silently (no emoji field exists in payload)', () => {
    const msg = toTeamsStatusMessage({ presence: 'away', text: 'Out sick', emoji: ':face_with_thermometer:' });
    expect(JSON.stringify(msg)).not.toContain('face_with_thermometer');
    expect(msg.statusMessage.message.content).toBe('Out sick');
  });
});

describe('secondsToIsoDuration', () => {
  it('formats hours and minutes', () => {
    expect(secondsToIsoDuration(3600)).toBe('PT1H');
    expect(secondsToIsoDuration(5400)).toBe('PT1H30M');
    expect(secondsToIsoDuration(600)).toBe('PT10M');
  });
  it('never goes below a minute', () => {
    expect(secondsToIsoDuration(5)).toBe('PT1M');
  });
});

describe('gchat mapping', () => {
  it('treats anything but online as DND', () => {
    expect(gchatDnd('online')).toBe(false);
    expect(gchatDnd('away')).toBe(true);
    expect(gchatDnd('dnd')).toBe(true);
  });
});
