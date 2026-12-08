import { error, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { finishSignIn, type PendingSignIn } from '#lib/server/atom.js';
import { signIn } from '#lib/server/auth.js';
import { db } from '#lib/server/db/index.js';
import { homes } from '#lib/server/db/schema.js';
import { reloadAutomations } from '#lib/server/engine.js';
import { restartHub } from '#lib/server/live.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, cookies }) => {
	const saved = cookies.get('atom_sign_in');
	cookies.delete('atom_sign_in', { path: '/auth' });
	if (url.searchParams.get('error')) redirect(303, '/login?denied=1');
	const pending = saved ? (JSON.parse(saved) as PendingSignIn) : null;
	const code = url.searchParams.get('code');
	if (!pending || !code || url.searchParams.get('state') !== pending.state)
		error(400, 'This sign-in expired. Try again.');

	const { token, team } = await finishSignIn(pending, code);
	const existing = await db.query.homes.findFirst({ where: eq(homes.atomTeamId, team.id) });
	const home = existing
		? (
				await db
					.update(homes)
					.set({ atomToken: token })
					.where(eq(homes.id, existing.id))
					.returning()
			)[0]
		: (
				await db
					.insert(homes)
					.values({ atomTeamId: team.id, name: team.name, atomToken: token })
					.returning()
			)[0];

	restartHub(home);
	await reloadAutomations(home.id);
	await signIn(cookies, home.id);
	redirect(303, '/');
};
