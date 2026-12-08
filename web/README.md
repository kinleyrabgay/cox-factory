# Cox web UI

The control room in your browser: goals, the team, the inbox of things that need you, the board, context, automation, security and every integration. A Next.js + shadcn/ui app, built as a static export that the Cox server serves on `127.0.0.1`.

- **How it's built:** [ARCHITECTURE.md](ARCHITECTURE.md)
- **The whole system:** [root README → Architecture](../README.md#%EF%B8%8F-architecture)

```bash
npm install
npm run dev      # next dev on :3000; run Cox with COX_DEV_ORIGIN=http://localhost:3000 cox start --no-open
npm run build    # static export to out/, served by the Cox server
npm run typecheck && npm run lint
```

New shadcn/ui components: `npx shadcn@latest add <component>` (they land in `components/ui/`).
