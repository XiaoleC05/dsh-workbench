/** Plugins-page tab: a read-only catalog of eleven engines with native page navigation. */
import { useState, type ReactNode } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type { HarnessKey, NS } from './locales.ts'
import css from './EngineCenter.module.css'
import {
  ENGINE_CENTER_CAPABILITIES, ENGINE_CENTER_ENTRIES, ENGINE_CENTER_FEATURES, ENGINE_CENTER_LIMITS,
  ENGINE_CENTER_SCENARIOS, engineCenterCopyKey, findEngineCenterEntry,
  type EngineCenterEntry, type EngineCenterIntegration,
} from './engine-center-data.ts'

export type EngineCenterProps = PropsRuntime<'plugins.tab'> & PropsLocale<typeof NS>

const INTEGRATION_LABEL: Record<EngineCenterIntegration, HarnessKey> = {
  native: 'center.badge.native',
  integrated: 'center.badge.integrated',
  catalog: 'center.badge.catalog',
}

function InstallGuidance({ entry, t }: { readonly entry: EngineCenterEntry; readonly t: EngineCenterProps['t'] }): ReactNode {
  const install = entry.install
  if (install.kind === 'builtin') return <p>{t('center.action.installBuiltin')}</p>
  if (install.kind === 'command') {
    return (
      <>
        <p>{t('center.action.installSafety')}</p>
        <p>{t('center.action.installCommand')}</p>
        <ul className={css.commandList}>
          {install.commands.map(command => <li key={command}><code>{command}</code></li>)}
        </ul>
        <p>{t('center.action.installNext')}</p>
      </>
    )
  }
  if (install.kind === 'manual') {
    return (
      <>
        <p>{t('center.action.installManual')}</p>
        <p>{t('center.action.installNext')}</p>
      </>
    )
  }
  return <p>{t('center.action.installUnavailable')}</p>
}

function EngineCenterActions({ entry, t }: { readonly entry: EngineCenterEntry; readonly t: EngineCenterProps['t'] }): ReactNode {
  const [installOpen, setInstallOpen] = useState(false)
  return (
    <section className={css.actions} aria-labelledby="harness-engine-center-actions">
      <h3 id="harness-engine-center-actions">{t('center.section.actions')}</h3>
      <p className={css.note}>{t('center.actions.note')}</p>
      <div className={css.actionGrid}>
        <article className={css.actionCard} data-action="browse">
          <h4>{t('center.action.browse')}</h4>
          <p>{t('center.action.browseHint')}</p>
          <span className={css.availableTag}>{t('center.action.available')}</span>
        </article>
        <article className={css.actionCard} data-action="install">
          <h4>{t('center.action.install')}</h4>
          <p>{t('center.action.installHint')}</p>
          <button
            type="button" className={css.button} aria-expanded={installOpen}
            aria-controls="harness-engine-center-install-guidance"
            onClick={() => { setInstallOpen(open => !open) }}
          >
            {installOpen ? t('center.action.installClose') : t('center.action.installOpen')}
          </button>
          {installOpen ? (
            <div id="harness-engine-center-install-guidance" className={css.installPanel} data-install-guidance="open">
              <InstallGuidance entry={entry} t={t} />
            </div>
          ) : null}
        </article>
        <article className={css.actionCard} data-action="configure">
          <h4>{t('center.action.configure')}</h4>
          <p id="harness-engine-center-configure-reason">{t('center.action.configureHint')}</p>
          <button type="button" className={css.button} disabled
            aria-describedby="harness-engine-center-configure-reason">{t('center.action.configure')}</button>
        </article>
        <article className={css.actionCard} data-action="detect">
          <h4>{t('center.action.detect')}</h4>
          <p id="harness-engine-center-detect-reason">{t('center.action.detectHint')}</p>
          <button type="button" className={css.button} disabled
            aria-describedby="harness-engine-center-detect-reason">{t('center.action.detect')}</button>
        </article>
        <article className={css.actionCard} data-action="test">
          <h4>{t('center.action.test')}</h4>
          <p id="harness-engine-center-test-reason">{t('center.action.testHint')}</p>
          <button type="button" className={css.button} disabled
            aria-describedby="harness-engine-center-test-reason">{t('center.action.test')}</button>
          <p className={css.footnote}>{t('center.action.testStates')}</p>
        </article>
      </div>
    </section>
  )
}

function EngineCenterDetail({ entry, closePage, t }: { readonly entry: EngineCenterEntry; readonly closePage: () => void; readonly t: EngineCenterProps['t'] }): ReactNode {
  return (
    <article className={css.page} data-engine-center="detail" data-engine-id={entry.id}>
      <button type="button" className={`${css.button} ${css.backButton}`} onClick={closePage}>{t('center.back')}</button>
      <header className={css.header}>
        <div className={css.titleRow}>
          <h2>{entry.name}</h2>
          <span className={css.badge} data-integration={entry.integration}>{t(INTEGRATION_LABEL[entry.integration])}</span>
          <span className={css.status} data-status="unchecked">{t('center.statusLabel')}: {t('center.status.unchecked')}</span>
        </div>
        <p className={css.lead}>{t(engineCenterCopyKey(entry.id, 'summary'))}</p>
        <p className={css.note}>{t('center.detailNote')}</p>
      </header>
      <section className={css.section} aria-labelledby="harness-engine-center-intro">
        <h3 id="harness-engine-center-intro">{t('center.section.intro')}</h3>
        <p>{t(engineCenterCopyKey(entry.id, 'intro'))}</p>
      </section>
      <div className={css.columns}>
        <section className={css.section} aria-labelledby="harness-engine-center-features">
          <h3 id="harness-engine-center-features">{t('center.section.features')}</h3>
          <ul className={css.bullets}>
            {ENGINE_CENTER_FEATURES.map(index => <li key={index}>{t(engineCenterCopyKey(entry.id, `feature.${index}`))}</li>)}
          </ul>
        </section>
        <section className={css.section} aria-labelledby="harness-engine-center-scenarios">
          <h3 id="harness-engine-center-scenarios">{t('center.section.scenarios')}</h3>
          <ul className={css.bullets}>
            {ENGINE_CENTER_SCENARIOS.map(index => <li key={index}>{t(engineCenterCopyKey(entry.id, `scenario.${index}`))}</li>)}
          </ul>
        </section>
      </div>
      <div className={css.columns}>
        <section className={css.section} aria-labelledby="harness-engine-center-capabilities">
          <h3 id="harness-engine-center-capabilities">{t('center.section.capabilities')}</h3>
          <ul className={css.bullets}>
            {ENGINE_CENTER_CAPABILITIES.map(index => <li key={index}>{t(engineCenterCopyKey(entry.id, `capability.${index}`))}</li>)}
          </ul>
        </section>
        <section className={css.section} aria-labelledby="harness-engine-center-limits">
          <h3 id="harness-engine-center-limits">{t('center.section.limits')}</h3>
          <ul className={css.bullets}>
            {ENGINE_CENTER_LIMITS.map(index => <li key={index}>{t(engineCenterCopyKey(entry.id, `limit.${index}`))}</li>)}
          </ul>
        </section>
      </div>
      <EngineCenterActions entry={entry} t={t} />
    </article>
  )
}

/** Render the engine list or one engine introduction from the public plugins.tab owner props. */
export function EngineCenter({ page, openPage, closePage, t }: EngineCenterProps): ReactNode {
  const selected = page === undefined ? undefined : findEngineCenterEntry(page)
  if (selected !== undefined) return <EngineCenterDetail entry={selected} closePage={closePage} t={t} />
  return (
    <div className={css.page} data-engine-center="list">
      <header className={css.header}>
        <div className={css.titleRow}>
          <h2>{t('center.title')}</h2>
          <span className={css.count}>{t('center.count', { n: ENGINE_CENTER_ENTRIES.length })}</span>
        </div>
        <p className={css.lead}>{t('center.subtitle')}</p>
        <div className={css.statusRow}>
          <span className={css.status} data-status="unchecked">{t('center.statusLabel')}: {t('center.status.unchecked')}</span>
          <span>{t('center.listHint')}</span>
        </div>
      </header>
      <ul className={css.grid} aria-label={t('center.listAria')}>
        {ENGINE_CENTER_ENTRIES.map(entry => (
          <li key={entry.id}>
            <button type="button" className={css.card} data-engine-id={entry.id}
              aria-label={t('center.openAria', { name: entry.name })} onClick={() => { openPage(entry.id) }}>
              <span className={css.cardHead}>
                <span className={css.engineName}>{entry.name}</span>
                <span className={css.badge} data-integration={entry.integration}>{t(INTEGRATION_LABEL[entry.integration])}</span>
              </span>
              <span className={css.cardSummary}>{t(engineCenterCopyKey(entry.id, 'summary'))}</span>
              <span className={css.cardMeta}>
                <span className={css.status} data-status="unchecked">{t('center.status.unchecked')}</span>
                <span className={css.openLink}>{t('center.open')}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className={css.footnote}>{t('center.listFootnote')}</p>
    </div>
  )
}

export default EngineCenter