import type { INodeProperties } from 'n8n-workflow';

export const endpoint = 'https://app.eazybe.com/api/wa-agent/business-mcp';

export function oauthProperties(scope: string): INodeProperties[] {
	// n8n owns discovery, public client registration, S256 PKCE and rotating refresh tokens.
	return [
		{ displayName: 'Dynamic Registration', name: 'useDynamicClientRegistration', type: 'hidden', default: true },
		{ displayName: 'Server URL', name: 'serverUrl', type: 'hidden', default: endpoint },
		{ displayName: 'Resource URL', name: 'resourceUrl', type: 'hidden', default: endpoint },
		{ displayName: 'Grant Type', name: 'grantType', type: 'hidden', default: 'pkce' },
		{ displayName: 'Scope', name: 'scope', type: 'hidden', default: scope },
		{ displayName: 'Authentication', name: 'authentication', type: 'hidden', default: 'body' },
		{ displayName: 'Ignore SSL Issues', name: 'ignoreSSLIssues', type: 'hidden', default: false },
	];
}
