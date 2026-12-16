// Slim persona facade: only user profile facts and style cards survive.

import { ConfluenceError } from './util.js'

const PANEL_AUTHOR = Object.freeze({ title: 'panel' })
const VALID_ACTIONS = new Set(['set', 'forget'])

function text(value) {
  return typeof value === 'string' ? value : ''
}

function firstError(results) {
  const failed = results.find(result => !result.ok)
  return failed ? failed.error : ''
}

export class PersonaFacade {
  constructor({ store, profile, style, logger, onChanged } = {}) {
    this.store = store
    this.profile = profile
    this.style = style
    this.logger = logger
    this.onChanged = typeof onChanged === 'function' ? onChanged : () => {}
    this.ready = null
    this.lastError = ''
  }

  ensureReady() {
    if (this.ready === null) {
      this.ready = Promise.resolve()
        .then(async () => {
          if (this.store && typeof this.store.init === 'function') await this.store.init()
          if (this.profile && typeof this.profile.attach === 'function') await this.profile.attach()
          if (this.style && typeof this.style.attach === 'function') await this.style.attach()
          this.lastError = ''
        })
        .catch((error) => {
          this.ready = null
          this.lastError = error instanceof Error ? error.message : String(error)
          throw new ConfluenceError('STORE_UNAVAILABLE', '画像与规则卡存储暂不可用。', { cause: error })
        })
    }
    return this.ready
  }

  async list() {
    await this.ensureReady()
    const profile = this.profile.list({})
    const styles = this.style.list({})
    const facts = []
    for (const section of profile.sections) {
      for (const fact of section.facts) facts.push({ ...fact, section: fact.section ?? section.id })
    }
    return {
      ok: true,
      revision: profile.revision,
      sections: profile.sections.map(section => ({ id: section.id, facts: section.facts.map(fact => ({ ...fact })) })),
      facts,
      styles: styles.styles.map(style => ({
        channel: style.channel,
        area: style.area,
        key: style.key,
        title: style.title,
        rule: style.rule,
        examples: Array.isArray(style.examples) ? style.examples : [],
        tags: Array.isArray(style.tags) ? style.tags : [],
        enabled: style.enabled !== false,
        priority: typeof style.priority === 'number' ? style.priority : 50,
      })),
      stats: {
        sections: profile.sections.length,
        facts: profile.count,
        styles: styles.count,
        activeStyles: styles.styles.filter(style => style.enabled !== false).length,
      },
      health: { ready: true, revision: profile.revision, error: '' },
    }
  }

  async writeProfile(input = {}) {
    await this.ensureReady()
    const action = text(input.action).toLowerCase()
    if (!VALID_ACTIONS.has(action)) throw new ConfluenceError('BAD_ARGUMENT', `unknown profile action "${action}".`)
    if (action === 'set') {
      await this.profile.setFacts({
        facts: [{
          section: input.section,
          key: input.key,
          value: input.value,
          ...(input.confidence !== undefined ? { confidence: input.confidence } : {}),
        }],
        source: 'user',
        author: PANEL_AUTHOR,
      })
    } else {
      await this.profile.forget({ section: input.section, key: input.key, author: PANEL_AUTHOR })
    }
    this.onChanged(action, 'profile')
    return { action, section: text(input.section), key: text(input.key), revision: this.profile.revision }
  }

  async writeStyle(input = {}) {
    await this.ensureReady()
    const action = text(input.action).toLowerCase()
    const channel = text(input.channel)
    const key = text(input.key)
    let result
    if (action === 'set') {
      result = await this.style.set({
        channel,
        area: input.area,
        key,
        title: input.title,
        rule: input.rule,
        examples: input.examples,
        tags: input.tags,
        priority: input.priority,
        enabled: input.enabled !== false,
        author: PANEL_AUTHOR,
      })
    } else if (action === 'remove') {
      result = await this.style.disable({ channel, key, author: PANEL_AUTHOR })
    } else if (action === 'enable' || action === 'disable') {
      const existing = this.style.list({ channel }).styles.find(style => style.key === key)
      if (existing === undefined) throw new ConfluenceError('NOT_FOUND', `style not found: ${channel}/${key}`)
      result = await this.style.set({ ...existing, enabled: action === 'enable', author: PANEL_AUTHOR })
    } else {
      throw new ConfluenceError('BAD_ARGUMENT', `unknown style action "${action}".`)
    }
    this.onChanged(action, 'style')
    return { action, channel: result.channel, key: result.key, revision: this.style.list({}).revision }
  }

  async batchProfileForget(items = []) {
    const results = []
    for (const item of Array.isArray(items) ? items : []) {
      try {
        await this.writeProfile({ action: 'forget', section: item?.section, key: item?.key })
        results.push({ ok: true, section: text(item?.section), key: text(item?.key) })
      } catch (error) {
        results.push({ ok: false, section: text(item?.section), key: text(item?.key), error: error instanceof Error ? error.message : String(error) })
      }
    }
    const deleted = results.filter(result => result.ok).length
    return { action: 'batch-forget', deleted, failed: results.length - deleted, results, error: firstError(results) }
  }

  async batchStyle(action, items = []) {
    if (action !== 'remove' && action !== 'enable' && action !== 'disable') {
      throw new ConfluenceError('BAD_ARGUMENT', `unknown batch style action "${text(action)}".`)
    }
    const results = []
    for (const item of Array.isArray(items) ? items : []) {
      try {
        await this.writeStyle({ action, channel: item?.channel, key: item?.key })
        results.push({ ok: true, channel: text(item?.channel), key: text(item?.key) })
      } catch (error) {
        results.push({ ok: false, channel: text(item?.channel), key: text(item?.key), error: error instanceof Error ? error.message : String(error) })
      }
    }
    const updated = results.filter(result => result.ok).length
    return { action: 'batch-' + action, updated, failed: results.length - updated, results, error: firstError(results) }
  }

  profileRender() {
    try {
      return typeof this.profile.render === 'function' ? this.profile.render() : ''
    } catch {
      return ''
    }
  }

  styleRender() {
    try {
      return typeof this.style.renderBlock === 'function' ? this.style.renderBlock() : ''
    } catch {
      return ''
    }
  }
}
