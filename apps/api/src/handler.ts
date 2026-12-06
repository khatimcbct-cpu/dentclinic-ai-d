import type { IncomingMessage, ServerResponse } from 'node:http';
import { prepareApi } from './start.js';

export type RequestHandler = (req: IncomingMessage, res: ServerResponse) => void;

/**
 * The API as a plain Node request handler, without its own port. Used by the single cPanel
 * application (cpanel/app/app.cjs), which sends /api/* here and everything else to Next.js, so
 * that the hosting's URL routing is not involved. Lifecycle hooks (setup token, messaging worker)
 * run as with app.listen().
 */
export async function createApiHandler(): Promise<RequestHandler> {
  const { app } = await prepareApi();
  await app.init();
  return app.getHttpAdapter().getInstance() as RequestHandler;
}
