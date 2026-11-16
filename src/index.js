/**
 * Zoom Meeting plugin: adds "Add Zoom meeting" to the calendar event form.
 * The calendar-event-actions slot is the only one that can write into the
 * unsaved form (setVirtualLocation); the button lives in src/ui/zoom-button.js.
 */

const React = require('react');
const slotApi = require('@plugin-host');

import { makeZoomButton } from './ui/zoom-button.js';

export const slots = {
  'calendar-event-actions': {
    component: makeZoomButton(React, slotApi),
    order: 10,
  },
};

export async function activate(api) {
  api.log.info('Zoom Meeting plugin activated');
}
