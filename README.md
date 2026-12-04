# Agent Factory

Agent Factory is a small web wizard. You enter a business name, a business model, the goals, and one to five agent names. It drafts a roster (from a model, or from a built-in template when no key is set), lets you edit each agent's name, role, goals, and tools, then downloads a ready-to-run workspace zip.

The workspace is one template and one agent type: markdown manifests plus a small Node runtime. Manifests use the same front matter as the [Fraymus workspace template](https://github.com/eyeoverthink/fraymus-workspace-template): an `id`, a `name`, and an explicit `tools` list. A missing `tools` line grants no tools. Unknown tools are rejected. Agent ids look like `northwind_goods-harbor`, with the business prefix before the single hyphen.

Generated workspaces are free-tier builds. The zip shows a watermark (`AGENT-FACTORY-FREE-TIER`) and a license id in the README, in each manifest, and in `assets/watermark.svg` and `assets/watermark.png`. On launch the workspace posts that prefix, license id, agent ids, and a timestamp to this app's registry.

The zip contains `.env.example` with blank values. It does not contain a shared API key.

## Run locally

Node.js 22 or newer.

```bash
npm install
npm start
```

Open http://127.0.0.1:8080 . `GET /health` returns `{ "ok": true }`.

```bash
npm test
```

With no `LLM_API_KEY`, **Draft the roster** uses the built-in template. The app still builds a zip.

## Environment

Copy `.env.example` to `.env` or export the variables. Empty values are fine.

| Variable | Purpose |
| --- | --- |
| `PORT` | Listen port. Default `8080`. |
| `DATA_DIR` | Where `registry.json` is stored. Default `./data`. |
| `LLM_BASE_URL` | OpenAI-compatible API root, for example `https://api.openai.com/v1`. |
| `LLM_API_KEY` | Your key for the proposal step. If it is unset, the template proposer is used. |
| `LLM_MODEL` | Model name. Default `gpt-4o-mini`. |

The proposal step calls `POST {LLM_BASE_URL}/chat/completions`. If the model returns the wrong number of agents, a wildcard, or a tool that is not on the allow-list, the server discards that roster and uses the template.

## Registry

`POST /api/registry/register` stores one launch record:

```json
{
  "businessPrefix": "northwind_goods",
  "licenseId": "lic_0123abcd0123abcd",
  "agentIds": ["northwind_goods-harbor"],
  "timestamp": "2026-11-23T15:04:00.000Z"
}
```

`GET /api/registry` lists the records. The file is `DATA_DIR/registry.json`.

A generated workspace registers itself when its `REGISTRY_URL` is the origin of this app (no path).

## What is in the zip

- `agents/*.md` — manifests with an explicit tools list, the license id, and the watermark
- `src/` — the workspace runtime (allow-list, validator, per-user `POST /api/agents`, approval gate)
- `.env.example` — blank placeholders only
- `README.md`, `workspace.json`, `assets/watermark.svg`, `assets/watermark.png`
- `package.json` — `npm start` runs `node --experimental-strip-types src/server.ts`

Run the unzipped workspace with Node 22. It listens on port 8787 unless `PORT` is set. Tool automations and the admin MCP `tools/call` path cannot run approval-required tools.

Allow-list for this prototype: `memory_search`, `memory_save`, and `web_search` (safe); `http_get` and `delegate_to_agent` (approval).

## Deploy to Fly

This app is meant to be its own Fly app named `agent-factory-proto`. Internal port **8080**. The process serves `GET /health`. The machine size in `fly.toml` is `shared-cpu-1x` with 256 MB, and machines stop when idle and start on the next request.

Create the volume before the first deploy so the registry file survives restarts. The commands below are the ones you run; this repository does not deploy itself.

```bash
fly apps create agent-factory-proto
fly volumes create factory_data --region iad --size 1 -a agent-factory-proto
fly secrets set LLM_API_KEY=your-own-key -a agent-factory-proto
fly deploy -a agent-factory-proto
```

Leave `LLM_API_KEY` unset if you want the template proposer in production. Set `LLM_BASE_URL` and `LLM_MODEL` the same way when the endpoint is not the default.

`fly.toml` mounts `factory_data` at `/data` and sets `DATA_DIR=/data`. Change `primary_region` if you create the volume in another region.

## License

The license is undecided. See `LICENSE`. A source-available license is under consideration. This project is not offered under the MIT license.
