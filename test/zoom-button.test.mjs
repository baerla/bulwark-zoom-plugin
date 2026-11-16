// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { fakeApi } from '../test-utils/fake-api.mjs';
import { makeZoomButton } from '../src/ui/zoom-button.js';

const translations = {
  en: { 'button.add': 'Add Zoom meeting', 'button.dummy': 'works' },
  de: { 'button.add': 'Zoom-Meeting hinzufügen', 'button.dummy': 'geht' },
};

afterEach(cleanup);

describe('zoom button (scaffold)', () => {
  it('shows the English label and toasts on click', async () => {
    const api = fakeApi({ locale: 'en', translations });
    const Btn = makeZoomButton(React, api);
    render(React.createElement(Btn, { eventData: { title: 'Planning' } }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Zoom meeting' }));
    await waitFor(() => expect(api.calls('toast.success')[0].args[0]).toBe('works'));
  });

  it('shows the German label', () => {
    const api = fakeApi({ locale: 'de', translations });
    const Btn = makeZoomButton(React, api);
    render(React.createElement(Btn, {}));
    expect(screen.getByRole('button', { name: 'Zoom-Meeting hinzufügen' })).toBeTruthy();
  });
});
