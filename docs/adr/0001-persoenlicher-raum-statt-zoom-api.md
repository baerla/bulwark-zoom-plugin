# Persönlicher Raum statt Zoom-API

Status: beschlossen (26. Dez. 2026)

Das Plugin legt keine Meetings über die Zoom-API an, sondern trägt den Persönlichen Meeting-Link ein, den der User einmal selbst eingibt. Damit entfallen Zoom-App, OAuth, Sidecar und alle Secrets.

Verworfen wurden eine user-managed OAuth-App mit Sidecar (in Commit `17627ec` gebaut) und eine Server-to-Server-App.

Folgen: Alle Termine eines Users nutzen denselben Raum, es gibt keinen Einladungstext von Zoom, und die Termine erscheinen nicht in Zooms Meeting-Liste.
