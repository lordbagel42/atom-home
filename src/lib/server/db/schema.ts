import {
	index,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
	uniqueIndex
} from 'drizzle-orm/sqlite-core';
import type { AutomationSpec, Widget } from '#lib/model.js';
import type { Op } from '#lib/server/ops.js';

const createdAt = () =>
	integer('created_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date());

/** One household, backed by one Atom team and the token its owner approved. */
export const homes = sqliteTable('homes', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	atomTeamId: integer('atom_team_id').notNull().unique(),
	name: text('name').notNull(),
	atomToken: text('atom_token').notNull(),
	latitude: real('latitude'),
	longitude: real('longitude'),
	timezone: text('timezone').notNull().default('UTC'),
	createdAt: createdAt()
});

export const sessions = sqliteTable('sessions', {
	id: text('id').primaryKey(),
	homeId: integer('home_id')
		.notNull()
		.references(() => homes.id, { onDelete: 'cascade' }),
	expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull()
});

/** The client this app registered with Atom's OAuth server, one per redirect address. */
export const oauthClients = sqliteTable('oauth_clients', {
	redirectUri: text('redirect_uri').primaryKey(),
	clientId: text('client_id').notNull()
});

export const rooms = sqliteTable('rooms', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	homeId: integer('home_id')
		.notNull()
		.references(() => homes.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	position: integer('position').notNull().default(0)
});

/** What this app adds to an Atom device: its room and a friendlier name. */
export const devicePrefs = sqliteTable(
	'device_prefs',
	{
		homeId: integer('home_id')
			.notNull()
			.references(() => homes.id, { onDelete: 'cascade' }),
		deviceId: integer('device_id').notNull(),
		roomId: integer('room_id').references(() => rooms.id, { onDelete: 'set null' }),
		label: text('label')
	},
	(t) => [primaryKey({ columns: [t.homeId, t.deviceId] })]
);

/** Devices announcing the same components share a template and its dashboard. */
export const templates = sqliteTable(
	'templates',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		homeId: integer('home_id')
			.notNull()
			.references(() => homes.id, { onDelete: 'cascade' }),
		key: text('key').notNull(),
		name: text('name').notNull(),
		widgets: text('widgets', { mode: 'json' }).$type<Widget[]>().notNull()
	},
	(t) => [uniqueIndex('templates_home_key').on(t.homeId, t.key)]
);

export const automations = sqliteTable('automations', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	homeId: integer('home_id')
		.notNull()
		.references(() => homes.id, { onDelete: 'cascade' }),
	name: text('name').notNull(),
	enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
	spec: text('spec', { mode: 'json' }).$type<AutomationSpec>().notNull(),
	createdAt: createdAt()
});

export const automationRuns = sqliteTable(
	'automation_runs',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		automationId: integer('automation_id')
			.notNull()
			.references(() => automations.id, { onDelete: 'cascade' }),
		homeId: integer('home_id').notNull(),
		trigger: text('trigger').notNull(),
		status: text('status', { enum: ['ok', 'failed'] }).notNull(),
		detail: text('detail', { mode: 'json' }).$type<string[]>().notNull(),
		createdAt: createdAt()
	},
	(t) => [index('automation_runs_home').on(t.homeId, t.createdAt)]
);

export const notifications = sqliteTable('notifications', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	homeId: integer('home_id')
		.notNull()
		.references(() => homes.id, { onDelete: 'cascade' }),
	title: text('title').notNull(),
	body: text('body').notNull().default(''),
	read: integer('read', { mode: 'boolean' }).notNull().default(false),
	createdAt: createdAt()
});

/** Numeric and on/off values recorded from Atom's live stream, for charts longer than Atom keeps. */
export const readings = sqliteTable(
	'readings',
	{
		homeId: integer('home_id').notNull(),
		deviceId: integer('device_id').notNull(),
		key: text('key').notNull(),
		at: integer('at').notNull(),
		value: real('value').notNull()
	},
	(t) => [index('readings_series').on(t.homeId, t.deviceId, t.key, t.at)]
);

/** A batch of changes the assistant proposed, applied only when someone approves it. */
export const proposals = sqliteTable('proposals', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	homeId: integer('home_id')
		.notNull()
		.references(() => homes.id, { onDelete: 'cascade' }),
	summary: text('summary').notNull(),
	ops: text('ops', { mode: 'json' }).$type<Op[]>().notNull(),
	status: text('status', { enum: ['pending', 'applied', 'discarded', 'failed'] })
		.notNull()
		.default('pending'),
	error: text('error'),
	createdAt: createdAt()
});

export const agentThreads = sqliteTable('agent_threads', {
	homeId: integer('home_id')
		.primaryKey()
		.references(() => homes.id, { onDelete: 'cascade' }),
	sessionId: text('session_id').notNull()
});
