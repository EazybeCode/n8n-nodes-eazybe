import type { ICredentialType, INodeProperties, IAuthenticateGeneric, ICredentialTestRequest } from 'n8n-workflow';

export const baseURL = 'https://cerberus.eazybe.com/prod/api/v2';

export class EazybeApi implements ICredentialType {
	name = 'eazybeApi';
	displayName = 'Eazybe API';
	documentationUrl = 'https://github.com/EazybeCode/n8n-nodes-eazybe#credentials';
	properties: INodeProperties[] = [
		{ displayName: 'Organization API Key', name: 'apiKey', type: 'string', typeOptions: { password: true }, default: '', required: true },
		{ displayName: 'Member Email', name: 'email', type: 'string', default: '', required: true,
			description: 'The workspace member whose labels are accessible to this workflow' },
	];
	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { 'x-api-key': '={{$credentials.apiKey.trim()}}', 'x-member-email': '={{$credentials.email.trim()}}' } },
	};
	test: ICredentialTestRequest = { request: { baseURL, url: '/public/labels', method: 'GET', disableFollowRedirect: true } };
}
