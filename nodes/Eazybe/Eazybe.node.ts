import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import type { IExecuteFunctions, INodeExecutionData, INodeType, INodeTypeDescription, IDataObject } from 'n8n-workflow';
import { baseURL } from '../../credentials/EazybeApi.credentials';

export class Eazybe implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Eazybe', name: 'eazybe', group: ['transform'], version: 1,
		description: 'Read Eazybe workspace members and WhatsApp labels',
		defaults: { name: 'Eazybe' },
		inputs: [NodeConnectionTypes.Main], outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'eazybeApi', required: true }],
		properties: [
			{ displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true,
				options: [
					{ name: 'Get Labels', value: 'labels', action: 'Get labels' },
					{ name: 'Get Labels for Chat', value: 'chat', action: 'Get labels for a chat' },
					{ name: 'Get Members', value: 'members', action: 'Get workspace members' },
				], default: 'labels' },
			{ displayName: 'Chat ID', name: 'chatId', type: 'string', default: '', required: true,
				displayOptions: { show: { operation: ['chat'] } },
				description: 'Full WhatsApp chat ID including @c.us, @g.us or @lid' },
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const output: INodeExecutionData[] = [];
		for (let i = 0; i < this.getInputData().length; i++) {
			try {
				const op = this.getNodeParameter('operation', i);
				let path: string;
				const qs: IDataObject = {};
				if (op === 'members') path = '/organizations/public/members';
				else if (op === 'labels') path = '/public/labels';
				else if (op === 'chat') {
					path = '/public/labels/chatids/association';
					const id = String(this.getNodeParameter('chatId', i)).trim();
					if (!/^(?:\d+@(?:c\.us|lid)|\d+(?:-\d+)?@g\.us)$/.test(id)) {
						throw new NodeOperationError(this.getNode(), 'Enter a valid WhatsApp chat ID', { itemIndex: i });
					}
					qs.chatId = id;
				} else throw new NodeOperationError(this.getNode(), 'Unknown operation', { itemIndex: i });
				const response = await this.helpers.httpRequestWithAuthentication.call(this, 'eazybeApi', {
					method: 'GET', url: baseURL + path, qs, json: true, timeout: 20000, disableFollowRedirect: true,
				});
				if (!response || typeof response !== 'object' || response.status === false || response.success === false) {
					throw new NodeOperationError(this.getNode(), 'Eazybe did not return a successful result', { itemIndex: i });
				}
				const rows = Array.isArray(response) ? response : Array.isArray(response.data) ? response.data : [response];
				for (const row of rows) {
					output.push({ json: row && typeof row === 'object' && !Array.isArray(row) ? row : { value: row }, pairedItem: { item: i } });
				}
			} catch (err) {
				const status = (err as { httpCode?: string })?.httpCode;
				const message = err instanceof NodeOperationError ? err.message :
					'Eazybe request failed' + (status && /^\d{3}$/.test(status) ? ' (HTTP ' + status + ')' : '') + '. Check credentials and workspace access.';
				if (!this.continueOnFail()) throw new NodeOperationError(this.getNode(), message, { itemIndex: i });
				output.push({ json: { error: message }, pairedItem: { item: i } });
			}
		}
		return [output];
	}
}
