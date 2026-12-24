import { timingSafeEqual } from 'node:crypto';
import { NodeConnectionTypes } from 'n8n-workflow';
import type { IDataObject, INodeExecutionData, INodeType, INodeTypeDescription, IWebhookFunctions, IWebhookResponseData } from 'n8n-workflow';
import { checkJson, object } from '../EazybeMcp/transport';

function authorized(header: unknown, secret: unknown): boolean {
	if (typeof secret !== 'string' || !/^[A-Za-z0-9._~+/=-]{32,512}$/.test(secret) ||
		typeof header !== 'string' || !/^Bearer /i.test(header)) return false;
	const given = Buffer.from(header.slice(7));
	const expected = Buffer.from(secret);
	return given.length === expected.length && timingSafeEqual(given, expected);
}

function events(body: IDataObject, filter: string, groups: boolean): INodeExecutionData[] {
	if (!object(body) || !Object.keys(body).length) throw new Error();
	const rows: INodeExecutionData[] = [];
	const seen = new Set<string>();
	let count = 0;
	for (const [chatId, batch] of Object.entries(body)) {
		if (!/^[A-Za-z0-9._:-]{1,160}@[A-Za-z0-9.-]{1,48}$/.test(chatId) || !Array.isArray(batch)) throw new Error();
		for (const entry of batch) {
			if (++count > 10000 || !object(entry) || (entry.Chatid != null && entry.Chatid !== chatId)) throw new Error();
			checkJson(entry);
			const call = entry.event === 'call_recording';
			const direction = String(entry.Direction ?? '').toUpperCase();
			const id = entry.MessageId ?? entry.callId;
			if (typeof id !== 'string' || !id.trim()) throw new Error();
			if (groups && !chatId.endsWith('@g.us')) continue;
			if (filter === 'calls' && !call) continue;
			if (filter === 'messages' && call) continue;
			if ((filter === 'incoming' || filter === 'outgoing') && (call || direction !== filter.toUpperCase())) continue;
			const event = call ? 'call_recording' : 'message';
			// Scope broadcast IDs by chat. A final transcript is a distinct delivery.
			const eventKey = JSON.stringify([event, chatId, id, entry.CreatedByUser, direction,
				call ? entry.transcriptionStatus : entry.Ack]);
			const fingerprint = JSON.stringify([eventKey, entry]);
			if (seen.has(fingerprint)) continue;
			seen.add(fingerprint);
			rows.push({ json: { event, chatId, eventKey, data: entry } });
		}
	}
	return rows;
}

export class EazybeTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Eazybe Trigger', name: 'eazybeTrigger', group: ['trigger'], version: 1,
		description: 'Receive authenticated Eazybe message batches and call recordings',
		defaults: { name: 'Eazybe Trigger' }, inputs: [], outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'eazybeWebhookApi', required: true }],
		webhooks: [{ name: 'default', httpMethod: 'POST', path: 'eazybe', responseMode: 'onReceived' }],
		properties: [
			{ displayName: 'Configure the production URL and dedicated token in Eazybe. Preserve existing webhook destinations.', name: 'setup', type: 'notice', default: '' },
			{ displayName: 'Trigger On', name: 'event', type: 'options', default: 'incoming', noDataExpression: true,
				options: [
					{ name: 'Incoming Message', value: 'incoming' },
					{ name: 'Outgoing Message', value: 'outgoing' },
					{ name: 'Any Message', value: 'messages' },
					{ name: 'Call Recording', value: 'calls' },
					{ name: 'All Events', value: 'all' },
				] },
			{ displayName: 'Groups Only', name: 'groupsOnly', type: 'boolean', default: false },
		],
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const headers = this.getHeaderData();
		const reject = (status: number) => {
			this.getResponseObject().status(status).json({ accepted: false });
			return { noWebhookResponse: true };
		};
		const { token } = await this.getCredentials('eazybeWebhookApi');
		if (!authorized(headers.authorization, token)) return reject(401);
		if (!/^application\/json(?:\s*;|$)/i.test(headers['content-type'] ?? '')) return reject(415);
		const filter = String(this.getNodeParameter('event'));
		if (!['all','messages','incoming','outgoing','calls'].includes(filter)) return reject(400);
		let rows;
		try {
			rows = events(this.getBodyData(), filter, this.getNodeParameter('groupsOnly') === true);
		} catch { return reject(400); }
		return { webhookResponse: { accepted: true }, ...(rows.length ? { workflowData: [rows] } : {}) };
	}
}
