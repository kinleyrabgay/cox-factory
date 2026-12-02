---
id: "src-server-remote"
generatedAt: "2026-10-20T05:24:40.674Z"
generatedAtSha: "1c8de97fc191d11a41937cc4be3185e510e5c10a"
surfaceHash: "3346f137c88df866"
sources: {"src/server/remote/mobile-page.ts":"ac2a3e06f6879967f5714b9c3caf10c6224ffc5f","src/server/remote/remote.service.ts":"c3c750eca893af6e55e7069d211a9b55fc6f43f7","src/server/remote/tunnel.ts":"394e629aca0021fcb6a28e8dff1813a033623b9c"}
---
# src-server-remote — `src/server/remote/`

Enables opt-in phone approvals via a Cloudflare quick tunnel. Serves a self-contained mobile page that lets humans approve requests, answer questions, and review plans using an expiring token—no app bundle or session needed.

## Entry points
- RemoteService class: main API for enable/disable tunnel, validate tokens, rate-limit, and handle pending approvals/questions/plans — `src/server/remote/remote.service.ts#RemoteService`
- MOBILE_HTML: the phone UI—self-contained HTML/CSS/JS that fetches /remote-api/* endpoints — `src/server/remote/mobile-page.ts#MOBILE_HTML`
- startCloudflared: spawns cloudflared tunnel process and resolves with URL and lifecycle callbacks — `src/server/remote/tunnel.ts#startCloudflared`

## Invariants
- REMOTE_HOURS must be one of [1, 4, 8, 24]; enable() throws if not — `src/server/remote/remote.service.ts#REMOTE_HOURS`
- Rate limit: 120 hits per 60s per client key; sliding window tracked in this.hits Map — `src/server/remote/remote.service.ts#RATE_WINDOW_MS`, `src/server/remote/remote.service.ts#RATE_MAX`
- Tunnel URL must match /https:\/\/[a-z0-9-]+\.trycloudflare\.com/; extracted from stdout or stderr within 30s — `src/server/remote/tunnel.ts#URL_RE`, `src/server/remote/tunnel.ts#startCloudflared`

## Gotchas
- TunnelError.missingBinary flag is set when cloudflared binary not found (ENOENT); UI uses this to suggest install — `src/server/remote/tunnel.ts#TunnelError`, `src/server/remote/tunnel.ts#startCloudflared`

## How to change
- Add new approval endpoint: add method to RemoteService (e.g. decideX), call deps.gate.resolve, audit with ACTOR — `src/server/remote/remote.service.ts#ACTOR`
- Change allowed hours: edit REMOTE_HOURS array and update enable() validation — `src/server/remote/remote.service.ts#REMOTE_HOURS`
- Modify mobile UI: edit MOBILE_HTML string (inline JS); endpoints are /remote-api/pending, /remote-api/approvals/*, /remote-api/questions/*, /remote-api/plans/* — `src/server/remote/mobile-page.ts#MOBILE_HTML`
- Change rate limit: adjust RATE_WINDOW_MS (window) or RATE_MAX (hits); allow() uses sliding window per key — `src/server/remote/remote.service.ts#RATE_WINDOW_MS`, `src/server/remote/remote.service.ts#RATE_MAX`

## Decisions
- _none_

## Human notes
