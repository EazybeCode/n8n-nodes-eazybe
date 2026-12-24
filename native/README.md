# Eazybe for n8n

Private release candidate. Requires the Eazybe automation API deployment. The original Eazybe nodes and their credentials remain separate. Install this package in a test instance before migrating any workflows.

## Connect

1. Add **Eazybe** and choose the minimum access required. Create the corresponding Eazybe OAuth2 credential and approve it in your workspace. n8n manages PKCE, registration and token refresh.
2. Select **Business → Business Capabilities** for a read-only check. Your actual plan and role apply on each request.
3. Choose a resource and operation. Supply structured fields as JSON arrays or objects. Results appear under `result`, with separate content blocks for rich responses. Inspect pagination and approval requirements before proceeding.

## Example using labels

Start with **Labels → List Business Labels**. For **Create Business Label**, choose read and write, enter a name and a stable request key unique to the intended change, then confirm. Use the returned ID and current version for **Update Business Label**. **Delete Business Label** also requires delete access. Use different keys for different operations and reuse the original key only for a retry of the same change. Disable automatic retries for mutations without request keys. Confirmation here does not replace an Eazybe approval.

## Receive events

1. Add **Eazybe Native Trigger**. Choose incoming messages, outgoing messages, any message, call recordings or all events. Enable **Groups Only** to restrict matches to group chats.
2. Create an **Eazybe Native Webhook API** credential. Use a dedicated random token of 32 to 512 characters. Store just the token in n8n. The credential test checks its format locally.
3. Choose **Listen for test event** and send a test POST with JSON and an Authorization header containing `Bearer <token>`. Use HTTPS outside localhost. The body is a map of chat IDs to arrays, for example

```json
{"12025550199@c.us":[{"MessageId":"test-1","Direction":"INCOMING","Message":"Hello"}]}
```

4. Publish the workflow. Ask the workspace administrator to configure Eazybe delivery to the production webhook URL with the same bearer token. Preserve existing destinations through approved forwarding. Activation and deactivation manage only the receiver in n8n. Remove the sender destination separately when retiring the workflow.

Each matching item contains `event`, `chatId`, `eventKey` and `data`. Request headers are excluded. Identical records within one batch are deduplicated. Use `eventKey` for retries across deliveries and manage execution retention for private messages. A filtered batch can be accepted without running downstream steps.

Existing workflows using the built-in Webhook node with Header Auth and **Eazybe → Webhook → Parse Events** can continue unchanged. Use one receiving path per destination to avoid duplicate executions. Live MCP subscriptions require a streaming client.

## Staff and media

Use **Get Workspace Staff Edit Context** with a joined staff ID from the same workspace. Check that the connected account is active and the target has one consistent membership. Use the returned edit version for preview. Never substitute a directory version.

**List WhatsApp Media** returns records, including older files that may no longer exist in storage. Verify the exact ID with **Get WhatsApp Media** before using it. If storage returns HTTP 404, upload the original file again and select its new ID from the uploads source. Never substitute a similarly named file automatically.

## Development

Run npm ci and npm test in this directory. Regenerate nodes/Eazybe/catalog.ts using python scripts/catalog.py followed by the path to an approved JSON array of name, access and inputSchema entries. Check the backend allowlist and access modes together. Only dist, documentation and package metadata are distributed. Publication requires company license approval, registry configuration, validation and manual release.
