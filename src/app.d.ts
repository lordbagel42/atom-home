import type { Home } from '#lib/server/auth.js';

declare global {
	namespace App {
		interface Locals {
			home: Home | null;
		}
	}
}

export {};
