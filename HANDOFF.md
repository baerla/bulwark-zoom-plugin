> **Überholt (26. Dez. 2026):** Der Ansatz mit Zoom-API und Sidecar wurde verworfen, siehe `docs/adr/0001-persoenlicher-raum-statt-zoom-api.md`. Aktueller Stand: `README.md`.

Handoff: Zoom-Meeting-Plugin für Bulwark
16. Nov. 2026 · @Patrick Bär
Ziel und Scope
Gebaut wird ein Bulwark-Plugin, das im Formular "Neuer Kalendereintrag" einen Button "Zoom-Meeting hinzufügen" zeigt. Ein Klick legt über die Zoom-API ein Meeting an, schreibt den Beitrittslink ins Feld "Meeting-Link" und hängt den Zoom-Einladungstext an die Beschreibung an.
Anforderungen:
1.  Jeder User verbindet seinen Zoom-Account genau einmal per OAuth; danach läuft alles ohne erneute Anmeldung (Token-Refresh im Hintergrund).
2.  Das Meeting übernimmt Titel, Startzeit, Dauer und Zeitzone aus dem Formular.
3.  Das Plugin läuft in unserer eigenen Bulwark-Instanz, installiert vom Admin als ZIP (kein Marketplace-Release nötig).
4.  Zoom-Client-Secret und User-Tokens verlassen nie den Bulwark-Server; die Plugin-Sandbox sieht sie nicht.
5.  Fehler (Zoom nicht verbunden, Token abgelaufen, API-Fehler) erscheinen als verständlicher Toast, das Formular bleibt unverändert.
Nicht im Scope für v1:
• Zoom-Meeting synchron halten, wenn das Event später verschoben oder gelöscht wird (als v2-Kandidat notieren)
• Zoom-Webinare, wiederkehrende Meetings, Breakout-Rooms
• Erweiterte Meeting-Optionen (Warteraum, Passcode-Policy) über die Zoom-Defaults des Users hinaus
• Andere Anbieter (Teams, Meet)
Kontext: Bulwark-Plugin-System
Bulwark (JMAP-Webmail für Stalwart) hat ein offizielles Plugin-System; alles Folgende stammt aus der Plugin-Doku, Stand 13.11.2026. Die verbindliche API-Referenz ist WRITING_PLUGINS.md im Plugins-Repo, deren Tabellen aus dem Webmail-Quellcode generiert werden.
Thema
Was gilt
Konsequenz für uns
Paket
ZIP mit manifest.json, optionalen Settings-/Config-Schemas, i18n und Frontend-Code; Einstieg ist activate(api)
Build-Skript muss ein ZIP mit Manifest im Root erzeugen
Sandbox
Iframe mit sandbox="allow-scripts", opake Origin, kein Cookie, kein localStorage, kein direkter Netzwerkzugriff
Alle Requests über die Host-API; nichts Geheimes in api.storage oder User-Settings
UI-Surfaces Kalender
calendar-event-actions, calendar-event-detail, calendar-event-form, calendar-day-header, mini-calendar-marks, alle mit ui:calendar-action
Button gehört in calendar-event-form
UI-Komponenten
@plugin-host/ui (Buttons, Felder, Dialoge) im Theme des Hosts
Keine eigene UI-Bibliothek bündeln
Netzwerk
api.proxy.fetch (http:proxy) über den Bulwark-Server mit deklarierten credentials; Secret bleibt serverseitig
Zoom-API ausschließlich über den Proxy aufrufen
OAuth
User-Scope-Credential = jeder User verbindet seinen Account in einem Host-Dialog; Admin-Scope-Credential = secret-Feld in der Admin-Config; Hook onOAuthCallback für eigene Flows
Zoom-Client-ID/Secret als Admin-Config, User-Token als User-Credential
Kalender-API
api.calendar (calendar:read/calendar:write), Hooks wie onBeforeEventCreate
Nur für Plan B nötig
Toasts
api.toast.success / api.toast.error
Fehlermeldungen
Lebenszyklus
Plugins sind aus, bis ein Admin sie aktiviert; Admin-Uploads mit eval(, new Function(, innerHTML-Zuweisung o. ä. werden abgelehnt
Diese Muster im Code und in Abhängigkeiten vermeiden
Entwicklung
PLUGIN_DEV_DIR lädt Unterordner als Plugins, esbuild bündelt src/ bei jedem Request
Hot-Reload ohne ZIP; Abnahme aber im Production-Build, weil next dev den Frames allow-same-origin gibt
Die wichtigste Vorlage ist das offizielle Plugin Jitsi Meet im Plugins-Repo, das Kalender-Events einen Meeting-Link hinzufügt. Der Agent soll es als Erstes lesen und die Integrationspunkte von dort übernehmen. Außerdem erkennt Bulwark seit 1.12 Zoom-Beitrittslinks in Ort oder Beschreibung und zeigt sie im Event-Popover an.
Architektur und Ablauf
Ein Klick löst zwei Zoom-Aufrufe aus, beide über den Bulwark-Proxy; das Plugin selbst sieht weder Client-Secret noch Token.
Einmalig vorher verbindet der User Zoom über den Host-Dialog des Credential-Mechanismus; Bulwark speichert die Tokens serverseitig. Das Plugin schreibt erst ins Formular, wenn Schritt 5 erfolgreich war. Scheitert Schritt 6 bis 9, nutzt es die Fallback-Einladung (siehe Zoom-Seite).
Zoom-Seite
Das Plugin braucht eine user-managed OAuth-App im Zoom App Marketplace und zwei API-Endpunkte. Die Details unten sind aus dem Gedächtnis, nicht frisch nachgeschlagen: der Agent prüft Scope-Namen und Endpunkte gegen die aktuelle Zoom-Developer-Doku, bevor er Code schreibt.
OAuth-App einrichten (macht der Mensch, nicht der Agent):
1.  Auf marketplace.zoom.us eine "General App" anlegen, Typ user-managed (jeder User autorisiert für sich selbst).
2.  Redirect-URL und Allow-List auf die OAuth-Callback-URL von Bulwark setzen. Welche URL das ist, ergibt sich aus dem Credential-Mechanismus des Plugin-Systems (siehe Offene Fragen).
3.  Scopes: Meeting anlegen und Einladungstext lesen (granulare Scopes, sinngemäß meeting:write:meeting und meeting:read:invitation). Nicht mehr anfordern.
4.  Client-ID und Client-Secret in der Admin-Konfiguration des Plugins in Bulwark hinterlegen, nie im Repo.
OAuth-Endpunkte: Autorisierung https://zoom.us/oauth/authorize, Token und Refresh https://zoom.us/oauth/token (Client-Credentials per HTTP Basic Auth). Zoom-Access-Tokens laufen nach etwa einer Stunde ab; der Refresh muss serverseitig über den Bulwark-Proxy laufen.
API-Aufrufe pro Klick:
Schritt
Request
Wichtige Felder
Meeting anlegen
POST https://api.zoom.us/v2/users/me/meetings
Body: topic, type: 2 (geplant), start_time (lokale Zeit ohne Offset), timezone (IANA), duration (Minuten). Antwort: id, join_url
Einladungstext
GET https://api.zoom.us/v2/meetings/{id}/invitation
Antwort: invitation (fertiger Text in der Sprache des Zoom-Accounts)
Fällt der zweite Aufruf aus, hängt das Plugin eine eigene, kurze Einladung aus join_url, Meeting-ID und ggf. Passcode an, statt abzubrechen.
Manifest-Entwurf und Repo-Struktur
Der Entwurf ist ein Startpunkt: Feldnamen für credentials und Config-Schema übernimmt der Agent aus dem Jitsi-Plugin und WRITING_PLUGINS.md, nicht aus diesem Dokument.
{
  "id": "zoom-meeting",
  "name": "Zoom Meeting",
  "version": "0.1.0",
  "author": "<Team>",
  "description": "Legt aus dem Event-Formular ein Zoom-Meeting an und trägt Link und Einladung ein.",
  "type": "ui-extension",
  "entrypoint": "index.js",
  "minAppVersion": "<aktuelle Version unserer Instanz>",
  "permissions": ["ui:calendar-action", "http:proxy"],
  "optionalPermissions": ["calendar:write"],
  "credentials": "<Zoom-OAuth-Credential im User-Scope, Client-ID/Secret aus Admin-Config; Origin https://api.zoom.us>"
}
Berechtigungen bewusst knapp halten: kein email:read, kein http:fetch. calendar:write nur, falls Plan B nötig wird.
Vorgeschlagene Struktur des neuen Repos:
zoom-meeting-plugin/
├── manifest.json
├── src/
│   ├── index.js          # activate(api): Surface registrieren, Klick-Handler
│   ├── zoom.js           # createMeeting(), getInvitation() über api.proxy.fetch
│   ├── form.js           # Formularwerte lesen, Link/Beschreibung schreiben
│   └── i18n/{de,en}.json
├── test/                 # Unit-Tests mit dem Fake-api aus dem Plugins-Repo
├── scripts/build-zip.*   # ZIP mit manifest.json im Root
├── HANDOFF.md            # dieses Dokument
└── README.md             # Setup für Admins (Zoom-App, Config, Installation)
Offene Fragen: zuerst verifizieren
Vor der ersten Zeile Produktivcode beantwortet der Agent diese Fragen aus WRITING_PLUGINS.md, dem Jitsi-Plugin und notfalls dem Webmail-Quellcode (components/plugins/). Die Antworten kommen als Notiz in dieses Dokument.
[ ] Kann calendar-event-form Formularfelder schreiben? Welche Props und Callbacks bekommt die Surface, und gibt es eine Methode, Meeting-Link und Beschreibung des noch ungespeicherten Events zu setzen? Das ist die entscheidende Frage für den Ansatz.
[ ] Wie heißt das Feld "Meeting-Link" im Datenmodell? Vermutlich eine JSCalendar-virtualLocation; klären, wie Jitsi es befüllt.
[ ] Wie wird ein User-OAuth-Credential deklariert? Felder für Authorize-/Token-URL, Scopes, Client-ID/Secret aus der Admin-Config, Callback-URL für die Zoom-App, und ob der Proxy Refresh-Tokens selbst erneuert.
[ ] Ist der Button eine Action oder ein Frame? Laut Doku zeichnet der Host Actions selbst; prüfen, ob calendar-event-form Actions oder nur Frames unterstützt.
[ ] Welche Bulwark-Version läuft bei uns? Daraus minAppVersion und welche APIs verfügbar sind.
Plan B, falls das Formular nicht beschreibbar ist: Button in calendar-event-actions auf dem gespeicherten Event; nach dem Zoom-Aufruf das Event per api.calendar aktualisieren. Risiko: Sind schon Teilnehmer eingetragen, verschickt das Update eventuell eine zweite Einladung. Das muss im Test geprüft und in der README dokumentiert werden. Vor einem Wechsel auf Plan B fragt der Agent nach.
Implementierungsplan
Fünf Phasen, jede endet mit einem Gate. Der Agent stoppt an jedem Gate und meldet das Ergebnis, bevor er weitermacht.
1.  Recherche. Plugins-Repo klonen, WRITING_PLUGINS.md und das Jitsi-Plugin lesen, die offenen Fragen beantworten.
    ◦ Gate: Antworten im Dokument, Entscheidung Formular-Ansatz oder Plan B.
2.  Gerüst. Repo anlegen, Manifest, activate(api), Build-Skript für das ZIP, Dev-Setup mit PLUGIN_DEV_DIR gegen eine lokale Bulwark-Instanz (Docker) mit dem Mock-JMAP-Server.
    ◦ Gate: Ein Dummy-Button erscheint im Event-Formular und zeigt beim Klick einen Toast.
3.  OAuth. Credential deklarieren, Admin-Config für Client-ID/Secret, Verbinden-Dialog, Erkennung "nicht verbunden" mit Hinweis im Toast.
    ◦ Gate: Ein Test-User verbindet Zoom; ein Test-Meeting wird über den Proxy angelegt (kein Extra-Scope nur für einen Probe-Request).
4.  Kernfunktion. Formularwerte lesen, Meeting anlegen, Einladung holen, Link und Beschreibung setzen. Bestehende Beschreibung bleibt erhalten, die Einladung wird mit Leerzeile angehängt. Doppelklick verhindern (Button während des Requests deaktivieren); ist schon ein Zoom-Link gesetzt, vor einem zweiten Meeting nachfragen.
    ◦ Gate: Akzeptanzkriterien 1 bis 5 (unten) erfüllt.
5.  Härtung und Paket. Fehlerpfade, i18n (de, en), Unit-Tests, Production-Build-Test, README für Admins, ZIP.
    ◦ Gate: Alle Akzeptanzkriterien erfüllt, Upload über Admin-Konsole ohne Warnung.
Akzeptanzkriterien und Tests
Das Plugin ist fertig, wenn alle Kriterien im Production-Build unserer Bulwark-Version erfüllt sind.
[ ] 1. Im Formular "Neuer Kalendereintrag" erscheint der Button "Zoom-Meeting hinzufügen", im hellen und dunklen Theme, auf Deutsch und Englisch.
[ ] 2. Ein Klick legt in Zoom ein Meeting mit Titel, Startzeit, Dauer und Zeitzone des Formulars an (Stichprobe in Zoom: Zeit stimmt auch bei abweichender Browser-Zeitzone).
[ ] 3. Danach steht join_url im Feld "Meeting-Link", der Einladungstext ist an die Beschreibung angehängt, vorhandener Text bleibt erhalten.
[ ] 4. Nach dem Speichern zeigt das Event-Popover den Zoom-Beitrittslink an, und versendete Einladungen enthalten Link und Text.
[ ] 5. Nicht verbundener User: Klick öffnet den Verbinden-Dialog oder zeigt einen Toast mit Hinweis; das Formular bleibt unverändert.
[ ] 6. Abgelaufener Access-Token wird ohne Zutun des Users erneuert; widerrufene Autorisierung führt zu Kriterium 5.
[ ] 7. Zoom-API-Fehler (4xx/5xx, Timeout) zeigen einen Fehler-Toast; es entsteht kein halb befülltes Formular.
[ ] 8. Doppelklick erzeugt nur ein Meeting.
[ ] 9. Kein Secret und kein Token in Plugin-Code, api.storage, User-Settings, Logs oder Repo.
[ ] 10. Upload als ZIP über die Admin-Konsole gelingt ohne Validierungswarnung.
Tests: Unit-Tests für Formular-Mapping (Zeitzonen, ganztägige Events, Dauer), Einladungs-Anhängen und Fehlerpfade mit dem Fake-api aus dem Plugins-Repo, Zoom-Antworten gemockt. End-to-End mit den Playwright-Helfern aus dem Plugins-Repo gegen einen Zoom-Test-Account. Ganztägige Events: Button deaktivieren oder mit Hinweis ablehnen.
Referenzen
• Bulwark-Plugin-Doku: Surfaces, Hooks, APIs, Netzwerk, Berechtigungen (gelesen am 16.11.2026)
• WRITING_PLUGINS.md: vollständige API-Referenz (von hier aus nicht geöffnet, vom Agenten zu lesen)
• bulwarkmail/plugins: offizielle Plugins inkl. Jitsi Meet, Fake-api, Build-Skript, Playwright-Helfer
• manifest.json-Referenz: Pflichtfelder, type, tier, minAppVersion
• Bulwark-Kalender-Doku: Event-Erstellung, Plugin-Action-Slots
• Bulwark-Architektur: Aufbau des Webmail-Quellcodes
• bulwarkmail/webmail: Quellcode und Release-Notes
• Zoom Developer Docs (developers.zoom.us): OAuth für user-managed Apps, Meetings-API, Meeting-Invitation-Endpunkt

Recherche-Ergebnisse (Phase 1, 16. Nov. 2026)
Quellen: WRITING_PLUGINS.md und Plugins-Repo (HEAD 7430ea7), Webmail-Quellcode bulwarkmail/webmail v1.21.2 (lib/plugin-hooks.ts, lib/plugin-oauth.ts, lib/plugin-secrets/proxy.ts, lib/plugin-sandbox/host-api.ts, components/calendar/event-modal.tsx), Zoom-Doku developers.zoom.us (abgerufen 16.11.2026).

Korrekturen am Handoff
• Es gibt keinen nativen OAuth-Credential-Typ. credentials kennt nur label, scope (user|admin), inject (bearer|basic|header|none), origin/originKey, secretKey, usernameKey. Kein Authorize-/Token-URL, kein Refresh. capture ist für Admin-Credentials gesperrt (bad_capture), Client-Secret und User-Token lassen sich im Proxy also nicht kombinieren. api.oauth liefert den Code nur an das Plugin (onOAuthCallback, http:fetch).
• Entscheidung: Sidecar nach Vorbild jitsi-meet (api.http.post auf /api/zoom/, apiPostPaths). Der Webmail-Host hängt Authorization und X-JMAP-Username an; die Sidecar-Verifikation läuft per OIDC-Userinfo (Instanz nutzt SSO).
• calendar-event-form ist nur ein Frame mit schreibgeschütztem event. Schreibzugriff gibt es nur in calendar-event-actions über setVirtualLocation(url) (nimmt nur http(s)-Links bis 2000 Zeichen, antwortet true/false). onCalendarEventFormSave kann nur virtualLocation setzen. Die Beschreibung ist nicht beschreibbar. Entscheidung: Einladungstext im Dialog zum Kopieren.
• Der Button ist ein Frame (inline), keine Action. busy/disabled zeichnet das Plugin selbst (Button aus @plugin-host/ui).
• Datenmodell: Meeting-Link = JSCalendar virtualLocations (ein Eintrag, uri); das Formularfeld heißt virtualLocation (String).
• minAppVersion: 1.20.0 (Instanz 1.21.x). calendar:write wird nicht gebraucht.

Daten, die der Button bekommt (eventData): title, description, start (Form-Wandzeit "YYYY-MM-DDTHH:mm", ohne Sekunden, ohne Zone), end (gleiches Format), isAllDay, location, virtualLocation, calendarId, uid, attendees. Keine timeZone. Nur der Frame calendar-event-form bekommt event.timeZone (mit 500 ms Verzögerung); api.user.getTimeZone() liefert die Zone des Users.

Zeitzone (offen, in Phase 2 testen): Standard ist die Zone des Users; weicht der Nutzer im Formular davon ab, stimmt sie nicht. Verbesserung: ein calendar-event-form-Frame schreibt event.timeZone per api.storage (nicht geheim), der Button liest sie. Ob Frames api.storage teilen, ist nicht geprüft. Sekunden ":00" an start_time anhängen.

Zoom (verifiziert)
• Authorize: https://zoom.us/oauth/authorize?response_type=code&client_id=…&redirect_uri=…&state=… (kein scope-Parameter; Scopes kommen aus der App-Konfiguration).
• Token: POST https://zoom.us/oauth/token, Basic Auth (clientId:secret), grant_type=authorization_code mit code und redirect_uri; Refresh mit grant_type=refresh_token. Antwort: access_token, refresh_token, expires_in 3600.
• Access-Token 1 Stunde, Refresh-Token 90 Tage, bei jedem Refresh kommt ein neuer Refresh-Token ("always use the latest"). Neuen Token atomar speichern, Refresh pro User serialisieren. Autorisierungscode läuft nach 5 Minuten ab.
• Widerruf: POST https://zoom.us/oauth/revoke?token=<access_token> mit Basic Auth.
• Meeting: POST /v2/users/me/meetings, Scope meeting:write:meeting. Felder topic, type 2, start_time (lokal ohne Offset + timezone), duration (1 bis 1440 Minuten), Antwort 201 mit id (int64), join_url, password. Limit: 100 Create-/Update-Requests pro User und Tag (UTC), danach 429.
• Einladung: GET /v2/meetings/{id}/invitation, Scope meeting:read:invitation, Antwort invitation (Zeilenumbrüche \r\n). Setzt mindestens eine Basic-Lizenz des Hosts voraus (sonst Fallback-Text).
• Redirect-URL muss https sein und in der Allow-List der App stehen; beim Token-Tausch identisch. Strict Mode ist optional.
• Nicht belegt: Fehlercode/HTTP-Status bei ungültigem Refresh-Token (Doku nennt nur Zoom-Code 4711/4741; invalid_grant steht nirgends), ob der alte Refresh-Token sofort ungültig wird, 401/124 auf den beiden Endpunkten, PKCE zusätzlich zum Client-Secret. Konsequenz: jeden Nicht-2xx-Refresh außer 429/5xx als "neu verbinden" behandeln; bei 401 auf API-Aufrufen einmal refreshen und wiederholen.

Offene Fragen aus dem Handoff
[x] Formularfelder schreibbar: nur Meeting-Link (setVirtualLocation), nicht die Beschreibung.
[x] Feldname: virtualLocation (UI) bzw. virtualLocations (JSCalendar).
[x] OAuth-Credential: nicht vorhanden, Sidecar.
[x] Action oder Frame: Frame (calendar-event-actions).
[x] Bulwark-Version: 1.21.x laut Auskunft.
Plan B (Update nach dem Speichern) wird nicht verwendet.
