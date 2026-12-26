import { describe, expect, it } from 'vitest';
import { toMeetingLink } from '../src/lib/link.js';

describe('toMeetingLink', () => {
  it.each([
    ['1234567890', 'https://zoom.us/j/1234567890'],
    ['123-456-7890', 'https://zoom.us/j/1234567890'],
    ['jane.doe', 'https://zoom.us/my/jane.doe'],
    ['https://cispa-de.zoom.us/j/1234567890?pwd=abc.1', 'https://cispa-de.zoom.us/j/1234567890?pwd=abc.1'],
    ['zoom.us/my/jane.doe', 'https://zoom.us/my/jane.doe'],
  ])('accepts %s', (input, link) => expect(toMeetingLink(input)).toBe(link));

  it.each(['', 'abc', '123', 'http://zoom.us/j/1234567890', 'https://evil.example/j/1234567890',
    'https://zoom.us.evil.example/j/1234567890', 'https://zoom.us@evil.example/j/1234567890', 'https://zoom.us/profile'])(
    'rejects "%s"', (input) => expect(toMeetingLink(input)).toBeNull());
});
