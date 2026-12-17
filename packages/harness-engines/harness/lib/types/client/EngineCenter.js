import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/** Plugins-page tab: information and explicit diagnostics for the eleven engine catalog entries. */
import { useEffect, useRef, useState } from 'react';
import { formatClock } from "./console-state.js";
import css from './EngineCenter.module.css';
import { ENGINE_CENTER_CAPABILITIES, ENGINE_CENTER_ENTRIES, ENGINE_CENTER_FEATURES, ENGINE_CENTER_LIMITS, ENGINE_CENTER_SCENARIOS, engineCenterCopyKey, findEngineCenterEntry, isEngineCenterDetectable, isEngineCenterRegistered, } from "./engine-center-data.js";
const UNCHECKED = { status: 'unchecked' };
const STATUS_LABEL = {
    unchecked: 'center.status.unchecked',
    checking: 'center.status.checking',
    checked: 'center.status.checked',
    error: 'center.status.error',
    cancelled: 'center.status.cancelled',
    missing: 'center.status.missing',
};
const INTEGRATION_LABEL = {
    native: 'center.badge.native',
    integrated: 'center.badge.integrated',
    catalog: 'center.badge.catalog',
};
function errorMessage(reason) {
    if (reason instanceof Error && reason.message !== '')
        return reason.message;
    if (typeof reason === 'string' && reason !== '')
        return reason;
    return 'unknown';
}
function asCheckRow(value) {
    if (typeof value !== 'object' || value === null)
        return undefined;
    const text = (key) => {
        const field = Reflect.get(value, key);
        return typeof field === 'string' ? field : undefined;
    };
    const name = text('name');
    const installed = text('installed');
    const auth = text('auth');
    const network = text('network');
    const models = text('models');
    if (name === undefined || installed === undefined || auth === undefined || network === undefined || models === undefined)
        return undefined;
    return { name, installed, auth, network, models };
}
function findCheckRow(entry, result) {
    if (entry.checkName === undefined)
        return undefined;
    for (const candidate of result) {
        const row = asCheckRow(candidate);
        if (row?.name === entry.checkName)
            return row;
    }
    return undefined;
}
function DetectionResult({ detection, t }) {
    const time = detection.checkedAt === undefined ? null : (_jsx("p", { className: css.footnote, "data-checked-at": detection.checkedAt, children: t('center.detect.checkedAt', { time: formatClock(detection.checkedAt) }) }));
    if (detection.status === 'unchecked')
        return _jsx("p", { className: css.footnote, children: t('center.detect.notRun') });
    if (detection.status === 'checking') {
        return _jsx("p", { className: css.footnote, role: "status", "aria-busy": "true", children: t('center.detect.checking') });
    }
    if (detection.status === 'checked') {
        const row = detection.row;
        if (row === undefined)
            return null;
        const fields = [
            ['installed', t('console.health.field.installed'), row.installed],
            ['auth', t('console.health.field.auth'), row.auth],
            ['network', t('console.health.field.network'), row.network],
            ['models', t('console.health.field.models'), row.models],
        ];
        return (_jsxs(_Fragment, { children: [_jsx("dl", { className: css.checkList, children: fields.map(([field, label, value]) => (_jsxs("div", { className: css.checkRow, "data-check-row": field, children: [_jsx("dt", { children: label }), _jsx("dd", { children: value })] }, field))) }), time] }));
    }
    if (detection.status === 'error') {
        return (_jsxs(_Fragment, { children: [_jsx("p", { className: css.error, role: "alert", children: t('center.detect.error', { message: detection.error ?? 'unknown' }) }), time] }));
    }
    if (detection.status === 'cancelled') {
        return (_jsxs(_Fragment, { children: [_jsx("p", { className: css.footnote, role: "status", children: t('center.detect.cancelled') }), time] }));
    }
    return (_jsxs(_Fragment, { children: [_jsx("p", { className: css.footnote, role: "status", children: t('center.detect.missing') }), time] }));
}
function InstallGuidance({ entry, t }) {
    const install = entry.install;
    if (install.kind === 'builtin')
        return _jsx("p", { children: t('center.action.installBuiltin') });
    if (install.kind === 'command') {
        return (_jsxs(_Fragment, { children: [_jsx("p", { children: t('center.action.installSafety') }), _jsx("p", { children: t('center.action.installCommand') }), _jsx("ul", { className: css.commandList, children: install.commands.map(command => _jsx("li", { children: _jsx("code", { children: command }) }, command)) }), _jsx("p", { children: t('center.action.installNext') })] }));
    }
    if (install.kind === 'manual') {
        return (_jsxs(_Fragment, { children: [_jsx("p", { children: t('center.action.installManual') }), _jsx("p", { children: t('center.action.installNext') })] }));
    }
    return _jsx("p", { children: t('center.action.installUnavailable') });
}
function EngineCenterActions({ entry, detection, requestAvailable, onCheck, onCancel, onConfigure, t }) {
    const [installOpen, setInstallOpen] = useState(false);
    const detectable = isEngineCenterDetectable(entry);
    const configureAction = isEngineCenterRegistered(entry) ? onConfigure : undefined;
    const detectionHint = !detectable
        ? 'center.detect.catalog'
        : requestAvailable ? 'center.action.detectHint' : 'center.detect.unsupported';
    const configureHint = !isEngineCenterRegistered(entry)
        ? 'center.action.configureCatalog'
        : configureAction === undefined ? 'center.action.configureUnsupported' : 'center.action.configureHint';
    return (_jsxs("section", { className: css.actions, "aria-labelledby": "harness-engine-center-actions", children: [_jsx("h3", { id: "harness-engine-center-actions", children: t('center.section.actions') }), _jsx("p", { className: css.note, children: t('center.actions.note') }), _jsxs("div", { className: css.actionGrid, children: [_jsxs("article", { className: css.actionCard, "data-action": "browse", children: [_jsx("h4", { children: t('center.action.browse') }), _jsx("p", { children: t('center.action.browseHint') }), _jsx("span", { className: css.availableTag, children: t('center.action.available') })] }), _jsxs("article", { className: css.actionCard, "data-action": "install", children: [_jsx("h4", { children: t('center.action.install') }), _jsx("p", { children: t('center.action.installHint') }), _jsx("button", { type: "button", className: css.button, "aria-expanded": installOpen, "aria-controls": "harness-engine-center-install-guidance", onClick: () => { setInstallOpen(open => !open); }, children: installOpen ? t('center.action.installClose') : t('center.action.installOpen') }), installOpen ? (_jsx("div", { id: "harness-engine-center-install-guidance", className: css.installPanel, "data-install-guidance": "open", children: _jsx(InstallGuidance, { entry: entry, t: t }) })) : null] }), _jsxs("article", { className: css.actionCard, "data-action": "configure", children: [_jsx("h4", { children: t('center.action.configure') }), _jsx("p", { id: "harness-engine-center-configure-reason", children: t(configureHint) }), configureAction === undefined ? (_jsx("button", { type: "button", className: css.button, disabled: true, "aria-describedby": "harness-engine-center-configure-reason", children: t('center.action.configure') })) : (_jsx("button", { type: "button", className: css.button, onClick: configureAction, children: t('center.action.configure') }))] }), _jsxs("article", { className: css.actionCard, "data-action": "detect", children: [_jsx("h4", { children: t('center.action.detect') }), _jsx("p", { id: "harness-engine-center-detect-reason", children: t(detectionHint) }), detectable && requestAvailable ? (detection.status === 'checking' ? (_jsx("button", { type: "button", className: css.button, onClick: onCancel, children: t('center.detect.cancel') })) : (_jsx("button", { type: "button", className: css.button, onClick: onCheck, children: t('center.action.detect') }))) : (_jsx("button", { type: "button", className: css.button, disabled: true, "aria-describedby": "harness-engine-center-detect-reason", children: t('center.action.detect') })), detectable && requestAvailable ? _jsx(DetectionResult, { detection: detection, t: t }) : null] }), _jsxs("article", { className: css.actionCard, "data-action": "test", children: [_jsx("h4", { children: t('center.action.test') }), _jsx("p", { id: "harness-engine-center-test-reason", children: t('center.action.testHint') }), _jsx("button", { type: "button", className: css.button, disabled: true, "aria-describedby": "harness-engine-center-test-reason", children: t('center.action.test') }), _jsx("p", { className: css.footnote, children: t('center.action.testStates') })] })] })] }));
}
function EngineCenterDetail({ entry, closePage, detection, requestAvailable, onCheck, onCancel, onConfigure, t }) {
    return (_jsxs("article", { className: css.page, "data-engine-center": "detail", "data-engine-id": entry.id, children: [_jsx("button", { type: "button", className: `${css.button} ${css.backButton}`, onClick: closePage, children: t('center.back') }), _jsxs("header", { className: css.header, children: [_jsxs("div", { className: css.titleRow, children: [_jsx("h2", { children: entry.name }), _jsx("span", { className: css.badge, "data-integration": entry.integration, children: t(INTEGRATION_LABEL[entry.integration]) }), _jsxs("span", { className: css.status, "data-status": detection.status, children: [t('center.statusLabel'), ": ", t(STATUS_LABEL[detection.status])] })] }), _jsx("p", { className: css.lead, children: t(engineCenterCopyKey(entry.id, 'summary')) }), _jsx("p", { className: css.note, children: t('center.detailNote') })] }), _jsxs("section", { className: css.section, "aria-labelledby": "harness-engine-center-intro", children: [_jsx("h3", { id: "harness-engine-center-intro", children: t('center.section.intro') }), _jsx("p", { children: t(engineCenterCopyKey(entry.id, 'intro')) })] }), _jsxs("div", { className: css.columns, children: [_jsxs("section", { className: css.section, "aria-labelledby": "harness-engine-center-features", children: [_jsx("h3", { id: "harness-engine-center-features", children: t('center.section.features') }), _jsx("ul", { className: css.bullets, children: ENGINE_CENTER_FEATURES.map(index => _jsx("li", { children: t(engineCenterCopyKey(entry.id, `feature.${index}`)) }, index)) })] }), _jsxs("section", { className: css.section, "aria-labelledby": "harness-engine-center-scenarios", children: [_jsx("h3", { id: "harness-engine-center-scenarios", children: t('center.section.scenarios') }), _jsx("ul", { className: css.bullets, children: ENGINE_CENTER_SCENARIOS.map(index => _jsx("li", { children: t(engineCenterCopyKey(entry.id, `scenario.${index}`)) }, index)) })] })] }), _jsxs("div", { className: css.columns, children: [_jsxs("section", { className: css.section, "aria-labelledby": "harness-engine-center-capabilities", children: [_jsx("h3", { id: "harness-engine-center-capabilities", children: t('center.section.capabilities') }), _jsx("ul", { className: css.bullets, children: ENGINE_CENTER_CAPABILITIES.map(index => _jsx("li", { children: t(engineCenterCopyKey(entry.id, `capability.${index}`)) }, index)) })] }), _jsxs("section", { className: css.section, "aria-labelledby": "harness-engine-center-limits", children: [_jsx("h3", { id: "harness-engine-center-limits", children: t('center.section.limits') }), _jsx("ul", { className: css.bullets, children: ENGINE_CENTER_LIMITS.map(index => _jsx("li", { children: t(engineCenterCopyKey(entry.id, `limit.${index}`)) }, index)) })] })] }), _jsx(EngineCenterActions, { entry: entry, detection: detection, requestAvailable: requestAvailable, onCheck: onCheck, onCancel: onCancel, onConfigure: onConfigure, t: t })] }));
}
/** Render the engine list or one engine detail page from the public plugins.tab owner props. */
export function EngineCenter({ page, openPage, closePage, request, openConfig, t }) {
    const [detections, setDetections] = useState({});
    const controllers = useRef(new Map());
    const mounted = useRef(true);
    useEffect(() => {
        mounted.current = true;
        const active = controllers.current;
        return () => {
            mounted.current = false;
            for (const controller of active.values())
                controller.abort();
            active.clear();
        };
    }, []);
    const detectionOf = (id) => detections[id] ?? UNCHECKED;
    const putDetection = (id, detection) => {
        setDetections(previous => ({ ...previous, [id]: detection }));
    };
    const runCheck = async (entry) => {
        if (request === undefined || !isEngineCenterDetectable(entry) || controllers.current.has(entry.id))
            return;
        const controller = new AbortController();
        controllers.current.set(entry.id, controller);
        putDetection(entry.id, { status: 'checking' });
        try {
            const result = await request('check', undefined, controller.signal);
            if (!mounted.current || controllers.current.get(entry.id) !== controller)
                return;
            controller.signal.throwIfAborted();
            if (!Array.isArray(result))
                throw new Error('invalid');
            const checkedAt = Date.now();
            const row = findCheckRow(entry, result);
            putDetection(entry.id, row === undefined ? { status: 'missing', checkedAt } : { status: 'checked', row, checkedAt });
        }
        catch (reason) {
            if (!mounted.current || controllers.current.get(entry.id) !== controller)
                return;
            controllers.current.delete(entry.id);
            putDetection(entry.id, controller.signal.aborted
                ? { status: 'cancelled', checkedAt: Date.now() }
                : { status: 'error', error: errorMessage(reason), checkedAt: Date.now() });
        }
        finally {
            if (controllers.current.get(entry.id) === controller)
                controllers.current.delete(entry.id);
        }
    };
    const cancelCheck = (entry) => {
        const controller = controllers.current.get(entry.id);
        if (controller === undefined)
            return;
        controllers.current.delete(entry.id);
        controller.abort();
        putDetection(entry.id, { status: 'cancelled', checkedAt: Date.now() });
    };
    const selected = page === undefined ? undefined : findEngineCenterEntry(page);
    if (selected !== undefined) {
        const openConfigAction = openConfig;
        const configure = isEngineCenterRegistered(selected) && openConfigAction !== undefined
            ? () => { closePage(); openConfigAction(); }
            : undefined;
        return (_jsx(EngineCenterDetail, { entry: selected, closePage: closePage, detection: detectionOf(selected.id), requestAvailable: request !== undefined, onCheck: () => { void runCheck(selected); }, onCancel: () => { cancelCheck(selected); }, onConfigure: configure, t: t }));
    }
    return (_jsxs("div", { className: css.page, "data-engine-center": "list", children: [_jsxs("header", { className: css.header, children: [_jsxs("div", { className: css.titleRow, children: [_jsx("h2", { children: t('center.title') }), _jsx("span", { className: css.count, children: t('center.count', { n: ENGINE_CENTER_ENTRIES.length }) })] }), _jsx("p", { className: css.lead, children: t('center.subtitle') }), _jsx("div", { className: css.statusRow, children: _jsx("span", { children: t('center.listHint') }) })] }), _jsx("ul", { className: css.grid, "aria-label": t('center.listAria'), children: ENGINE_CENTER_ENTRIES.map(entry => {
                    const detection = detectionOf(entry.id);
                    return (_jsx("li", { children: _jsxs("button", { type: "button", className: css.card, "data-engine-id": entry.id, "aria-label": t('center.openAria', { name: entry.name }), onClick: () => { openPage(entry.id); }, children: [_jsxs("span", { className: css.cardHead, children: [_jsx("span", { className: css.engineName, children: entry.name }), _jsx("span", { className: css.badge, "data-integration": entry.integration, children: t(INTEGRATION_LABEL[entry.integration]) })] }), _jsx("span", { className: css.cardSummary, children: t(engineCenterCopyKey(entry.id, 'summary')) }), _jsxs("span", { className: css.cardMeta, children: [_jsx("span", { className: css.status, "data-status": detection.status, children: t(STATUS_LABEL[detection.status]) }), _jsx("span", { className: css.openLink, children: t('center.open') })] })] }) }, entry.id));
                }) }), _jsx("p", { className: css.footnote, children: t('center.listFootnote') })] }));
}
export default EngineCenter;
//# sourceMappingURL=EngineCenter.js.map