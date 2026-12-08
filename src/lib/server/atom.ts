import { createHash, randomBytes } from 'node:crypto';
import { Atom, type AtomOptions } from '@atom/sdk';
import { eq } from 'drizzle-orm';
import { ATOM_API_URL, ATOM_URL } from '$app/env/private';
import { db } from './db';
import { oauthClients } from './db/schema';

/** Atom as this server reaches it; browsers are only ever sent to ATOM_URL. */
const API_URL = (ATOM_API_URL ?? ATOM_URL).replace(/\/$/, '');

export function atomClient(token: string, options: Partial<AtomOptions> = {}) {
	return new Atom({ baseUrl: API_URL, token, ...options });
}

const base64url = (bytes: Buffer) => bytes.toString('base64url');

/** Registers this app with Atom once per address it runs at, as RFC 7591 clients do. */
async function clientIdFor(redirectUri: string): Promise<string> {
	const known = await db.query.oauthClients.findFirst({
		where: eq(oauthClients.redirectUri, redirectUri)
	});
	if (known) return known.clientId;

	const res = await fetch(`${API_URL}/oauth/register`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ client_name: 'Atom Home', redirect_uris: [redirectUri] })
	});
	if (!res.ok)
		throw new Error(`Atom refused to register this app: ${res.status} ${await res.text()}`);
	const { client_id } = (await res.json()) as { client_id: string };
	await db.insert(oauthClients).values({ redirectUri, clientId: client_id }).onConflictDoNothing();
	return client_id;
}

export interface PendingSignIn {
	state: string;
	verifier: string;
	redirectUri: string;
}

export async function startSignIn(
	redirectUri: string
): Promise<{ url: string; pending: PendingSignIn }> {
	const clientId = await clientIdFor(redirectUri);
	const verifier = base64url(randomBytes(48));
	const state = base64url(randomBytes(16));
	const challenge = base64url(createHash('sha256').update(verifier).digest());

	const url = new URL(`${ATOM_URL}/oauth/authorize`);
	url.search = new URLSearchParams({
		response_type: 'code',
		client_id: clientId,
		redirect_uri: redirectUri,
		state,
		code_challenge: challenge,
		code_challenge_method: 'S256'
	}).toString();

	return { url: url.toString(), pending: { state, verifier, redirectUri } };
}

export async function finishSignIn(
	pending: PendingSignIn,
	code: string
): Promise<{ token: string; team: { id: number; name: string } }> {
	const clientId = await clientIdFor(pending.redirectUri);
	const res = await fetch(`${API_URL}/oauth/token`, {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			grant_type: 'authorization_code',
			code,
			redirect_uri: pending.redirectUri,
			client_id: clientId,
			code_verifier: pending.verifier
		})
	});
	if (!res.ok) throw new Error(`Atom refused the sign-in: ${await res.text()}`);
	const { access_token } = (await res.json()) as { access_token: string };

	const teamRes = await fetch(`${API_URL}/api/v1/team`, {
		headers: { authorization: `Bearer ${access_token}` }
	});
	if (!teamRes.ok) throw new Error(`Atom did not say which team this is: ${teamRes.status}`);
	const { team } = (await teamRes.json()) as { team: { id: number; name: string } };

	return { token: access_token, team };
}
