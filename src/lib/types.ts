import type { Component, Widget } from './model';

export interface DeviceView {
	id: number;
	name: string;
	label: string | null;
	roomId: number | null;
	online: boolean;
	components: Component[];
	variables: Record<string, unknown>;
}

export interface RoomView {
	id: number;
	name: string;
}

export interface TemplateView {
	key: string;
	widgets: Widget[];
}

export const displayName = (d: Pick<DeviceView, 'name' | 'label'>) => d.label || d.name;
