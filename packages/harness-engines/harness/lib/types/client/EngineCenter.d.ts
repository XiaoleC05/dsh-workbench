/** Plugins-page tab: information and explicit diagnostics for the eleven engine catalog entries. */
import { type ReactNode } from 'react';
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { CheckRow, EngineActions } from '../preferences.ts';
import type { NS } from './locales.ts';
export interface EngineCenterInjected {
    /** Existing Harness actions request; the page only ever calls the `check` diagnostic through it. */
    readonly request?: NonNullable<EngineActions['request']> | undefined;
    /** Public Host panel navigation: open the existing Harness engine/model console. */
    readonly openConfig?: (() => void) | undefined;
}
export type EngineCenterProps = PropsRuntime<'plugins.tab'> & PropsLocale<typeof NS> & InjectFace<EngineCenterInjected>;
export type EngineCenterDetectionStatus = 'unchecked' | 'checking' | 'checked' | 'error' | 'cancelled' | 'missing';
export interface EngineCenterDetection {
    readonly status: EngineCenterDetectionStatus;
    readonly row?: CheckRow;
    readonly checkedAt?: number;
    readonly error?: string;
}
/** Render the engine list or one engine detail page from the public plugins.tab owner props. */
export declare function EngineCenter({ page, openPage, closePage, request, openConfig, t }: EngineCenterProps): ReactNode;
export default EngineCenter;
//# sourceMappingURL=EngineCenter.d.ts.map