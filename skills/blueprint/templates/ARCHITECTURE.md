# Architecture

<!-- Agents read this before every task. Keep it under ~300 lines; put detail in areas/. Write what is true now, not what you wish. Cite real paths. -->

## What this is

<One paragraph: what the product does, who uses it, and the main moving parts.>

## Layout

```
<top-level folders, one line each on what lives there>
```

## Layers

<The layers and the only directions calls may go. Name the rule ids from blueprint.yaml that enforce them.>

```
<e.g. page → component → hook/facade → service → api client → backend>
```

| Layer | Lives in | May call | Never |
|---|---|---|---|
| | | | |

## Data flow

<How data gets from the backend to the screen and back: fetching, caching, state, forms, mutations, errors.>

## State

<Where state lives and how to choose: server cache vs local store vs component state.>

## Adding a feature

<The steps a teammate follows, with the mirror example for each.>

1. <…>

## Testing

<What is tested at which level, where tests live, what to mock and what never to mock, how to run them.>

## Conventions

<Naming, file layout, i18n, theming, accessibility, error handling, logging.>

## Gotchas

<Things that have bitten people. Each one short, with the file or rule it relates to.>

## Areas

<List of areas/*.md docs and when each applies.>
