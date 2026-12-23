import { defineEnvVars } from '@sveltejs/kit/env';

const optional = (value: string | undefined) => value || undefined;

// In production, everything the app writes must live in this folder, which compose.yaml mounts.
const dataDir = process.env.AMP_DEPLOYMENT_DATA_DIRECTORY || 'data';

export const variables = defineEnvVars({
	DATABASE_URL: {
		description:
			'The database connection string. Defaults to home.db in the deployment data folder, or in data/.',
		schema: (value: string | undefined) => value || `file:${dataDir}/home.db`
	},
	ATOM_URL: {
		description: 'The Atom server this app builds on.',
		schema: (value: string | undefined) => (value || 'https://atom.raygen.dev').replace(/\/$/, '')
	},
	ATOM_API_URL: {
		description:
			'Where this server reaches Atom, when that differs from the address browsers use, such as a private network address.',
		schema: optional
	},
	AI_GATEWAY_API_KEY: {
		description: 'AI Gateway key for the assistant. Without it the assistant is off.',
		schema: optional
	},
	AGENT_BASE_URL: {
		description:
			'An OpenAI Chat Completions server to use instead of AI Gateway, such as OpenRouter or a local model.',
		schema: optional
	},
	AGENT_API_KEY: { description: 'The key for AGENT_BASE_URL, if it needs one.', schema: optional },
	AGENT_MODEL: {
		description: 'AI Gateway model the assistant uses.',
		schema: (value: string | undefined) => value || 'anthropic/claude-sonnet-5.5'
	},
	AGENT_SESSIONS_DIR: {
		description: 'Where the assistant keeps its conversations.',
		schema: (value: string | undefined) => value || `${dataDir}/agent-sessions`
	}
});
