// "Add Zoom meeting" under the event form's meeting link field. Built from a
// factory so tests can hand in React and a fake api.

import { Button } from '@plugin-host/ui';

export function makeZoomButton(React, api) {
  const { createElement: h, useState } = React;

  return function ZoomAddButton() {
    const [busy, setBusy] = useState(false);

    async function handleClick() {
      if (busy) return;
      setBusy(true);
      try {
        // Phase 2 scaffold: the real flow (sidecar call) comes in phase 4.
        api.toast.success(api.i18n.t('button.dummy'));
      } finally {
        setBusy(false);
      }
    }

    return h(Button, { variant: 'secondary', size: 'sm', icon: 'video', busy, onClick: handleClick }, api.i18n.t('button.add'));
  };
}
