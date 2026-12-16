/** Launch a fresh Session from a locked route without reusing the Session it leaves. */
import type { Context } from '@deepseek-ai/cordis';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
/**
 * Open a new Session in the current Workspace or directory.
 * A Session locked before its first turn still reads as blank to the Host, so the usual
 * New Session flow could reuse it and keep the lock. Minting without a sessionId avoids that.
 * @param ctx - client root context.
 * @param sessionId - Session whose new-Session entry was used.
 * @returns null on success, 'unsupported' without a workspace UI, or a failure description.
 */
export declare function launchNewSession(ctx: Context, sessionId: SessionId): Promise<string | null>;
//# sourceMappingURL=session-launch.d.ts.map