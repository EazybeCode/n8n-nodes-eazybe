import type { ICredentialType } from 'n8n-workflow';
import { devEndpoint, oauthProperties } from './oauth';

export class EazybeDevReadOAuth2Api implements ICredentialType {
	name = 'eazybeDevReadOAuth2Api';
	extends = ['oAuth2Api'];
	dynamicClientRegistration = true;
	displayName = 'Eazybe Dev OAuth2 (Read Only)';
	documentationUrl = 'https://github.com/EazybeCode/n8n-nodes-eazybe#oauth';
	properties = oauthProperties('business:read', devEndpoint);
}
