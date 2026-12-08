import { redirect } from '@sveltejs/kit';
import { startSignIn } from '#lib/server/atom.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, cookies, request }) => {
	// Behind a TLS-terminating proxy the request arrives over http; Atom only returns to https addresses.
	const proto =
		request.headers.get('x-forwarded-proto')?.split(',')[0] ?? url.protocol.slice(0, -1);
	const { url: authorize, pending } = await startSignIn(`${proto}://${url.host}/auth/callback`);
	cookies.set('atom_sign_in', JSON.stringify(pending), {
		path: '/auth',
		httpOnly: true,
		sameSite: 'lax',
		maxAge: 600
	});
	redirect(303, authorize, { external: true });
};
