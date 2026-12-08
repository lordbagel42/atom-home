import { redirect } from '@sveltejs/kit';
import { signOut } from '#lib/server/auth.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ cookies }) => {
	await signOut(cookies);
	redirect(303, '/login');
};
