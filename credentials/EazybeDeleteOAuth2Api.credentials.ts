import type { ICredentialType } from 'n8n-workflow';
import { oauthProperties } from './oauth';

export class EazybeDeleteOAuth2Api implements ICredentialType {
	name = 'eazybeDeleteOAuth2Api';
	extends = ['oAuth2Api'];
	dynamicClientRegistration = true;
	displayName = 'Eazybe OAuth2 (Read, Write and Delete)';
	documentationUrl = 'https://github.com/EazybeCode/n8n-nodes-eazybe#oauth';
	properties = oauthProperties('business:read business:propose business:write business:delete');
}
