/** Plugins-page tab: a read-only catalog of eleven engines with native page navigation. */
import { type ReactNode } from 'react';
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { NS } from './locales.ts';
export type EngineCenterProps = PropsRuntime<'plugins.tab'> & PropsLocale<typeof NS>;
/** Render the engine list or one engine introduction from the public plugins.tab owner props. */
export declare function EngineCenter({ page, openPage, closePage, t }: EngineCenterProps): ReactNode;
export default EngineCenter;
//# sourceMappingURL=EngineCenter.d.ts.map