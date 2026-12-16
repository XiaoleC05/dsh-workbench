import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Stable composer-dock summary for the active route and external process state. */
import { useState } from 'react';
import { routeDetails } from "./route.js";
import { isProcessBusy } from "./processes.js";
import css from './DockStatus.module.css';
function LockIcon() {
    return (_jsxs("svg", { className: css.lock, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", strokeLinecap: "round", "aria-hidden": "true", children: [_jsx("rect", { x: "3.5", y: "7", width: "9", height: "6.5", rx: "1.6" }), _jsx("path", { d: "M5.5 7V5.1a2.5 2.5 0 0 1 5 0V7" })] }));
}
/**
 * Keep the active engine/model/effort and external process state readable below the composer.
 * Missing data holds a same-height placeholder; failed process reads keep and mark the last valid snapshot.
 * @param props - Session projections, process source, new-Session action, and locale.
 * @returns the dock item for root Sessions.
 */
export function DockStatus({ sessionId, useProjection, useSession, useSessions, useCatalog, useProcesses, newSession, retryProcesses, t, }) {
    const lock = useProjection('modelSelectionLock');
    const recorded = useProjection('modelSelection')?.next ?? null;
    const roster = useProjection('harnessEngines');
    const addressed = useSession(snapshot => snapshot.subagent !== null);
    const listed = useSessions(state => state.byId[sessionId]?.origin === 'subagent');
    const catalog = useCatalog(value => value);
    const processes = useProcesses(value => value);
    const [failure, setFailure] = useState();
    if (addressed || listed)
        return null;
    const locked = lock?.selection != null;
    const selection = lock?.selection ?? recorded ?? catalog?.default ?? null;
    const engines = catalog?.engines ?? roster?.engines ?? [];
    const details = routeDetails({ engines, selection, groups: catalog?.groups ?? [] });
    const engineName = details?.engine ?? selection?.provider;
    const modelName = details?.model ?? selection?.model;
    const effortName = details?.effort ?? t('engine.effortDefault');
    const loading = selection === null && catalog === null && roster === undefined && lock === undefined;
    const stateLabel = locked ? t('engine.locked') : selection !== null ? t('engine.selected') : t('engine.unselected');
    const routeAria = selection === null
        ? undefined
        : t('dock.routeAria', { engine: engineName ?? '', model: modelName ?? '', effort: effortName, state: stateLabel });
    const openNewSession = () => {
        void newSession().then((error) => { setFailure(error ?? undefined); }, (reason) => {
            setFailure(reason instanceof Error ? reason.message : String(reason));
        });
    };
    let processText = null;
    let processTone = 'neutral';
    let processTitle;
    if (processes.status === 'loading') {
        processText = t('dock.processLoading');
    }
    else if (processes.status === 'ready') {
        if (processes.engine === null) {
            processText = t('dock.processEmpty');
        }
        else {
            const busy = isProcessBusy(processes.engine);
            processText = t('dock.processLive', {
                engine: processes.engine.engine,
                state: busy ? t('dock.processBusy') : t('dock.processIdle'),
            });
            processTone = busy ? 'busy' : 'ok';
        }
    }
    else if (processes.status === 'error') {
        const engine = processes.engine;
        processText = engine === null
            ? t('dock.processError')
            : t('dock.processStale', {
                engine: engine.engine,
                state: isProcessBusy(engine) ? t('dock.processBusy') : t('dock.processIdle'),
            });
        processTone = 'error';
        processTitle = t('dock.processErrorTitle', { message: processes.error ?? '' });
    }
    const processDot = processTone === 'busy' ? css.dotBusy
        : processTone === 'ok' ? css.dotOk
            : processTone === 'error' ? css.dotError : css.dotNeutral;
    return (_jsxs("div", { className: css.root, "data-dock-state": locked ? 'locked' : 'selected', children: [loading ? (_jsxs("span", { className: css.placeholder, role: "status", "aria-label": t('dock.routeLoading'), children: [_jsx("span", { className: css.skeleton, "aria-hidden": "true" }), _jsx("span", { className: css.srOnly, children: t('dock.routeLoading') })] })) : selection === null ? (_jsx("span", { className: css.route, "data-engine-state": "unselected", children: t('dock.routeUnselected') })) : (_jsxs("span", { className: css.route, role: "group", "aria-label": routeAria, title: locked ? t('panel.locked') : t('engine.lockHint'), children: [_jsxs("span", { className: css.routeText, children: [engineName, " \u00B7 ", modelName, " \u00B7 ", effortName] }), locked ? (_jsxs("span", { className: css.locked, children: [_jsx(LockIcon, {}), t('engine.locked')] })) : (_jsx("span", { className: css.state, children: t('engine.selected') }))] })), locked && (_jsx("button", { type: "button", className: css.action, onClick: openNewSession, title: t('engine.newSessionHint'), children: t('engine.newSession') })), processText !== null && (_jsxs("span", { className: css.process, role: "status", "data-process-status": processes.status, title: processTitle, children: [processes.status === 'loading'
                        ? _jsx("span", { className: css.dotLoading, "aria-hidden": "true" })
                        : _jsx("span", { className: css.dot + ' ' + processDot, "aria-hidden": "true" }), _jsx("span", { className: css.processText, children: processText }), processes.status === 'error' && processes.retrying && (_jsx("span", { className: css.retrying, children: t('dock.processRetrying') })), processes.status === 'error' && !processes.retrying && (_jsx("button", { type: "button", className: css.retry, onClick: retryProcesses, children: t('dock.processRetry') }))] })), failure !== undefined && (_jsx("span", { className: css.error, role: "alert", children: t('error.newSession', { message: failure }) }))] }));
}
//# sourceMappingURL=DockStatus.js.map