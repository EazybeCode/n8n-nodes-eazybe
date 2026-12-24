import type { ICredentialType } from 'n8n-workflow';
import { oauthProperties } from './oauth';

export class EazybeWriteOAuth2Api implements ICredentialType {
	name = 'eazybeWriteOAuth2Api';
	extends = ['oAuth2Api'];
	dynamicClientRegistration = true;
	displayName = 'Eazybe OAuth2 (Read and Write)';
	documentationUrl = 'https://github.com/EazybeCode/n8n-nodes-eazybe#oauth';
	properties = oauthProperties('business:read business:propose business:write');
}
