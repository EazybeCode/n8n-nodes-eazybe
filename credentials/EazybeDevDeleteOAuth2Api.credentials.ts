import type { ICredentialType } from 'n8n-workflow';
import { devEndpoint, oauthProperties } from './oauth';

export class EazybeDevDeleteOAuth2Api implements ICredentialType {
	name = 'eazybeDevDeleteOAuth2Api';
	extends = ['oAuth2Api'];
	dynamicClientRegistration = true;
	displayName = 'Eazybe Dev OAuth2 (Read, Write and Delete)';
	documentationUrl = 'https://github.com/EazybeCode/n8n-nodes-eazybe#oauth';
	properties = oauthProperties('business:read business:propose business:write business:delete', devEndpoint);
}
