# Eazybe for n8n

Development preview. This package provides three nodes. It is not published or verified by n8n yet.

| Node | Use | Credential |
| --- | --- | --- |
| Eazybe | Get Members, Get Labels and Get Labels for Chat | Eazybe API |
| Eazybe MCP | Discover business tools, inspect input schemas and run an authorized operation | Eazybe OAuth2 |
| Eazybe Trigger | Receive WhatsApp message batches and call recordings | Eazybe Webhook |

## Credentials

Existing Eazybe API workflows keep the same fields and operations. Set the organization API key and the email of a workspace member in n8n Credentials. The credential check reads labels for the selected member. Use a test organization first. For Get Labels for Chat, pass the full chat ID from Eazybe.

## OAuth

For staging, select **Eazybe Dev (Read Only)** and create an **Eazybe Dev OAuth2 (Read Only)** credential. Approve only the intended Dev workspace. This option uses the fixed dev-app.eazybe.com endpoint for both OAuth discovery and MCP requests. Production credentials remain separate. For disposable test records only, choose **Eazybe Dev (Read, Write and Delete)** with its own credential. The existing read-only credential cannot be upgraded by changing the dropdown. A proposal still requires owner approval in Eazybe before it changes data. Use a dedicated webhook token for staging.

Use an n8n release supporting OAuth2 dynamic client registration, protected resource discovery and S256 PKCE. Your instance must advertise its correct public HTTPS callback URL. Keep TLS verification enabled.

1. Connect Manual Trigger to Eazybe MCP. Choose **Read Only** and create the matching credential.
2. Connect your account. Sign in on Eazybe, verify the workspace and permissions, then approve. n8n handles registration and token renewal. Never paste an access token or a Workspace JWT into a workflow.
3. Run **List Tools** with one input item. Eazybe filters the list by account, plan, configuration and permissions. Use **Get Tool Schema** for the exact fields and constraints.
4. Choose **Run Tool**, select `business_capabilities` and enter `{}` in Tool Input. Inspect `structuredContent.result`. Native content blocks and pagination instructions are preserved in the response.
5. Select a specific operation, for example `search_customer_messages`. Map the input JSON to its current schema. The node makes one tool call per input item. It does not follow message continuations automatically.

The picker uses the current server catalogue instead of shipping a copy of the server. Tools that require a legacy streaming session are unavailable over this stateless transport. Live changes to the catalogue take effect on subsequent runs. Connection changes may require refreshing the drop-down.

### Changes and approvals

Use a separate credential for **Read and Write** or **Read, Write and Delete** only when needed. Treat tools marked destructive as requiring the highest access. Confirm the displayed scopes before granting access. The server independently enforces permissions.

- Review the exact recipients, cost, content and permissions. Use the appropriate preview first, especially for broadcasts.
- Type the exact tool name into **Approved Tool Name**. This is a workflow configuration safeguard. For human approval of each action, put an approval step before this node and execute only the approved payload. Never use an inbound message to select a tool, approve an action or change its destination.
- When the schema requires it, supply `{"arguments": {...}, "request_key": "..."}` with the real fields for that tool. Use a stable unique key per intended action. Never reuse a key for different actions. Duplicate keys in one batch fail.
- On a timeout the action may have succeeded. Check the saved receipt before retrying. Use the same key for the identical request. Avoid automatic retries for non-idempotent operations.

## Webhook

Use one Eazybe Trigger with a Switch for multiple routes. This node receives events and never modifies existing Eazybe webhook settings.

1. Generate a dedicated high-entropy random token, for example 32 random bytes encoded as hex. Store the same value in the Eazybe Webhook credential and the outgoing webhook token field in Eazybe. Do not use an OAuth token or organization key. Use a separate secret per destination.
2. Choose Incoming Message (default), Outgoing Message, Any Message, Call Recording or All Events. Optionally enable Groups Only.
3. Start a test listener and use its test URL only with test data. For ongoing use, activate the workflow and configure its HTTPS production webhook URL in Eazybe. If the workspace already delivers to another system, preserve that destination and configure an authenticated forwarding route instead of replacing it.
4. The sender must POST JSON with an Authorization Bearer header. The expected shape is a map of chat IDs to message arrays. For example:

```json
{"123456789@c.us":[{"MessageId":"example-1","Chatid":"123456789@c.us","Direction":"INCOMING","Message":"Hello"}]}
```

Each matching item contains `event`, `chatId`, `eventKey` and `data`. Call recording events can arrive again with completed transcripts. Delivery timing depends on the upstream sync. This trigger does not subscribe to label changes or arbitrary CRM events.

Exact repeats within a batch are suppressed. The sender uses bearer authentication without a signed timestamp. Repeated HTTP deliveries are possible. Use persistent deduplication before downstream side effects, taking account of the sending account, chat, message ID and update type. Limit request sizes and rates at the ingress. Keep webhook URLs out of logs. Invalid credentials, non-JSON requests, malformed records or batches exceeding 10,000 entries are rejected. A successful acknowledgement means the receiver accepted the batch, not that downstream actions completed.

## Development and release checks

Use Node.js 24 or later for the development dependencies. Run `npm ci`, `npm test` and `npm pack --dry-run`. Use a disposable self-hosted n8n instance for testing. Link the built package into its custom nodes directory and restart the instance. No runtime dependency is bundled beyond n8n's host-provided workflow library and Node's built-ins.

Tests use fixtures and do not contact customers. Before release verify login, token renewal, revocation, role restrictions, workflow retry behaviour, existing API-key workflows and real webhook delivery in a test workspace. Keep publication disabled until validation and review are complete.

## Security

Restrict workflow editing, credential sharing and execution history access. Message content, attachments, customer details, QR codes and transcripts may be sensitive. Configure short retention or disable saved execution data where appropriate. Never commit credentials, customer payloads, webhook URLs, exported workflows with private data, or environment files. Report suspected security issues privately to the maintainers without posting credentials in public issues.
