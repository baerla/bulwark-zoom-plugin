> **Überholt (26. Dez. 2026):** Der Ansatz mit Zoom-API und Sidecar wurde verworfen, siehe `docs/adr/0001-persoenlicher-raum-statt-zoom-api.md`. Aktueller Stand: `README.md`.

# Handoff: Zoom-Meeting-Plugin für Bulwark, weiter nach Phase 3 (offline)

Stand: 16. Nov. 2026. Repo: `/Users/patrick/gitRepos/bulwark-zoom-plugin`, Branch `main`, erster Commit `17627ec`. Weder gepusht noch weiter committen, außer der User bittet darum.

## Wo wir stehen
- Phase 1 (Recherche), 2 (Gerüst) und der Offline-Teil von Phase 3 (Sidecar) sind fertig und committet. `npm test` ist grün (35 Tests).
- Offen ist das Live-Gate von Phase 3. Es braucht den User (Zoom-App, OIDC-Issuer-URL, Sidecar mit Env und Reverse Proxy). Danach folgen Phase 4 und 5.
- Die vollständige Aufgabenliste steht am Ende von `README.md` ("Offene Aufgaben"). Nicht hier duplizieren, dort abhaken.

## Verbindliche Dokumente (lesen, nicht neu herleiten)
- Gesamtplan: `/Users/patrick/.claude/plans/quirky-hatching-tide.md` (Architektur, Routen, Phasen, Verifikation).
- Phase-3-Plan: `/Users/patrick/.claude/plans/adaptive-prancing-shannon.md`.
- `HANDOFF.md` im Repo: ursprünglicher Auftrag und "Recherche-Ergebnisse (Phase 1)" mit allen verifizierten Fakten zu Bulwark und Zoom.
- `server/README.md`: Env-Variablen, Docker, nginx-Snippet, Routen und Fehlercodes.
- Älteres Handoff (Gerüst-Phase, lokale Testumgebung, Playwright-Stolpersteine): `/tmp/handoff-zoom-meeting-plugin.md`, falls noch vorhanden. Die Hinweise zum lokalen Webmail-Setup (Plugin-System im Admin einschalten und speichern, `PLUGIN_DEV_DIR`, Frames per Ref ansprechen) gelten weiter.

## Entscheidungen in Phase 3, die nicht im Plan stehen
- **`not_connected` kommt als HTTP 409** (JSON `{ "error": "not_connected" }`). Das Plugin muss in Phase 4 darauf reagieren: `/api/zoom/connect` aufrufen und `authorizeUrl` per `api.ui.openExternalUrl` öffnen. Offen ist, wie `api.http.post` Nicht-2xx-Antworten an das Plugin gibt; das in Phase 4 früh mit dem Fake-api und im echten Webmail prüfen.
- Übergroße Request-Bodies (über 16 KB) werden gelesen und mit 400 beantwortet; ein Abbruch der Verbindung hat die Antwort verhindert.
- Nutzerschlüssel im Sidecar ist `claims.sub` aus dem OIDC-Userinfo-Endpoint.
- Nach einem Retry-401 auf API-Aufrufen werden die Tokens gelöscht (`not_connected`). Jeder Refresh-Fehler außer 429/5xx gilt als "neu verbinden", weil die echte Fehlerform bei ungültigem Refresh-Token nicht dokumentiert ist. Beim Live-Test die reale Antwort in `HANDOFF.md` festhalten.
- Sidecar nutzt nur Node-Built-ins; Tests laufen gegen einen echten `http`-Server auf Port 0 mit gemocktem `fetch` (`server/test/helpers.mjs`).

## Noch nicht geprüft
- Docker-Container im Betrieb (nur `docker build` wurde ausgeführt, nicht der Health-Check).
- Production-Build im Webmail, englische UI, dunkles Theme (aus Phase 2).
- Zeitzone: Standard ist `api.user.getTimeZone()`. Weicht der User im Formular davon ab, stimmt die Zeitzone nicht; das ist bewusst akzeptiert und in der README zu dokumentieren.

## Arbeitsweise des Users
- An jedem Gate stoppen und berichten. Antworten und Dokumente auf Deutsch.
- Secrets (Zoom-Client-ID/Secret, Schlüssel) nie ins Repo, nur in die Umgebung des Sidecars.
- Commit-Nachrichten enden mit der Co-Authored-By-Zeile aus der Session-Vorgabe.

## Empfohlene Skills für die nächste Session
- `tdd` für Phase 4 (`src/lib/form.js`, `client.js`, Button-Ablauf, Dialog mit dem Fake-api aus `test-utils/`).
- `playwright-cli` zum Testen im lokalen Webmail (Hinweise im älteren Handoff, Browser mit `--browser=chromium`).
- `wizard`, wenn der User beim Live-Gate geführt werden soll (Zoom-App, Env, Reverse Proxy).
- `security-review` oder `engineering:code-review` vor dem Abschluss von Phase 5 (Token-Handling, State/CSRF am Callback, keine Secrets in Logs).
