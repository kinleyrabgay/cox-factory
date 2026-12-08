# Web UI architecture

The Cox web UI is a Next.js app built as a **static export**. There is no Next.js server at runtime: the Cox server (Hono) serves the files in `out/` and the `/api` and `/ws` endpoints from the same local origin. Everything the UI shows comes from two channels: REST calls for reads and actions, and one WebSocket for live events.

## Overview

```mermaid
flowchart LR
    subgraph Server["Cox server · 127.0.0.1"]
        STATIC["Static files<br/>web/out"]
        API["/api · Hono routes"]
        WSS["/ws · WebSocket hub"]
        PROXY["Preview proxy<br/>+ bridge.js"]
    end

    subgraph Browser["Browser tab"]
        direction TB
        GATE["TokenGate<br/>token from ?t= query"]
        SHELL["AppShell<br/>sidebar · top bar · ⌘K · inspector"]
        ROUTE["RouteSync<br/>hash ↔ current view"]
        subgraph Views["Views (lib/views.ts)"]
            direction TB
            V1["Home · Team · Inbox · Work"]
            V2["Context · Automation · Security"]
            V3["GitHub · Sentry · Linear · Jira · …"]
        end
        FEAT["features/*<br/>one folder per area"]
        subgraph Data["Data layer"]
            direction TB
            CLIENT["lib/api<br/>client + typed endpoints"]
            SOCKET["lib/realtime/socket"]
            HANDLERS["handlers · normalize"]
            STORE["lib/store/app-store<br/>Zustand"]
            BUS["notification bus<br/>toasts · OS alerts"]
        end
        IFRAME["Preview iframe<br/>in-app browser"]
    end

    STATIC --> GATE --> SHELL --> ROUTE --> Views --> FEAT
    FEAT -- "actions" --> CLIENT -- "fetch + token" --> API
    API -- "snapshots" --> CLIENT --> STORE
    WSS -- "events" --> SOCKET --> HANDLERS --> STORE
    HANDLERS --> BUS
    STORE -- "selectors" --> FEAT
    SOCKET -- "steer · stop · approve" --> WSS
    IFRAME <--> PROXY
    IFRAME -- "bridge-dispatch" --> HANDLERS
```

## How data moves

```mermaid
sequenceDiagram
    participant C as Component (features/*)
    participant A as lib/api
    participant S as app-store (Zustand)
    participant H as realtime handlers
    participant W as WebSocket
    participant X as Cox server

    C->>A: goalApi.approve(id)
    A->>X: POST /api/goals/:id/approve (token)
    X-->>W: goal.updated, bot.event …
    W->>H: message
    H->>S: normalize + set (goals, tasks, live replies)
    S-->>C: selector re-renders only what changed
```

Actions never update the store directly. The server is the source of truth: a component calls the API, and the resulting change arrives over the WebSocket like any other event. That keeps every open tab, the CLI and Claude Code showing the same state.

## Folders

| Path | Contents |
|---|---|
| `app/` | `layout.tsx`, `page.tsx` (mounts the shell), `globals.css` (tokens, themes), `icon.svg` |
| `components/layout/` | `AppShell`, sidebar, top bar, command palette (⌘K), inspector, `RouteSync`, `TokenGate` |
| `components/kit/` | Cox-specific building blocks: `LogoMark`, brand icons, tone badges |
| `components/ui/` | shadcn/ui primitives |
| `features/<area>/` | One folder per area (goals, team, inbox, security, sentry, github, context, automation, factory…): its components, hooks and small stores |
| `lib/views.ts`, `lib/constants.ts` | Every view's name, description and icon; read by the sidebar, top bar, ⌘K and error screens |
| `lib/api/` | `client.ts` (fetch with the session token, `ApiError`), `endpoints.ts` (typed calls per area) |
| `lib/realtime/` | `socket.ts` (one WebSocket, `send`), `handlers.ts` (server message → store), `normalize.ts`, `notification-bus.ts`, `presence.ts`, `bridge-dispatch.ts` (preview iframe events) |
| `lib/store/` | `app-store.ts` (Zustand, the app's state), `selectors.ts`, `live-reply.ts` (streaming bot replies), `attachments.ts` |
| `hooks/` | `use-bot-events`, `use-needs-you`, `use-stick-to-bottom` and other shared hooks |

## Conventions

- **Routing is the URL hash** (static export, no server routes). The session token stays in the query string; `RouteSync` keeps the hash and the current view in step.
- **Shared types come from the server.** `@shared` points at `src/shared`, so the UI and the server use the same Zod schemas and enums.
- **Feature folders own their UI.** A view is assembled from its feature folder; cross-cutting pieces live in `components/` and `lib/`.
- **Live first.** Lists that bots change (goals, tasks, findings, inbox) are fed by WebSocket events, not polling.
- **Theme tokens** live in `app/globals.css` (light and dark); the brand mark uses fixed colors so it reads the same in both.

## Develop

```bash
# in a test project: run Cox against the dev server
COX_DEV_ORIGIN=http://localhost:3000 cox start --no-open
# in this folder
npm run dev
```

`npm run build` writes `out/`, which the Cox package ships and serves. See the root [README](../README.md#-development) and [architecture](../README.md#%EF%B8%8F-architecture).
