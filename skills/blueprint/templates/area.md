---
name: billing
paths: ["libs/billing/**", "src/features/billing/**"]
rules: [ARCH-1, MONEY-1]
---

# Billing

<!-- Loaded only when a task touches the paths above. Keep it to what differs from ARCHITECTURE.md. -->

## Purpose

<What this area owns.>

## Shape

<Key types and the state machine or table that organizes them.>

## Rules specific to this area

- MONEY-1 (block): amounts are integer minor units; never floats.

## Mirror

- New endpoint: `<path>`
- New screen: `<path>`

## Gotchas

- <…>
