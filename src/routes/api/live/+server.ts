import { hubFor } from '#lib/server/live.js';
import type { RequestHandler } from './$types';

/** Streams the home's device changes, notifications, and automation runs as server-sent events. */
export const GET: RequestHandler = ({ locals, request }) => {
	const hub = hubFor(locals.home!);
	const encoder = new TextEncoder();
	let stop = () => {};

	const body = new ReadableStream<Uint8Array>({
		start(controller) {
			const send = (data: unknown) =>
				controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
			const unsubscribe = hub.subscribe(send);
			const ping = setInterval(() => controller.enqueue(encoder.encode(': ping\n\n')), 25_000);
			stop = () => {
				unsubscribe();
				clearInterval(ping);
			};
			request.signal.addEventListener('abort', () => {
				stop();
				try {
					controller.close();
				} catch {
					// already closed
				}
			});
		},
		cancel() {
			stop();
		}
	});

	return new Response(body, {
		headers: {
			'content-type': 'text/event-stream',
			'cache-control': 'no-store',
			'x-accel-buffering': 'no'
		}
	});
};
