import type { ICredentialType, INodeProperties } from 'n8n-workflow';

export class EazybeWebhookApi implements ICredentialType {
	name = 'eazybeWebhookApi';
	displayName = 'Eazybe Webhook';
	documentationUrl = 'https://github.com/EazybeCode/n8n-nodes-eazybe#webhook';
	properties: INodeProperties[] = [{
		displayName: 'Webhook Token', name: 'token', type: 'string', default: '', required: true,
		typeOptions: { password: true },
		description: 'Dedicated random token of at least 32 characters configured on the Eazybe outgoing webhook. Omit the Bearer prefix.',
	}];
}
