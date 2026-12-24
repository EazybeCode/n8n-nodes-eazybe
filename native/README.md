# Eazybe for n8n

Private release candidate. Requires the Eazybe automation API deployment. The original Eazybe nodes and their credentials remain separate. Install this package in a test instance before migrating any workflows.

## Connect

1. Add **Eazybe** and choose the minimum access required. Create the corresponding Eazybe OAuth2 credential and approve it in your workspace. n8n manages PKCE, registration and token refresh.
2. Select **Business → Business Capabilities** for a read-only check. Your actual plan and role apply on each request.
3. Choose a resource and operation. Supply structured fields as JSON arrays or objects. Results appear under `result`, with separate content blocks for rich responses. Inspect pagination and approval requirements before proceeding.

## Example using labels

Start with **Labels → List Business Labels**. For **Create Business Label**, choose read and write, enter a name and a stable request key unique to the intended change, then confirm. Use the returned ID and current version for **Update Business Label**. **Delete Business Label** also requires delete access. Use different keys for different operations and reuse the original key only for a retry of the same change. Disable automatic retries for mutations without request keys. Confirmation here does not replace an Eazybe approval.

## Receive events

Use n8n's built-in **Webhook** trigger with POST and Header Auth. Configure a dedicated random secret in the Authorization header as Bearer followed by a space and the secret. Register the production HTTPS URL with the Eazybe webhook administrator. Preserve any existing organization destination through approved forwarding. Do not replace a shared endpoint. Restrict execution data retention since the trigger input can contain private messages and headers.

Connect the trigger to **Eazybe → Webhook → Parse Events** with the original body field. The parser omits request headers and deduplicates identical records within a batch. Use eventKey for downstream deduplication across deliveries. This action does not register external webhooks. Live MCP session subscribe, unsubscribe and list subscriptions require a streaming client.

## Development

Run npm ci and npm test in this directory. Regenerate nodes/Eazybe/catalog.ts using python scripts/catalog.py followed by the path to an approved JSON array of name, access and inputSchema entries. Check the backend allowlist and access modes together. Only dist, documentation and package metadata are distributed. Publication requires company license approval, registry configuration, validation and manual release.
