# Eazybe for n8n

Local development preview. This node reads workspace members, labels, and labels associated with a WhatsApp chat using Eazybe's public API.

## Credentials

In n8n, create an Eazybe API credential with your organization API key and the email address of a workspace member. Use a test organization first. The API key grants organization access. Only share this credential with trusted workflow editors. The credential check reads labels for the selected member.

## Usage

Connect a Manual Trigger to Eazybe. Choose Get Labels, Get Members or Get Labels for Chat. For a chat, pass the complete ID from Eazybe. An array yields one item per entry. An empty array yields no items. Member output can include private phone numbers and email addresses, so review execution retention and downstream access.

## Development

Run `npm ci`, then `npm test`. Tests use fixtures and make no network calls. Authenticated smoke testing in n8n is still required before release.
