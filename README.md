# Zoom Meeting Plugin für Bulwark

Button "Zoom-Meeting hinzufügen" unter dem Feld "Meeting-Link" im Terminformular. Er trägt den Persönlichen Meeting-Link des Users ein. Kein Zoom-API-Zugriff, keine Zoom-App, kein Server, keine Secrets (siehe `docs/adr/0001-persoenlicher-raum-statt-zoom-api.md`).

## Bedienung

- Beim ersten Klick wird nach dem persönlichen Link, der Meeting-ID oder dem Alias gefragt. "Ändern" neben dem Button ersetzt den Wert.
- Das Plugin merkt sich (ID, Beginn, Ende) die Termine, auf denen der Button geklickt wurde; vergangene werden beim nächsten Klick entfernt. Liegt ein solcher Termin höchstens 15 Minuten entfernt oder überschneidet er sich, wird vor dem Einfügen nachgefragt.
- Empfehlung an die User: im eigenen Zoom-Raum den Warteraum einschalten, weil alle Termine denselben Raum nutzen.

## Einschränkungen

- Die Warnung kennt nur Termine, auf denen der Button geklickt wurde (Bulwark zeigt Plugins den Meeting-Link anderer Termine nicht). Sie müssen auch im Kalender stehen.
- Ein neuer Termin hat beim Klick noch keine ID. Ändert man danach vor dem Speichern die Zeit, wird er nicht erkannt.
- Bei Serien und nachträglich verschobenen Terminen zählt für das Aufräumen die Zeit beim Klick; danach wird nicht mehr gewarnt.
- Geprüft wird nur beim Klick und bei Serien nur der erste Termin; ganztägige Termine nicht.
- Die Formularzeit wird in der Zeitzone des Users gelesen. Wählt man im Formular eine andere Zone, prüft die Warnung den falschen Zeitraum.
- Bei bloßer ID oder Alias entsteht ein `zoom.us`-Link ohne Passcode. Mit dem vollständigen Link aus dem Zoom-Profil bleibt der Passcode erhalten.

## Installation

Bulwark ab 1.22. `npm install && npm run build && npm run package`, dann `dist/zoom-meeting.zip` in der Admin-Konsole hochladen und aktivieren.

Damit der gespeicherte Link in allen Browsern eines Accounts verfügbar ist, muss die Einstellungs-Synchronisation laufen (`SETTINGS_SYNC_ENABLED=true`, setzt `SESSION_SECRET` voraus). Ohne sie gilt er pro Browser.

## Offene Aufgaben

- [ ] Im echten Webmail (1.23) testen: Dialoge, Einfügen, Warnung, Synchronisation, englische UI, dunkles Theme.
