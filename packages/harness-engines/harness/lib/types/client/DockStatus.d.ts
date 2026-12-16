/** Stable composer-dock summary for the active route and external process state. */
import { type ReactNode } from 'react';
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store';
import type { ModelCatalogSnapshot } from './route.ts';
import { type ProcessSnapshot } from './processes.ts';
import type { NS } from './locales.ts';
export interface DockStatusInjected {
    hooks: {
        catalog: ObservableSnapshot<ModelCatalogSnapshot | null>;
        processes: ObservableSnapshot<ProcessSnapshot>;
    };
    /** Open a fresh Session in the current workspace. Null means success; otherwise the string is the failure. */
    newSession: () => Promise<string | null>;
    /** Retry the external process status and renew its bounded retry budget. */
    retryProcesses: () => void;
}
export type DockStatusProps = PropsRuntime<'conversation.composer.dock'> & PropsLocale<typeof NS> & InjectFace<DockStatusInjected>;
/**
 * Keep the active engine/model/effort and external process state readable below the composer.
 * Missing data holds a same-height placeholder; failed process reads keep and mark the last valid snapshot.
 * @param props - Session projections, process source, new-Session action, and locale.
 * @returns the dock item for root Sessions.
 */
export declare function DockStatus({ sessionId, useProjection, useSession, useSessions, useCatalog, useProcesses, newSession, retryProcesses, t, }: DockStatusProps): ReactNode;
//# sourceMappingURL=DockStatus.d.ts.map