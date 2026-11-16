# Zoom-Sidecar

Hält Zoom-Client-Secret und die Tokens der User. Das Plugin spricht nur über `/api/zoom/` mit ihm. Keine Abhängigkeiten, Node 24.

## Umgebungsvariablen

| Variable | Pflicht | Bedeutung |
|---|---|---|
| `OIDC_ISSUER_URL` | ja | Issuer der SSO-Anmeldung; Bearer-Token wird über dessen userinfo-Endpoint geprüft |
| `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET` | ja | aus der Zoom "General App" (user-managed) |
| `PUBLIC_BASE_URL` | ja | z. B. `https://mail.example.org`; Redirect-URL ist `<PUBLIC_BASE_URL>/api/zoom/callback` und muss in der Zoom-Allow-List stehen |
| `TOKEN_ENCRYPTION_KEY` | ja | 32 Byte, base64: `openssl rand -base64 32` |
| `STATE_SECRET` | ja | mindestens 32 Zeichen: `openssl rand -hex 32` |
| `TOKEN_STORE_PATH` | nein | Standard `/data/tokens.json` (Volume mounten) |
| `PORT` | nein | Standard 3001 |

Secrets nur in der Umgebung des Containers setzen, nie im Repo.

## Docker

```
docker build -t zoom-sidecar server/
docker run -d --env-file zoom-sidecar.env -v zoom-tokens:/data -p 127.0.0.1:3001:3001 zoom-sidecar
```

Der Container läuft als User `node`; das Volume muss für ihn beschreibbar sein.

## Reverse Proxy (nginx)

```
location /api/zoom/ {
    proxy_pass http://127.0.0.1:3001;
    proxy_set_header Host $host;
}
```

Der Pfad `/api/zoom/` muss vor dem Webmail-Upstream greifen und unverändert weitergereicht werden.

## Routen

`POST /api/zoom/{status,connect,meetings,disconnect}` (Bearer), `GET /api/zoom/callback` (state), `GET /health`.
Fehler: JSON `{ "error": "<code>" }` mit `unauthorized` (401), `bad_request` (400), `not_connected` (409), `zoom_error` (502), `zoom_timeout` (504).
