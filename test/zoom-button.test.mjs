// @vitest-environment jsdom
import React from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BOOKED_KEY } from '../src/lib/booked.js';
import { fakeApi } from '../test-utils/fake-api.mjs';
import { makeZoomButton, STORAGE_KEY } from '../src/ui/zoom-button.js';

const load = (l) => JSON.parse(readFileSync(`locales/${l}.json`, 'utf8'));
const translations = { en: load('en'), de: load('de') };
const LINK = 'https://zoom.us/j/1234567890';
const EVENT = { start: '2026-03-10T13:00', end: '2026-03-10T14:00', isAllDay: false, virtualLocation: '' };

afterEach(cleanup);

// The button was clicked on `nearby` before.
const BOOKED = [{ uid: 'other', start: Date.parse('2099-01-01T00:00Z'), end: Date.parse('2099-01-01T01:00Z') }];

async function setup({ saved, booked = BOOKED, eventData = EVENT, handlers = {} } = {}) {
  const api = fakeApi({ translations, timeZone: 'Europe/Berlin', handlers: { 'calendar.getEvents': () => [], ...handlers } });
  if (saved) await api.storage.set(STORAGE_KEY, saved);
  await api.storage.set(BOOKED_KEY, booked);
  const set = vi.fn(async () => true);
  render(React.createElement(makeZoomButton(React, api), { eventData, setVirtualLocation: set }));
  return { api, set, click: (name = 'Add Zoom meeting') => fireEvent.click(screen.getByRole('button', { name })) };
}

const nearby = { uid: 'other', title: 'Standup', start: '2026-03-10T14:10:00', duration: 'PT30M', timeZone: 'Europe/Berlin', isAllDay: false };

describe('zoom button', () => {
  it('asks on first click, repeats on invalid input, saves and inserts', async () => {
    const answers = [{ link: 'x' }, { link: '123 456 7890' }];
    const { api, set, click } = await setup({ handlers: { 'ui.prompt': () => answers.shift() } });
    click();
    await waitFor(() => expect(set).toHaveBeenCalledWith(LINK));
    expect(api.calls('ui.prompt')).toHaveLength(2);
    expect(await api.storage.get(STORAGE_KEY)).toBe(LINK);
  });

  it('does nothing when the prompt is cancelled', async () => {
    const { api, set, click } = await setup({ handlers: { 'ui.prompt': () => null } });
    click();
    await waitFor(() => expect(api.calls('ui.prompt')).toHaveLength(1));
    expect(set).not.toHaveBeenCalled();
  });

  it('warns about an event 10 minutes later and respects a refusal', async () => {
    const { api, set, click } = await setup({ saved: LINK, handlers: { 'calendar.getEvents': () => [nearby], 'ui.confirm': () => false } });
    click();
    await waitFor(() => expect(api.calls('ui.confirm')[0].args[0].message).toContain('Standup'));
    expect(set).not.toHaveBeenCalled();
  });

  it('ignores the edited event, all-day events and events further away', async () => {
    const events = [{ ...nearby, uid: 'me' }, { ...nearby, isAllDay: true }, { ...nearby, start: '2026-03-10T14:16:00' }];
    const { api, set, click } = await setup({ saved: LINK, eventData: { ...EVENT, uid: 'me' }, handlers: { 'calendar.getEvents': () => events } });
    click();
    await waitFor(() => expect(set).toHaveBeenCalledWith(LINK));
    expect(api.calls('ui.confirm')).toHaveLength(0);
  });

  it('does not warn about events the button was never clicked on', async () => {
    const { api, set, click } = await setup({ saved: LINK, booked: [], handlers: { 'calendar.getEvents': () => [nearby] } });
    click();
    await waitFor(() => expect(set).toHaveBeenCalledWith(LINK));
    expect(api.calls('ui.confirm')).toHaveLength(0);
  });

  it('stores the clicked event and removes past ones', async () => {
    const past = { uid: 'old', start: 0, end: 1 };
    const eventData = { ...EVENT, start: '2099-03-10T13:00', end: '2099-03-10T14:00' };
    const { api, click } = await setup({ saved: LINK, booked: [past], eventData });
    click();
    await waitFor(async () => expect(await api.storage.get(BOOKED_KEY)).toEqual([
      { start: Date.parse('2099-03-10T12:00Z'), end: Date.parse('2099-03-10T13:00Z') },
    ]));
  });

  it('asks before replacing another link', async () => {
    const { api, set, click } = await setup({ saved: LINK, eventData: { ...EVENT, virtualLocation: 'https://meet.example.org/a' }, handlers: { 'ui.confirm': () => false } });
    click();
    await waitFor(() => expect(api.calls('ui.confirm')).toHaveLength(1));
    expect(set).not.toHaveBeenCalled();
  });

  it('changes the saved link and updates a field holding the old one', async () => {
    const { set, click } = await setup({ saved: LINK, eventData: { ...EVENT, virtualLocation: LINK }, handlers: { 'ui.prompt': () => ({ link: 'jane.doe' }) } });
    await screen.findByRole('button', { name: 'Change' });
    click('Change');
    await waitFor(() => expect(set).toHaveBeenCalledWith('https://zoom.us/my/jane.doe'));
  });
});
