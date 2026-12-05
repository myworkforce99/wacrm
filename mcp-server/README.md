# PropFlow MCP server

A [Model Context Protocol](https://modelcontextprotocol.io) server for
**PropFlow** — the WhatsApp-first Real Estate CRM. It lets MCP clients
(Claude Desktop, Claude Code, Cursor, and others) query and drive your
workspace in natural language (available on the **Pro** plan):

> "List 3BHK properties in Whitefield and schedule a site visit for +91 98765 43210."
> "How many conversations are still open?"
> "Show the latest messages with Priya Nair."

It wraps PropFlow's public `/api/v1` REST API. All auth, scoping, and
rate limiting are enforced by your workspace — this server exposes the
API as MCP tools.

## Prerequisites

1. A PropFlow workspace on the **Pro** plan.
2. An API key: go to **Settings → Developer / API → New API key** and
   grant only the scopes you need. The key is shown once.

## Install & configure

| Variable                     | Required | Purpose                                                                 |
| ---------------------------- | -------- | ----------------------------------------------------------------------- |
| `PROPFLOW_BASE_URL`          | yes      | Your workspace URL, e.g. `https://app.example.com`                      |
| `PROPFLOW_API_KEY`           | yes      | An API key from Settings → Developer / API                              |
| `PROPFLOW_ENABLE_WRITES`     | no       | `true` to expose write tools (contacts, properties, site visits, sends) |
| `PROPFLOW_ENABLE_BROADCASTS` | no       | `true` to expose mass broadcasts (requires `PROPFLOW_ENABLE_WRITES`)    |

> Legacy `WACRM_*` environment variables are also accepted as fallbacks.

### Claude Desktop / Claude Code / Cursor

```jsonc
{
  "mcpServers": {
    "propflow": {
      "command": "npx",
      "args": ["-y", "propflow-mcp"],
      "env": {
        "PROPFLOW_BASE_URL": "https://app.example.com",
        "PROPFLOW_API_KEY": "wacrm_live_xxxxxxxxxxxxxxxxxxxxxxxx",
      },
    },
  },
}
```

## Tools

| Tool                 | Group     | Scope needed         | What it does                                  |
| -------------------- | --------- | -------------------- | --------------------------------------------- |
| `whoami`             | read      | _(any valid key)_    | Show the workspace + scopes the key carries   |
| `list_contacts`      | read      | `contacts:read`      | List/search contacts (paginated)              |
| `get_contact`        | read      | `contacts:read`      | Read one contact                              |
| `list_conversations` | read      | `conversations:read` | List conversations                            |
| `get_conversation`   | read      | `conversations:read` | Read one conversation                         |
| `list_messages`      | read      | `messages:read`      | List a conversation's messages                |
| `list_properties`    | read      | `properties:read`    | List property inventory                       |
| `get_property`       | read      | `properties:read`    | Read one property listing                     |
| `list_site_visits`   | read      | `site_visits:read`   | List scheduled site visits                    |
| `get_site_visit`     | read      | `site_visits:read`   | Read one site visit                           |
| `list_webhooks`      | read      | `webhooks:manage`    | List outbound webhook endpoints               |
| `get_broadcast`      | read      | `broadcasts:send`    | Poll broadcast delivery status                |
| `send_message`       | write     | `messages:send`      | Send a WhatsApp message                       |
| `create_contact`     | write     | `contacts:write`     | Create (find-or-create) a contact             |
| `update_contact`     | write     | `contacts:write`     | Update a contact / tags                       |
| `create_property`    | write     | `properties:write`   | Create a property listing                     |
| `update_property`    | write     | `properties:write`   | Update a property listing                     |
| `create_site_visit`  | write     | `site_visits:write`  | Schedule a site visit                         |
| `update_site_visit`  | write     | `site_visits:write`  | Update a site visit                           |
| `create_webhook`     | write     | `webhooks:manage`    | Register an outbound webhook endpoint         |
| `delete_webhook`     | write     | `webhooks:manage`    | Remove an outbound webhook endpoint           |
| `send_broadcast`     | broadcast | `broadcasts:send`    | Launch a template broadcast (`confirm: true`) |

## Development

```bash
npm install
npm run build
npm run typecheck
npm start
```

Logs go to **stderr** — stdout is reserved for the MCP protocol.
