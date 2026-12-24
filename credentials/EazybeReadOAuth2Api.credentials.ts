import type { ICredentialType } from 'n8n-workflow';
import { oauthProperties } from './oauth';

export class EazybeReadOAuth2Api implements ICredentialType {
	name = 'eazybeReadOAuth2Api';
	extends = ['oAuth2Api'];
	dynamicClientRegistration = true;
	displayName = 'Eazybe OAuth2 (Read Only)';
	documentationUrl = 'https://github.com/EazybeCode/n8n-nodes-eazybe#oauth';
	properties = oauthProperties('business:read');
}
