# Quickstart: trying the mobile UI (018)

Never on the installed daemon (7420). Everything runs in a preview.

## 1. Preview with mobile on (no Tailscale needed)

```bash
cd app && npm run build:mobile && cd ..        # builds app/dist-mobile
DELILAH_MOBILE_DIR=$PWD/app/dist-mobile scripts/preview.sh --fresh &
API=http://127.0.0.1:750N                       # printed by preview.sh
HOST=mac.example.ts.net
curl -s -X PUT $API/api/v1/mobile -H 'content-type: application/json' \
  -d "{\"enabled\":true,\"tailnet_host\":\"$HOST\"}"
```

Remote requests are simulated with `-H "Host: $HOST"` against the preview port.

## 2. Pair and check the auth rules (US0a)

```bash
P=$(curl -s -X POST $API/api/v1/devices/pairing)           # local: desktop
CODE=$(echo $P | jq -r .code)
TOKEN=$(curl -s -X POST $API/api/v1/devices/pair -H "Host: $HOST" \
  -H 'content-type: application/json' -d "{\"code\":\"$CODE\",\"name\":\"test\",\"lang\":\"es\"}" | jq -r .token)
curl -s -o /dev/null -w '%{http_code}\n' -H "Host: $HOST" $API/api/v1/tasks                       # 401
curl -s -o /dev/null -w '%{http_code}\n' -H "Host: $HOST" -H "Authorization: Bearer $TOKEN" $API/api/v1/tasks   # 200
curl -s -o /dev/null -w '%{http_code}\n' -X PUT -H "Host: $HOST" -H "Authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d '{"enabled":false}' $API/api/v1/mobile                     # 403
curl -s -o /dev/null -w '%{http_code}\n' $API/api/v1/tasks                                           # 200 (local, no token)
```

Revoke from the desktop's Devices panel (or `DELETE /api/v1/devices/<id>`) and the token call
returns 401.

## 3. Mobile off = today (SC-002)

```bash
curl -s -X PUT $API/api/v1/mobile -H 'content-type: application/json' -d '{"enabled":false,"tailnet_host":null}'
curl -s -o /dev/null -w '%{http_code}\n' -H "Host: $HOST" $API/api/v1/tasks     # 403 as today
curl -s -o /dev/null -w '%{http_code}\n' $API/m/                                  # 404
```

## 4. The phone UI in a browser

The UI must be loaded with the tailnet `Host`. In a desktop browser, use a hosts entry
`127.0.0.1 mac.example.ts.net` and open `http://mac.example.ts.net:750N/m/` with the devtools
device toolbar (iPhone size); pair with the code from the desktop's Devices panel.
(Service worker and push need HTTPS: test those on a real iPhone through `tailscale serve`.)

## 5. On a real iPhone (optional, needs Tailscale on Mac and phone)

```bash
tailscale serve --bg --https=443 http://127.0.0.1:750N
```

Open `https://<mac>.<tailnet>.ts.net/m/`, pair, "Add to Home Screen", allow notifications, send a
test push from Avisos.

## Checks

```bash
cargo test -p delilah-daemon
cd app && npx tsc --noEmit && npx vitest run && npx playwright test e2e/mobile.spec.ts
```
