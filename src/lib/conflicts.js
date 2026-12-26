// Finds an event within 15 minutes of the one in the form that is also in the
// user's Personal Room. The host does not show plugins the meeting link of
// events, so "in the room" means: the button was clicked on it (booked.js).

import { isBooked } from './booked.js';

export const MARGIN_MS = 15 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Offset of `timeZone` from UTC at the instant `ms`. */
function offsetAt(ms, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(ms));
  const p = Object.fromEntries(parts.map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/** Instant of a wall-clock time ("YYYY-MM-DDTHH:mm[:ss]") in `timeZone`. */
export function wallToMs(wall, timeZone) {
  const naive = Date.parse(`${wall}Z`);
  const first = naive - offsetAt(naive, timeZone);
  return naive - offsetAt(first, timeZone);
}

function durationMs(duration) {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(duration || '');
  if (!m) return 0;
  const [w, d, h, min, s] = m.slice(1).map((v) => Number(v || 0));
  return ((((w * 7 + d) * 24 + h) * 60 + min) * 60 + s) * 1000;
}

function span(event, userZone) {
  const zone = event.timeZone || userZone;
  const start = event.utcStart ? Date.parse(event.utcStart) : wallToMs(event.start, zone);
  const end = event.utcEnd ? Date.parse(event.utcEnd) : start + durationMs(event.duration);
  return { start, end };
}

/** The first other booked event that overlaps the form's time or is within 15 minutes of it, or null. */
export async function findNearbyEvent(api, { start, end, uid }, booked) {
  const zone = api.i18n.timeZone;
  const from = wallToMs(start, zone) - MARGIN_MS;
  const to = wallToMs(end, zone) + MARGIN_MS;
  if (!booked.length || !Number.isFinite(from) || !Number.isFinite(to)) return null;

  // Query a day wider than needed: the server reads these bounds in its own zone.
  const wall = (ms) => new Date(ms).toISOString().slice(0, 19);
  const events = await api.calendar.getEvents({ from: wall(from - DAY_MS), to: wall(to + DAY_MS) });

  for (const event of events || []) {
    if (event.isAllDay || event.status === 'cancelled' || (uid && event.uid === uid)) continue;
    const other = span(event, zone);
    if (other.start <= to && other.end >= from && isBooked(booked, event, other)) return { title: event.title, start: other.start, end: other.end };
  }
  return null;
}
