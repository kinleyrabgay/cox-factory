# Reading a Figma node

Used by `ui-audit` and the `ui` playbook. Read-only: never edit, comment on or duplicate anything in Figma.

## The node

A Figma link names the file and the node: `https://www.figma.com/design/<fileKey>/<name>?node-id=12-345`. The API spells the node id with a colon (`12:345`); in a raw query string the colon is `%3A`. Prototype links (`/proto/…`) carry the same `node-id`.

## How to read it, in this order

1. **Figma MCP server** (Figma's official one), when connected. Its tools as Claude Code names them depend on how it was added (for example `mcp__figma__get_design_context`); match by the tool name's ending:
   - `get_screenshot`: the frame as an image. This is the reference picture.
   - `get_metadata`: the layer tree with ids, names, types, positions and sizes. Use it for the frame's width and to find the child frames that are states or breakpoints.
   - `get_design_context`: layout, spacing, typography and colours for the selection, with code hints. Treat the code as a hint, never as the answer: the project's own components and tokens win.
   - `get_variable_defs`: the variables and styles (tokens) the node uses. This is how you tell a token from a raw value.

   Not connected: say so in one line. To add it: `claude mcp add --transport http figma https://mcp.figma.com/mcp` (then sign in with the person's Figma account; `--scope user` for every project).
2. **Figma REST API**, when `FIGMA_TOKEN` is set in the environment (check only that it is set; never print it, never ask for it in the chat):

   ```bash
   # the frame as a PNG at 2x (returns JSON with an image URL; download it)
   curl -sf -H "X-Figma-Token: $FIGMA_TOKEN" "https://api.figma.com/v1/images/<fileKey>?ids=12:345&format=png&scale=2"
   # the node tree with layout, styles and bound variables
   curl -sf -H "X-Figma-Token: $FIGMA_TOKEN" "https://api.figma.com/v1/files/<fileKey>/nodes?ids=12:345"
   ```
3. **An image the person gives you** (an export or a screenshot of the frame). Visual comparison only; say that spacing and tokens were not checked against Figma's numbers.

None available: stop and say which one to set up.

## What to take from the node

- The frame's **size** (its width is the viewport to compare at) and any **child frames named for states or breakpoints** (Empty, Loading, Error, Mobile, 375…).
- For each visible element: **box** (width, height, padding, gap, alignment), **typography** (family, size, weight, line height, letter spacing), **colour** (fill, text, border) and **whether it is bound to a variable**, **radius**, **border**, **shadow**, **icon** name.
- The **text content**, for copy and i18n checks.

Figma values are design intent, not law: a 1px difference from rounding is not a finding; a 16px padding built as 12px is.
