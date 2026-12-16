window.__ModuleLoader__.load({
  id: 'dsh-workbench',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useCallback, useRef } = React;
    const NS = 'workbench';
    const PANEL_ID = 'workbench';
    const API = '/dsh-workbench/api';

    const STRINGS = {
      zh: {
        panelName: '自研插件工作台', title: '自研插件工作台', subtitle: '统一管理自研 DSH 插件的入口、版本、开关与更新。',
        check: '检查更新', updateAll: '更新全部', back: '返回对话', open: '打开', enabled: '已启用', disabled: '已停用',
        installed: '已安装', latest: '已是最新', needsUpdate: '需要更新', update: '一键更新', updating: '更新中…',
        checking: '正在检查并下载更新…', unknown: '尚未检查', notInstalled: '未安装', noRelease: '未找到发布版',
        downloadError: '下载失败', error: '检查失败', restart: '已更新，重启生效', refresh: '刷新状态',
        lastChecked: '上次检查', neverChecked: '本次运行尚未检查', installedCount: '已安装', updateCount: '待更新',
        note: '更新来自 GitHub Release；不保留旧版本，也不提供回退。', noItems: '没有受管插件。', working: '处理中…',
        openUnavailable: '先启用插件才能打开。', notInstalledHint: '请从 GitHub Release 或社区插件市场安装。',
        version: '版本', latestLabel: '最新', sourceDev: '开发链接', sourceRelease: '发布包', errorPrefix: '错误：',
        actionFailed: '操作失败：', toggleFailed: '切换失败：', updateDone: '更新完成。', updateSomeFailed: '部分插件更新失败。',
        install: '安装', installing: '安装中…', installDone: '安装完成。', installFailed: '安装失败：', readyInstall: '可安装',
      },
      en: {
        panelName: 'Workbench', title: 'Self-developed plugin workbench', subtitle: 'One place for entry buttons, versions, switches and updates.',
        check: 'Check updates', updateAll: 'Update all', back: 'Back to chat', open: 'Open', enabled: 'Enabled', disabled: 'Disabled',
        installed: 'Installed', latest: 'Up to date', needsUpdate: 'Update available', update: 'Update', updating: 'Updating…',
        checking: 'Checking and downloading updates…', unknown: 'Not checked', notInstalled: 'Not installed', noRelease: 'No release found',
        downloadError: 'Download failed', error: 'Check failed', restart: 'Updated; restart required', refresh: 'Refresh',
        lastChecked: 'Last checked', neverChecked: 'Not checked in this run', installedCount: 'Installed', updateCount: 'Updates',
        note: 'Updates come from GitHub Releases. Old versions are not kept and there is no rollback.', noItems: 'No managed plugins.', working: 'Working…',
        openUnavailable: 'Enable the plugin before opening.', notInstalledHint: 'Install it from GitHub Releases or the community market.',
        version: 'Version', latestLabel: 'Latest', sourceDev: 'Dev link', sourceRelease: 'Release package', errorPrefix: 'Error: ',
        actionFailed: 'Action failed: ', toggleFailed: 'Toggle failed: ', updateDone: 'Update complete.', updateSomeFailed: 'Some updates failed.',
        install: 'Install', installing: 'Installing…', installDone: 'Installed.', installFailed: 'Install failed: ', readyInstall: 'Ready to install',
      },
    };

    const S = {
      page: { height: '100%', overflowY: 'auto', boxSizing: 'border-box', padding: 'calc(var(--dsh-frame-top-clearance, 0px) + 26px) 28px 36px', background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)' },
      wrap: { maxWidth: 1040, margin: '0 auto' },
      header: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap', marginBottom: 18 },
      h1: { margin: 0, fontSize: 24, lineHeight: '32px', fontWeight: 650, letterSpacing: '-0.01em' },
      sub: { margin: '6px 0 0', color: 'var(--dsw-alias-label-secondary)', fontSize: 13, lineHeight: '20px' },
      headerActions: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
      btn: { border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 8, padding: '7px 12px', background: 'var(--dsw-alias-card-fill)', color: 'var(--dsw-alias-label-primary)', cursor: 'pointer', fontSize: 13, lineHeight: '18px', fontFamily: 'inherit' },
      btnPrimary: { border: '1px solid var(--dsw-alias-state-business-primary)', borderRadius: 8, padding: '7px 12px', background: 'var(--dsw-alias-state-business-primary)', color: 'var(--dsw-alias-label-on-color)', cursor: 'pointer', fontSize: 13, lineHeight: '18px', fontWeight: 600, fontFamily: 'inherit' },
      btnQuiet: { border: '1px solid transparent', borderRadius: 8, padding: '7px 10px', background: 'transparent', color: 'var(--dsw-alias-label-secondary)', cursor: 'pointer', fontSize: 13, lineHeight: '18px', fontFamily: 'inherit' },
      summaryRow: { display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap', padding: '12px 16px', marginBottom: 16, borderRadius: 12, background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)' },
      stat: { display: 'flex', alignItems: 'baseline', gap: 6, fontSize: 13, color: 'var(--dsw-alias-label-secondary)' },
      statNum: { fontSize: 20, fontWeight: 650, color: 'var(--dsw-alias-label-primary)' },
      alert: (kind) => ({ margin: '0 0 14px', padding: '10px 12px', borderRadius: 10, fontSize: 13, lineHeight: '20px', border: '1px solid ' + (kind === 'error' ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-border-l2)'), background: 'var(--dsw-alias-card-fill)', color: kind === 'error' ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-label-secondary)' }),
      grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(295px, 1fr))', gap: 14 },
      card: { display: 'flex', flexDirection: 'column', gap: 10, padding: 16, borderRadius: 14, border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-card-fill)', minWidth: 0 },
      cardTop: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
      cardTitle: { margin: 0, fontSize: 16, fontWeight: 650, lineHeight: '22px' },
      cardDesc: { margin: 0, fontSize: 13, lineHeight: '20px', color: 'var(--dsw-alias-label-secondary)' },
      metaGrid: { display: 'grid', gridTemplateColumns: '1fr auto', gap: '5px 12px', fontSize: 12.5, lineHeight: '18px' },
      metaKey: { color: 'var(--dsw-alias-label-tertiary)' },
      metaVal: { color: 'var(--dsw-alias-label-primary)', textAlign: 'right', overflowWrap: 'anywhere' },
      cardFoot: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 'auto', paddingTop: 2 },
      spacer: { flex: 1 },
      badge: (tone) => ({ display: 'inline-block', padding: '3px 8px', borderRadius: 999, fontSize: 12, lineHeight: '16px', fontWeight: 550, whiteSpace: 'nowrap', border: '1px solid transparent',
        color: tone === 'ok' ? 'var(--dsw-alias-state-success-primary)' : tone === 'warn' ? 'var(--dsw-alias-state-warn-primary)' : tone === 'error' ? 'var(--dsw-alias-state-error-primary)' : tone === 'info' ? 'var(--dsw-alias-state-business-primary)' : 'var(--dsw-alias-label-secondary)',
        background: tone === 'ok' ? 'var(--dsw-alias-state-success-tertiary)' : tone === 'warn' ? 'var(--dsw-alias-state-warn-tertiary)' : tone === 'error' ? 'var(--dsw-alias-state-error-secondary)' : tone === 'info' ? 'var(--dsw-alias-state-business-tertiary)' : 'var(--dsw-alias-bg-layer-1)' }),
      errorText: { margin: 0, fontSize: 12, lineHeight: '17px', color: 'var(--dsw-alias-state-error-primary)', overflowWrap: 'anywhere' },
      footer: { marginTop: 18, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary)' },
      sw: { position: 'relative', width: 36, height: 20, padding: 0, borderRadius: 999, border: '1px solid var(--dsw-alias-border-l3)', background: 'var(--dsw-alias-bg-layer-3)', cursor: 'pointer', flex: '0 0 auto' },
      swOn: { background: 'var(--dsw-alias-state-business-primary)', borderColor: 'var(--dsw-alias-state-business-primary)' },
      swKnob: (on) => ({ position: 'absolute', top: 2, left: on ? 18 : 2, width: 14, height: 14, borderRadius: '50%', background: 'var(--dsw-alias-switch-thumb, var(--dsw-alias-label-on-color))', transition: 'left 120ms ease' }),
      spinner: { display: 'inline-block', width: 12, height: 12, borderRadius: '50%', border: '2px solid var(--dsw-alias-border-l3)', borderTopColor: 'var(--dsw-alias-state-business-primary)', verticalAlign: '-2px', marginRight: 6, animation: 'wb-spin 0.8s linear infinite' },
    };

    function PanelIcon(props) {
      const size = props && props.size ? props.size : 18;
      const stroke = { stroke: 'currentColor', strokeWidth: 1.6, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' };
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, style: { display: 'block' } },
        h('rect', { x: 3.5, y: 3.5, width: 7, height: 7, rx: 1.7, ...stroke }),
        h('rect', { x: 13.5, y: 3.5, width: 7, height: 7, rx: 1.7, ...stroke }),
        h('rect', { x: 3.5, y: 13.5, width: 7, height: 7, rx: 1.7, ...stroke }),
        h('path', { d: 'M17 13.5v7M13.5 17h7', ...stroke }));
    }

    function statusInfo(item, busy) {
      const s = item.status;
      if (busy === 'check') return { tone: 'info', key: 'checking' };
      if (s === 'latest') return { tone: 'ok', key: 'latest' };
      if (s === 'ready') return { tone: 'warn', key: 'needsUpdate' };
      if (s === 'downloading') return { tone: 'info', key: 'downloading' };
      if (s === 'outdated') return { tone: 'warn', key: 'needsUpdate' };
      if (s === 'updating') return { tone: 'info', key: 'updating' };
      if (s === 'installing') return { tone: 'info', key: 'installing' };
      if (s === 'ready-to-install') return { tone: 'info', key: 'readyInstall' };
      if (s === 'restart-required') return { tone: 'info', key: 'restart' };
      if (s === 'not-installed') return { tone: 'muted', key: 'notInstalled' };
      if (s === 'download-error') return { tone: 'error', key: 'downloadError' };
      if (s === 'error') return { tone: 'error', key: 'error' };
      if (s === 'unknown') return { tone: 'muted', key: 'unknown' };
      return { tone: 'muted', key: 'unknown' };
    }

    function useWorkbench(ctx, t) {
      const [data, setData] = useState(null);
      const [loading, setLoading] = useState(true);
      const [busy, setBusy] = useState('');
      const [notice, setNotice] = useState('');
      const [fatal, setFatal] = useState('');
      const aliveRef = useRef(true);
      const bootRef = useRef(false);

      const call = useCallback(async (path, options) => {
        const res = await fetch(API + path, { credentials: 'same-origin', method: options?.method || 'GET', headers: options?.body ? { 'content-type': 'application/json' } : undefined, body: options?.body ? JSON.stringify(options.body) : undefined });
        let json = null;
        try { json = await res.json() } catch {}
        if (!res.ok || !json || json.ok !== true) throw new Error((json && json.error && json.error.message) || ('HTTP ' + res.status));
        return json.data;
      }, []);

      const load = useCallback(async () => {
        try { const next = await call('/state'); if (aliveRef.current) { setData(next); setFatal('') } }
        catch (error) { if (aliveRef.current) setFatal(error instanceof Error ? error.message : String(error)) }
        finally { if (aliveRef.current) setLoading(false) }
      }, [call]);

      const check = useCallback(async () => {
        setBusy('check'); setNotice('');
        try {
          const next = await call('/check', { method: 'POST', body: {} });
          if (!aliveRef.current) return;
          setData(next);
          if (next.error) setNotice(t('actionFailed') + next.error);
        } catch (error) { if (aliveRef.current) setNotice(t('actionFailed') + (error instanceof Error ? error.message : String(error))) }
        finally { if (aliveRef.current) setBusy('') }
      }, [call, t]);

      useEffect(() => {
        aliveRef.current = true;
        if (bootRef.current) return () => { aliveRef.current = false };
        bootRef.current = true;
        (async () => {
          try {
            const first = await call('/state');
            if (!aliveRef.current) return;
            setData(first); setLoading(false);
            const age = first.checkedAt ? Date.now() - new Date(first.checkedAt).getTime() : Infinity;
            if (!first.checkedAt || age > 300000) await check();
          } catch (error) {
            if (aliveRef.current) { setLoading(false); setFatal(error instanceof Error ? error.message : String(error)) }
          }
        })();
        return () => { aliveRef.current = false };
      }, [call, check]);

      const updateOne = useCallback(async (id) => {
        setBusy('update:' + id); setNotice('');
        try {
          const out = await call('/update', { method: 'POST', body: { id } });
          if (out && out.state && aliveRef.current) setData(out.state);
          const failed = (out?.results || []).filter(item => !item.ok);
          if (aliveRef.current) setNotice(failed.length ? t('actionFailed') + failed.map(item => item.message).join('；') : t('updateDone'));
        } catch (error) { if (aliveRef.current) setNotice(t('actionFailed') + (error instanceof Error ? error.message : String(error))) }
        finally { if (aliveRef.current) setBusy('') }
      }, [call, t]);

      const updateAll = useCallback(async () => {
        setBusy('update:all'); setNotice('');
        try {
          const out = await call('/update', { method: 'POST', body: { all: true } });
          if (out && out.state && aliveRef.current) setData(out.state);
          const failed = (out?.results || []).filter(item => !item.ok);
          if (aliveRef.current) setNotice(failed.length ? t('updateSomeFailed') + ' ' + failed.map(item => item.id + ': ' + item.message).join('；') : t('updateDone'));
        } catch (error) { if (aliveRef.current) setNotice(t('actionFailed') + (error instanceof Error ? error.message : String(error))) }
        finally { if (aliveRef.current) setBusy('') }
      }, [call, t]);

      const toggle = useCallback(async (item, enabled) => {
        setBusy('toggle:' + item.id); setNotice('');
        try {
          const out = await call('/toggle', { method: 'POST', body: { id: item.id, enabled } });
          if (out && out.state && aliveRef.current) setData(out.state);
          if (out && out.ok === false && aliveRef.current) setNotice(t('toggleFailed') + (out.message || out.error || ''));
        } catch (error) { if (aliveRef.current) setNotice(t('toggleFailed') + (error instanceof Error ? error.message : String(error))) }
        finally { if (aliveRef.current) setBusy('') }
      }, [call, t]);

      const install = useCallback(async (id) => {
        setBusy('install:' + id); setNotice('');
        try {
          const out = await call('/install', { method: 'POST', body: { id } });
          if (out && out.state && aliveRef.current) setData(out.state);
          const failed = (out?.results || []).filter(item => !item.ok);
          if (aliveRef.current) setNotice(failed.length ? t('installFailed') + failed.map(item => item.message).join('；') : t('installDone'));
        } catch (error) { if (aliveRef.current) setNotice(t('installFailed') + (error instanceof Error ? error.message : String(error))) }
        finally { if (aliveRef.current) setBusy('') }
      }, [call, t]);

      const openItem = useCallback(async (item) => {
        if (!item.installed || !item.enabled) { setNotice(t('openUnavailable')); return }
        const layout = ctx.layout;
        if (!layout) { setNotice(t('actionFailed') + 'layout service unavailable'); return }
        if (item.panelId) { try { layout.selectPanel(item.panelId) } catch (error) { setNotice(t('actionFailed') + (error instanceof Error ? error.message : String(error))) } }
        else if (item.rightbar) {
          try {
            layout.selectPanel(null)
            let sidebarRight
            try { sidebarRight = typeof ctx.get === 'function' ? ctx.get('sidebarRight') : ctx.sidebarRight } catch {}
            if (!sidebarRight || typeof sidebarRight.openTab !== 'function' || !item.rightbarTabKind) {
              setNotice(t('actionFailed') + 'sidebar right service unavailable')
              return
            }
            sidebarRight.openTab(item.rightbarTabKind)
          }
          catch (error) { setNotice(t('actionFailed') + (error instanceof Error ? error.message : String(error))) }
        }
      }, [ctx, t]);

      return { data, loading, busy, notice, fatal, load, check, updateOne, updateAll, toggle, install, openItem, setNotice };
    }

    function WorkbenchPage() {
      const ctx = pageContext;
      const t = ctx.__t;
      const wb = useWorkbench(ctx, t);
      const { data, loading, busy, notice, fatal } = wb;
      const items = data?.items || [];
      const installedCount = items.filter(item => item.installed).length;
      const pendingItems = items.filter(item => item.needsUpdate && item.status !== 'restart-required');
      const readyCount = pendingItems.filter(item => item.downloaded).length;
      const updatableCount = pendingItems.length;

      if (loading && !data) return h('div', { style: S.page }, h('div', { style: S.wrap }, h('p', { style: S.sub }, t('checking'))));
      if (fatal) return h('div', { style: S.page }, h('div', { style: S.wrap }, h('h1', { style: S.h1 }, t('title')), h('p', { style: S.alert('error') }, t('errorPrefix') + fatal)));

      return h('div', { style: S.page },
        h('style', null, '@keyframes wb-spin{to{transform:rotate(360deg)}} .wb-btn:hover:not(:disabled){background:var(--dsw-alias-card-fill-hover)} .wb-btn-primary:hover:not(:disabled){filter:brightness(1.05)} .wb-btn:focus-visible,.wb-switch:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px} '),
        h('div', { style: S.wrap },
          h('div', { style: S.header },
            h('div', null,
              h('h1', { style: S.h1 }, t('title')),
              h('p', { style: S.sub }, t('subtitle'))),
            h('div', { style: S.headerActions },
              h('button', { className: 'wb-btn', style: S.btnQuiet, onClick: () => { try { ctx.layout.selectPanel(null) } catch {} }, title: t('back') }, '← ' + t('back')),
              h('button', { className: 'wb-btn', style: S.btn, onClick: wb.check, disabled: Boolean(busy), title: t('check') }, busy === 'check' ? h('span', null, h('span', { style: S.spinner }), t('checking')) : t('check')),
              h('button', { className: 'wb-btn-primary', style: { ...S.btnPrimary, opacity: (!updatableCount || busy) ? 0.5 : 1 }, onClick: wb.updateAll, disabled: Boolean(busy) || readyCount === 0, title: t('updateAll') }, t('updateAll') + (updatableCount ? ' (' + readyCount + '/' + updatableCount + ')' : '')))),
          h('div', { style: S.summaryRow },
            h('div', { style: S.stat }, h('span', { style: S.statNum }, installedCount), h('span', null, t('installedCount') + ' / ' + items.length)),
            h('div', { style: S.stat }, h('span', { style: S.statNum, color: updatableCount ? 'var(--dsw-alias-state-warn-primary)' : undefined }, updatableCount), h('span', null, t('updateCount'))),
            h('div', { style: S.spacer }),
            h('div', { style: S.stat, title: data?.checkedAt || '' }, h('span', null, t('lastChecked') + '：' + (data?.checkedAt ? new Date(data.checkedAt).toLocaleString() : t('neverChecked')))),
            data?.runtimeVersion ? h('div', { style: S.stat, title: 'DSH runtime' }, 'DSH ' + data.runtimeVersion) : null,
            h('div', { style: S.stat, title: 'Workbench version' }, 'Workbench ' + (data?.workbenchVersion || '0.1.1'))),
          notice ? h('p', { style: S.alert(notice.startsWith(t('actionFailed')) || notice.startsWith(t('toggleFailed')) ? 'error' : 'info'), role: 'status' }, notice) : null,
          data?.error ? h('p', { style: S.alert('error'), role: 'alert' }, t('errorPrefix') + data.error) : null,
          h('div', { style: S.grid },
            items.map(item => {
              const info = statusInfo(item, busy);
              const itemBusy = busy === ('update:' + item.id) || busy === ('toggle:' + item.id);
              const installBusy = busy === ('install:' + item.id);
              const canOpen = item.installed && item.enabled && (item.panelId || item.rightbar);
              const sourceIsDev = typeof item.source === 'string' && item.source.startsWith('link:');
              return h('article', { key: item.id, style: S.card, 'data-plugin-id': item.id },
                h('div', { style: S.cardTop },
                  h('div', { style: { minWidth: 0 } }, h('h2', { style: S.cardTitle }, item.title), h('p', { style: S.cardDesc }, item.description)),
                  h('span', { style: S.badge(info.tone), 'aria-live': 'polite' }, info.key === 'checking' ? t('checking') : t(info.key))),
                h('div', { style: S.metaGrid },
                  h('span', { style: S.metaKey }, t('version')), h('span', { style: S.metaVal }, item.installed ? 'v' + item.version : t('notInstalled')),
                  h('span', { style: S.metaKey }, t('latestLabel')), h('span', { style: S.metaVal }, item.latestVersion ? 'v' + item.latestVersion : '—'),
                  h('span', { style: S.metaKey }, t('sourceRelease')), h('span', { style: S.metaVal }, item.installed ? (sourceIsDev ? t('sourceDev') : (item.source ? 'GitHub Release' : '—')) : '—')),
                item.installed && !item.enabled ? h('p', { style: S.cardDesc }, t('disabled')) : null,
                !item.installed ? h('p', { style: S.cardDesc }, t('notInstalledHint')) : null,
                item.error ? h('p', { style: S.errorText }, t('errorPrefix') + item.error) : null,
                h('div', { style: S.cardFoot },
                  item.installed ? h('button', {
                    className: 'wb-switch', role: 'switch', 'aria-checked': item.enabled, 'aria-label': (item.enabled ? t('disabled') : t('enabled')) + ' ' + item.title, title: item.enabled ? t('disabled') : t('enabled'),
                    style: { ...S.sw, ...(item.enabled ? S.swOn : {}) }, disabled: Boolean(busy) || itemBusy, onClick: () => wb.toggle(item, !item.enabled),
                  }, h('span', { style: S.swKnob(item.enabled), 'aria-hidden': true })) : null,
                  !item.installed ? h('button', {
                    className: 'wb-btn-primary', style: { ...S.btnPrimary, opacity: (!item.canInstall || busy || installBusy) ? 0.5 : 1 },
                    disabled: !item.canInstall || Boolean(busy) || installBusy, onClick: () => wb.install(item.id),
                  }, installBusy ? t('installing') : t('install')) : null,
                  h('button', { className: 'wb-btn', style: { ...S.btn, opacity: canOpen ? 1 : 0.5 }, disabled: !canOpen || Boolean(busy), title: canOpen ? t('open') : t('openUnavailable'), onClick: () => wb.openItem(item) }, t('open')),
                  h('span', { style: S.spacer }),
                  item.needsUpdate && item.status !== 'restart-required' ? h('button', {
                    className: 'wb-btn-primary', style: { ...S.btnPrimary, opacity: (!item.canUpdate || busy || itemBusy) ? 0.5 : 1 },
                    disabled: !item.canUpdate || Boolean(busy) || itemBusy, onClick: () => wb.updateOne(item.id),
                  }, itemBusy || busy === 'update:' + item.id ? t('updating') : (!item.downloaded ? (item.status === 'download-error' ? t('downloadError') : t('downloading')) : t('update'))) : null));
            })),
          items.length === 0 ? h('p', { style: S.sub }, t('noItems')) : null,
          h('p', { style: S.footer }, t('note'))));
    }

    let pageContext = null;

    return {
      inject: ['slots', 'layout', 'locale'],
      apply(ctx) {
        if (!ctx || !ctx.slots) return;
        let t = (key) => key;
        try {
          ctx.effect(() => ctx.locale.register(NS, STRINGS), 'dsh-workbench:locale');
          t = ctx.locale.bind(NS);
        } catch (error) { try { console.warn('[dsh-workbench] locale unavailable', error) } catch {} }
        pageContext = ctx;
        pageContext.__t = t;

        ctx.effect(() => {
          if (typeof window === 'undefined') return () => {};
          const token = {};
          window.__DSH_WORKBENCH_TOKEN__ = token;
          window.__DSH_WORKBENCH_ACTIVE__ = true;
          try { window.dispatchEvent(new Event('dsh-workbench:presence')); } catch {}
          return () => {
            if (window.__DSH_WORKBENCH_TOKEN__ === token) {
              delete window.__DSH_WORKBENCH_TOKEN__;
              delete window.__DSH_WORKBENCH_ACTIVE__;
              try { window.dispatchEvent(new Event('dsh-workbench:presence')); } catch {}
            }
          };
        }, 'dsh-workbench:presence');

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL_ID, order: 1, locale: NS, label: () => t('panelName'),
        }, PanelIcon));
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: PANEL_ID, locale: NS,
        }, WorkbenchPage));
      },
    };
  },
});
