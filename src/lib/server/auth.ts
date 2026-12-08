import { createHash, randomBytes } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from './db';
import { homes, sessions } from './db/schema';

const COOKIE = 'home_session';
const LIFETIME_MS = 90 * 24 * 60 * 60 * 1000;

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function signIn(cookies: Cookies, homeId: number) {
	const token = randomBytes(32).toString('base64url');
	const expiresAt = new Date(Date.now() + LIFETIME_MS);
	await db.insert(sessions).values({ id: hash(token), homeId, expiresAt });
	cookies.set(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'lax', expires: expiresAt });
}

export async function signOut(cookies: Cookies) {
	const token = cookies.get(COOKIE);
	if (token) await db.delete(sessions).where(eq(sessions.id, hash(token)));
	cookies.delete(COOKIE, { path: '/' });
}

export async function currentHome(cookies: Cookies) {
	const token = cookies.get(COOKIE);
	if (!token) return null;
	const row = await db
		.select({ home: homes, expiresAt: sessions.expiresAt })
		.from(sessions)
		.innerJoin(homes, eq(homes.id, sessions.homeId))
		.where(eq(sessions.id, hash(token)))
		.get();
	if (!row || row.expiresAt.getTime() < Date.now()) return null;
	return row.home;
}

export type Home = typeof homes.$inferSelect;
