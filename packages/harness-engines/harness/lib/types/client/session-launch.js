/**
 * Open a new Session in the current Workspace or directory.
 * A Session locked before its first turn still reads as blank to the Host, so the usual
 * New Session flow could reuse it and keep the lock. Minting without a sessionId avoids that.
 * @param ctx - client root context.
 * @param sessionId - Session whose new-Session entry was used.
 * @returns null on success, 'unsupported' without a workspace UI, or a failure description.
 */
export async function launchNewSession(ctx, sessionId) {
    const workspace = ctx.get('uiWorkspace');
    if (workspace === undefined)
        return 'unsupported';
    try {
        const summary = ctx.sessions.list.getSnapshot().byId[sessionId];
        const workspaces = ctx.get('workspaces');
        const items = workspaces?.list?.getSnapshot().items ?? [];
        const workspaceId = items.find(item => item.sessionIds.includes(sessionId))?.workspaceId;
        const cwd = typeof summary?.cwd === 'string' && summary.cwd.length > 0 ? summary.cwd : undefined;
        const preset = summary?.projectionValues?.agentPreset;
        if (typeof workspace.openSession === 'function' && (workspaceId !== undefined || cwd !== undefined)) {
            const id = await ctx.sessions.create({
                ...(workspaceId === undefined ? { cwd: cwd } : { workspaceId: workspaceId }),
                ...(typeof preset === 'string' ? { agentPreset: preset } : {}),
            });
            workspace.openSession(id);
            return null;
        }
        if (typeof workspace.startSession !== 'function')
            return 'unsupported';
        workspace.startSession();
        return null;
    }
    catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
}
//# sourceMappingURL=session-launch.js.map