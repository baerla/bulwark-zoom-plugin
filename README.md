# Zoom Meeting Plugin für Bulwark

Bulwark-Plugin: Button "Zoom-Meeting hinzufügen" im Formular "Termin erstellen". Ein Klick legt über einen Sidecar ein Zoom-Meeting an und trägt den Beitrittslink ins Feld "Meeting-Link" ein. Der Einladungstext wird in einem Dialog zum Kopieren angezeigt.

- Architektur und Recherche: `HANDOFF.md`
- Sidecar (Zoom-Secret und User-Tokens): `server/README.md`
- Tests: `npm test` · Build: `npm run build` · ZIP: `npm run package` (`dist/zoom-meeting.zip`)

Der vollständige Admin-Leitfaden (Zoom-App, Sidecar, Reverse Proxy, Installation) folgt in Phase 5.

## Offene Aufgaben

### Phase 3: Live-Gate (braucht den Menschen)
- [ ] Zoom "General App" (user-managed) anlegen, Scopes `meeting:write:meeting` und `meeting:read:invitation`, Redirect `https://<mail-host>/api/zoom/callback` in die Allow-List eintragen.
- [ ] OIDC-Issuer-URL klären (`OIDC_ISSUER_URL`).
- [ ] Sidecar mit allen Env-Variablen starten (nur in der Container-Umgebung, nie im Repo) und Reverse-Proxy-Eintrag für `/api/zoom/` setzen.
- [ ] Live prüfen: Test-User verbindet Zoom, `POST /api/zoom/meetings` legt ein Test-Meeting an, stiller Refresh nach Ablauf des Access-Tokens, Widerruf in Zoom führt zu `not_connected`.
- [ ] Echte Fehlerform bei ungültigem Refresh-Token in `HANDOFF.md` festhalten.
- [ ] Health-Check des laufenden Containers prüfen (`docker build` läuft, Health-Check wurde nicht ausgeführt).

### Phase 4: Kernfunktion
- [ ] `src/lib/form.js`: `eventData` auf Zoom-Request abbilden (Dauer aus start/end, `:00` an `start_time`, Zeitzone `api.user.getTimeZone()`, Ganztägig erkennen).
- [ ] `src/lib/client.js`: `api.http.post`-Wrapper und Fehlercode-zu-i18n-Zuordnung; HTTP 409 mit `not_connected` behandeln.
- [ ] Button-Ablauf in `src/ui/zoom-button.js`: Busy-Guard (Doppelklick), Ganztägig deaktivieren, Rückfrage bei vorhandenem Link, `not_connected` → `/connect` + `openExternalUrl`, Erfolg → `setVirtualLocation(joinUrl)`.
- [ ] `src/ui/invite-dialog.js`: Einladungstext mit Kopieren-Button (Clipboard-API mit Fallback).
- [ ] Unit-Tests für Mapping, Button-Ablauf und Dialog.

### Phase 5: Härtung und Paket
- [ ] Fehlerpfade, i18n (de/en), Tests vervollständigen.
- [ ] `scripts/check-upload.mjs` (verbotene Muster, Größen-/Typlimits).
- [ ] Production-Build-Test; offen aus Phase 2: englische UI, dunkles Theme.
- [ ] Vollständige Admin-README, ZIP, Upload über die Admin-Konsole ohne Warnung.
- [ ] Security-Review (Token-Handling, State/CSRF am Callback, keine Secrets in Logs).
- [ ] End-to-End mit echtem Zoom-Test-Account (abweichende Browser-Zeitzone, Link im Popover, Einladung im Versand).

### v2-Kandidaten (nicht im Scope)
- Meeting synchron halten bei Verschieben/Löschen, Beschreibung schreiben sobald der Host es erlaubt, Passwort-Login im Sidecar.
