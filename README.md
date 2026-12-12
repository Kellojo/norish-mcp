<h1 align="center">🍳 Norish MCP</h1>

<p align="center">
  <b>Let your AI assistant cook with your own recipe library.</b><br>
  Recipes · photos · meal plans · grocery lists · stores, from Claude and any other MCP client
</p>

<p align="center">
  <a href="#-quick-start"><b>Quick start</b></a> ·
  <a href="#-tools"><b>Tools</b></a> ·
  <a href="#-how-it-works"><b>How it works</b></a> ·
  <a href="#-configuration"><b>Configuration</b></a> ·
  <a href="#-connect-a-client"><b>Connect a client</b></a> ·
  <a href="https://github.com/Kellojo/norish-mcp/issues/new"><b>Report a bug</b></a>
</p>

<p align="center">
  <a href="https://github.com/Kellojo/norish-mcp/actions/workflows/docker-image.yml"><img alt="Build" src="https://img.shields.io/github/actions/workflow/status/Kellojo/norish-mcp/docker-image.yml?style=flat-square&label=build"></a>
  <a href="https://github.com/Kellojo/norish-mcp/tags"><img alt="Release" src="https://img.shields.io/github/v/tag/Kellojo/norish-mcp?style=flat-square&label=release&color=16a34a"></a>
  <a href="https://github.com/Kellojo/norish-mcp/pkgs/container/norish-mcp"><img alt="Docker image" src="https://img.shields.io/badge/ghcr.io-kellojo%2Fnorish--mcp-2496ED?style=flat-square&logo=docker&logoColor=white"></a>
  <img alt="MCP ready" src="https://img.shields.io/badge/MCP-ready-8b5cf6?style=flat-square">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-44403c?style=flat-square">
</p>

<br>

## 👋 What is Norish MCP?

[Norish](https://github.com/norish-recipes/norish) is a self-hosted recipe manager. Norish MCP is
a small [Model Context Protocol](https://modelcontextprotocol.io) server in front of it, so Claude
and other assistants can work with your library: find a recipe, fix a typo in step 3, swap the
cover photo, plan next week's dinners and put what's missing on the shopping list.

**It's one stateless Node container.** It talks to your Norish instance with an API key and
keeps nothing of its own.

<table>
  <tr>
    <td align="center" width="25%"><h3>📖</h3><b>Full library access</b><br><sub>Search, read, create, import, edit and delete recipes.</sub></td>
    <td align="center" width="25%"><h3>📸</h3><b>Photos included</b><br><sub>Upload, reorder and remove gallery and step images.</sub></td>
    <td align="center" width="25%"><h3>🗓️</h3><b>Plan & shop</b><br><sub>Meal plan, notes, grocery list and stores, all editable.</sub></td>
    <td align="center" width="25%"><h3>🔒</h3><b>Safe edits</b><br><sub>Versioned writes never overwrite a change made since.</sub></td>
  </tr>
</table>

## 🚀 Quick start

You need a running Norish instance and an API key from your Norish account settings.

```sh
docker run -d --name norish-mcp -p 3001:3001 \
  -e NORISH_API_URL=https://norish.example.com \
  -e NORISH_API_KEY=your-norish-api-key \
  -e MCP_API_KEY=a-long-random-secret \
  -e ALLOWED_HOSTS=norish-mcp.example.com,localhost \
  ghcr.io/kellojo/norish-mcp:latest
```

The MCP endpoint is now at **http://localhost:3001/mcp**. [Connect a client](#-connect-a-client)
and ask it what's for dinner.

<details>
<summary><b>Docker Compose</b></summary>

<br>

```yaml
services:
  norish-mcp:
    image: ghcr.io/kellojo/norish-mcp:latest
    ports:
      - '3001:3001'
    environment:
      NORISH_API_URL: https://norish.example.com
      NORISH_API_KEY: your-norish-api-key
      MCP_API_KEY: a-long-random-secret
      ALLOWED_HOSTS: norish-mcp.example.com,localhost
      PUBLIC_URL: https://norish-mcp.example.com
    restart: unless-stopped
```

Running Norish in Compose too? Put both on one network and point `NORISH_API_URL` at the Norish
service (e.g. `http://norish:3000`). The repository's `docker-compose.yml` builds the image from
source and joins an external `norish-network`.

</details>

<details>
<summary><b>From source</b></summary>

<br>

Needs Node 22 or newer.

```sh
npm install
cp .env.example .env   # set NORISH_API_URL, NORISH_API_KEY, MCP_API_KEY
npm run dev            # runs src/index.ts with tsx
# or
npm run build && npm start
```

</details>

> [!TIP]
> Only using it on your own machine? Set `MCP_AUTH_ENABLED=false` and skip the `MCP_API_KEY`.
> Never do that on a server others can reach.

## 🧰 Tools

33 tools, covering everything Norish's API offers plus the edits it doesn't.

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>📖 Recipes</h3>
      <code>list_recipes</code> search, filter and sort<br>
      <code>get_recipe</code> ingredients, steps, images, version<br>
      <code>get_recipe_nutrition</code> per serving, stated or worked out<br>
      <code>create_recipe</code> from structured data<br>
      <code>update_recipe</code> change any field<br>
      <code>delete_recipe</code> with its images and plan entries<br>
      <code>import_recipe_url</code> parse a web page<br>
      <code>import_recipe_text</code> plain text, JSON-LD or YAML<br>
      <code>get_import_status</code> follow (or wait for) a URL import
    </td>
    <td width="50%" valign="top">
      <h3>📸 Recipe images</h3>
      <code>upload_recipe_image</code> add to the gallery, optionally as cover<br>
      <code>set_recipe_cover_image</code> pick the main photo<br>
      <code>delete_recipe_image</code> remove from the gallery<br>
      <code>upload_step_image</code> attach a photo to a step<br>
      <code>delete_step_image</code> remove it again
      <br><br>
      Images come from an http(s) URL (downloaded by this server), a <code>data:</code> URL or
      base64. JPEG, PNG, WebP and AVIF, up to 10 per recipe.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🗓️ Meal planning</h3>
      <code>get_planned_recipes</code> any date range, with notes<br>
      <code>get_today_planned_recipes</code><br>
      <code>get_week_planned_recipes</code><br>
      <code>get_month_planned_recipes</code><br>
      <code>add_to_plan</code> a recipe or a free-text note<br>
      <code>update_plan_item</code> move it, or edit a note<br>
      <code>remove_from_plan</code>
    </td>
    <td width="50%" valign="top">
      <h3>🛒 Groceries & stores</h3>
      <code>grocery_list</code> · <code>grocery_create</code><br>
      <code>grocery_update</code> rewrite a line, e.g. "2 kg pears"<br>
      <code>grocery_mark_done</code> · <code>grocery_mark_undone</code><br>
      <code>grocery_assign_store</code> · <code>grocery_delete</code><br>
      <code>list_stores</code> · <code>create_store</code><br>
      <code>update_store</code> name, color, website, address<br>
      <code>delete_store</code> its groceries move to Unsorted, or go too
    </td>
  </tr>
</table>

**And:** `health_check` reports Norish's version and the state of its database, Valkey and parser.

### Compact output

Tools answer with a compact view by default: just what an assistant needs to read and act, such
as names, `"200 g cheddar"`-style ingredient and grocery lines, and the `id` and `version` the
edit tools take. Timestamps, owner IDs, sort orders and empty fields are left out.

Every tool that returns Norish data takes `full: true` to get Norish's complete JSON instead, and
`RESPONSE_FORMAT=full` makes that the default for the whole server.

## 🧠 How it works

```mermaid
flowchart LR
    AI["AI assistant<br/><sub>Claude, …</sub>"] -- "MCP over HTTP<br/>Bearer MCP_API_KEY" --> M
    subgraph M["Norish MCP (one Node process)"]
        direction TB
        T["Tools"]
        I["Image proxy<br/><sub>/images/…?sig=</sub>"]
    end
    T -- "REST /api/v1" --> N["Norish"]
    T -- "tRPC /api/trpc<br/><sub>uploads & extra edits</sub>" --> N
    I -- "x-api-key" --> N
    UI["Chat UI &lt;img&gt;"] -- "signed URL" --> I
```

### Talking to Norish

Most tools call Norish's documented REST API at `/api/v1`. That API has no endpoints for media
uploads, deleting recipes, or editing groceries, stores and plan entries, so those tools use the
tRPC API the Norish app itself uses, with the same API key. Every request is stateless: each MCP
call gets a fresh server, so concurrent clients never share state.

### Safe edits

Norish versions every recipe, image, plan entry, grocery and store. Edit tools send the `version`
the assistant read. If something changed since, Norish changes nothing and the tool answers
_"stale version, fetch it again and retry"_ instead of overwriting someone else's edit.

- `update_recipe` and `delete_recipe` look up the current version themselves when none is given.
- In `update_recipe`, a list you send (`recipeIngredients`, `steps`, `tags`, `cuisines`,
  `images`, `videos`) **replaces** the stored one, so include the items to keep.
- Image tools read the recipe first and send back its full image or step list, so nothing else
  is lost.

### Recipe images

Norish serves images only to signed-in users, so the relative `/recipes/…` paths in its responses
can't be loaded by a chat client. Tool results rewrite them into absolute, signed URLs on this
server:

```
https://<this server>/images/recipes/<recipeId>/<file>.jpg?sig=<hmac>
```

`GET /images/…` checks the signature and streams the file from Norish with `NORISH_API_KEY`.
The route sits outside the Bearer check, because an `<img>` tag can't send that header; the
signature is its authorization, so only URLs this server handed out load. Clients can pass these
URLs straight back into `update_recipe`, and they're turned back into Norish paths.

## 🔧 Configuration

All settings are environment variables. See [`.env.example`](.env.example).

| Variable               | Default                          | Notes                                                                                   |
| ---------------------- | -------------------------------- | --------------------------------------------------------------------------------------- |
| `NORISH_API_URL`       | `http://localhost:3000`          | Your Norish instance                                                                    |
| `NORISH_API_KEY`       | –                                | **Required.** An API key from your Norish account settings                              |
| `MCP_API_KEY`          | –                                | Required while auth is on. Clients send it as `Authorization: Bearer <key>`             |
| `MCP_AUTH_ENABLED`     | `true`                           | `false` turns off the Bearer check (local use only)                                     |
| `ALLOWED_HOSTS`        | `meals.mcp.nashor.cloud`         | Comma-separated hostnames this server answers to (DNS rebinding protection). Set yours. |
| `PORT`                 | `3001`                           |                                                                                         |
| `PUBLIC_URL`           | request's (forwarded) origin     | Public origin for image URLs, e.g. `https://norish-mcp.example.com`                     |
| `IMAGE_SIGNING_SECRET` | derived from `NORISH_API_KEY`    | Signs image URLs. Rotating either invalidates URLs handed out before                    |
| `RESPONSE_FORMAT`      | `compact`                        | `full` returns Norish's complete JSON from every tool; tools still take `full` per call |

**Reverse proxy.** Add the public hostname to `ALLOWED_HOSTS`, and set `PUBLIC_URL` unless your
proxy forwards `X-Forwarded-Proto` and `X-Forwarded-Host`.

## 🔌 Connect a client

The server speaks MCP over Streamable HTTP at `POST /mcp`.

**Claude Code**

```sh
claude mcp add --transport http norish https://norish-mcp.example.com/mcp \
  --header "Authorization: Bearer <MCP_API_KEY>"
```

<details>
<summary><b>Claude Desktop and other clients</b></summary>

<br>

Clients that only launch local (stdio) servers can bridge with
[`mcp-remote`](https://www.npmjs.com/package/mcp-remote):

```json
{
  "mcpServers": {
    "norish": {
      "command": "npx",
      "args": [
        "mcp-remote",
        "https://norish-mcp.example.com/mcp",
        "--header",
        "Authorization: Bearer <MCP_API_KEY>"
      ]
    }
  }
}
```

Any other HTTP client needs:

- **URL:** `https://<host>/mcp`
- **Method:** `POST`
- **Headers:** `Authorization: Bearer <MCP_API_KEY>`, `Content-Type: application/json`

</details>

## 📦 Releases

| Tag                    | Published when                                                       |
| ---------------------- | -------------------------------------------------------------------- |
| `:latest`, `:v<version>` | a version tag is pushed (`git tag v1.2.0 && git push origin v1.2.0`) |
| `:<branch>`, e.g. `:main` | every push to that branch                                          |

The workflow is `.github/workflows/docker-image.yml`. On a tag it also sets `package.json`'s
version to match the image.

## 💻 Development

<p>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white">
  <img alt="Express" src="https://img.shields.io/badge/Express-1c1917?style=flat-square&logo=express&logoColor=white">
  <img alt="MCP SDK" src="https://img.shields.io/badge/MCP%20SDK-8b5cf6?style=flat-square">
  <img alt="Zod" src="https://img.shields.io/badge/Zod-3E67B1?style=flat-square&logo=zod&logoColor=white">
</p>

```sh
npm run dev     # run from source with tsx
npm run build   # typecheck and compile to dist/
npm start       # run the build
```

- `src/index.ts`: HTTP server, Bearer auth and the `/mcp` and `/images` routes
- `src/server.ts`: every tool's registration, schema and response
- `src/api.ts`: REST and tRPC clients for Norish
- `src/images.ts`: signed image URLs and the image proxy
- `src/tools/`: one module per area (recipes, media, plan, groceries, stores); shared input
  schemas are in `schemas.ts`

To test against a throwaway Norish, run its
[example Compose file](https://github.com/norish-recipes/norish/blob/main/docker/docker-compose.example.yml)
locally, create an account and an API key, and point `NORISH_API_URL` at it.

## 🤝 Contributing

Bug reports, ideas and pull requests are welcome.
[Open an issue](https://github.com/Kellojo/norish-mcp/issues/new) to report a bug or suggest a
tool, and run `npm run build` before sending a PR.

<p align="center">
  <sub>If Norish MCP saves you a trip to the recipe tab, consider giving it a ⭐</sub>
</p>
