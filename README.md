# Atom Home

A no-code smart home app built on [Atom](https://github.com/lordbagel42/atom), the way Blynk is built on its own cloud. Sign in with Atom, and every device on your team shows up with controls and a dashboard made from the components its firmware announces. Group devices into rooms, chart their history, and write automations that run on a schedule, at sunrise or sunset, or when a reading changes.

An assistant in the sidebar sets things up from plain requests ("turn the porch light on at sunset"). It never changes anything itself: it proposes a batch of checked changes, and nothing happens until you press Apply. Automations and controls run without any model.

## How it fits together

- Atom is the source of truth for devices, their components, and their live values. Atom Home signs in with Atom's OAuth and keeps one live connection per home.
- Everything Atom Home adds lives in its own SQLite database: rooms, names, dashboards (shared by every device with the same components), automations, run history, notifications, and 90 days of readings for charts.
- Every change, from the editor or the assistant, is an operation in `src/lib/server/ops.ts`, checked against the real devices and the commands each component accepts before it is written.
- The automation engine in `src/lib/server/engine.ts` runs time, sunrise/sunset, device-state, and manual (scene) triggers. Device triggers fire when a comparison becomes true, so a reload or reconnect never fires one by itself.
- The assistant in `src/lib/server/agent.ts` is an [fx](https://fx.sh) agent (libfx) whose only tools read the home and propose operations.

## Running it

```sh
pnpm install
cp .env.example .env   # then edit it
pnpm dev
```

| Variable                          | Meaning                                                              |
| --------------------------------- | -------------------------------------------------------------------- |
| `DATABASE_URL`                    | SQLite database, such as `file:data/home.db`                         |
| `ATOM_URL`                        | The Atom server people sign in to, such as `https://atom.raygen.dev` |
| `ATOM_API_URL`                    | Where this server reaches Atom, when that differs from `ATOM_URL`    |
| `AI_GATEWAY_API_KEY`              | Turns on the assistant through AI Gateway                            |
| `AGENT_BASE_URL`, `AGENT_API_KEY` | Use an OpenAI-compatible server for the assistant instead            |
| `AGENT_MODEL`                     | The assistant's model, default `anthropic/claude-sonnet-5.5`         |

The server must run continuously, since it runs the automations. In production, set adapter-node's `ORIGIN` to the app's public address.

https://atom-home.raygen.dev runs in raygen's homelab toolbox (LXC 224, `lxcs/toolbox` in pulumi-homelab). ServerOS deploys `compose.yaml` there as the app `atom-home` on every push to `main`. Its database is in the volume `serveros-atom-home_data`.

Checks: `pnpm check` and `pnpm lint`.
