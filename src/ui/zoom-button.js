// "Add Zoom meeting" under the event form's meeting link field: puts the user's
// Personal Meeting Link there. Built from a factory so tests can hand in React
// and a fake api.

import { Button, LinkButton } from '@plugin-host/ui';
import { addBooked, loadBooked } from '../lib/booked.js';
import { findNearbyEvent, wallToMs } from '../lib/conflicts.js';
import { toMeetingLink } from '../lib/link.js';

export const STORAGE_KEY = 'personalMeetingLink';

export function makeZoomButton(React, api) {
  const { createElement: h, useState, useRef, useEffect } = React;
  const t = (key, vars) => api.i18n.t(key, vars);

  /** Asks until the input is valid or the user cancels; saves and returns the link. */
  async function askForLink(current) {
    let message = current ? t('prompt.current', { link: current }) : t('prompt.message');
    for (;;) {
      const answer = await api.ui.prompt({
        title: t('prompt.title'),
        message,
        confirmLabel: t('prompt.save'),
        fields: [{ name: 'link', label: t('prompt.label'), required: true }],
      });
      if (!answer) return null;
      const link = toMeetingLink(answer.link);
      if (link) {
        await api.storage.set(STORAGE_KEY, link, { sync: true });
        return link;
      }
      message = t('prompt.invalid');
    }
  }

  /** Remembers the event for later warnings; all-day events are never checked. */
  async function remember({ start, end, uid, isAllDay }) {
    if (isAllDay) return;
    const zone = api.i18n.timeZone;
    const times = { start: wallToMs(start, zone), end: wallToMs(end, zone) };
    if (!Number.isFinite(times.start) || !Number.isFinite(times.end)) return;
    await addBooked(api, uid ? { uid, ...times } : times);
  }

  async function confirmNoConflict(eventData) {
    let other;
    try {
      const booked = await loadBooked(api); // also drops past events
      if (eventData.isAllDay) return true;
      other = await findNearbyEvent(api, eventData, booked);
    } catch {
      api.toast.warning(t('conflict.unchecked'));
      return true;
    }
    if (!other) return true;
    const time = (ms) => api.i18n.formatTime(new Date(ms));
    return api.ui.confirm({
      title: t('conflict.title'),
      message: t('conflict.message', { title: other.title || t('conflict.untitled'), start: time(other.start), end: time(other.end) }),
      confirmLabel: t('conflict.insert'),
    });
  }

  return function ZoomAddButton({ eventData, setVirtualLocation }) {
    const [busy, setBusy] = useState(false);
    const [saved, setSaved] = useState(null);
    const running = useRef(false);

    useEffect(() => {
      let live = true;
      Promise.resolve(api.storage.get(STORAGE_KEY)).then((link) => { if (live && link) setSaved(link); });
      return () => { live = false; };
    }, []);

    /** Runs one action at a time and reports failures. */
    async function run(action) {
      if (running.current) return;
      running.current = true;
      setBusy(true);
      try {
        await action();
      } catch {
        api.toast.error(t('error.generic'));
      } finally {
        running.current = false;
        setBusy(false);
      }
    }

    async function insert() {
      let link = await api.storage.get(STORAGE_KEY);
      if (!link) {
        link = await askForLink();
        if (!link) return;
        setSaved(link);
      }
      const present = eventData?.virtualLocation?.trim();
      if (present === link) return remember(eventData);
      if (present && !(await api.ui.confirm({
        title: t('replace.title'),
        message: t('replace.message', { link: present }),
        confirmLabel: t('replace.confirm'),
      }))) return;
      if (!(await confirmNoConflict(eventData || {}))) return;
      if ((await setVirtualLocation(link)) === false) {
        api.toast.error(t('error.generic'));
        return;
      }
      try {
        await remember(eventData || {});
      } catch {
        api.toast.warning(t('conflict.unsaved'));
      }
    }

    async function change() {
      const previous = await api.storage.get(STORAGE_KEY);
      const link = await askForLink(previous);
      if (!link) return;
      setSaved(link);
      // Only update the field if it still holds the old link.
      if (previous && eventData?.virtualLocation === previous) await setVirtualLocation(link);
    }

    return h('div', { style: { display: 'flex', alignItems: 'center', gap: '0.5rem' } },
      h(Button, { variant: 'secondary', size: 'sm', icon: 'video', busy, onClick: () => run(insert) }, t('button.add')),
      saved ? h(LinkButton, { onClick: () => run(change) }, t('button.change')) : null);
  };
}
