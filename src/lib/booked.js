// The events the button was clicked on. Only uid, start and end are kept, and
// past entries are dropped, to stay small. A new event has no uid yet.

export const BOOKED_KEY = 'bookedEvents';

/** Reads the list and removes what has already ended. */
export async function loadBooked(api, now = Date.now()) {
  const stored = (await api.storage.get(BOOKED_KEY)) || [];
  const current = stored.filter((entry) => entry.end > now);
  if (current.length !== stored.length) await api.storage.set(BOOKED_KEY, current, { sync: true });
  return current;
}

const same = (a, b) => (a.uid || b.uid ? a.uid === b.uid : a.start === b.start && a.end === b.end);

export async function addBooked(api, entry, now = Date.now()) {
  if (!(entry.end > now)) return;
  const others = (await loadBooked(api, now)).filter((old) => !same(old, entry));
  await api.storage.set(BOOKED_KEY, [...others, entry], { sync: true });
}

/** True if the calendar event at `start`–`end` is one of the booked ones. */
export function isBooked(booked, { uid }, { start, end }) {
  return booked.some((entry) => (entry.uid ? entry.uid === uid : entry.start === start && entry.end === end));
}
