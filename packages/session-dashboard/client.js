/**
 * Session dashboard: a global main panel that lists every session grouped by
 * workspace, with running and waiting sessions leading, plus a back control in
 * the conversation header for sessions opened from the dashboard.
 *
 * Everything renders from the framework's standard selector hooks
 * (`useSessions`, `useSessionStatus`, `useWorkspaces`), so the page follows the
 * live Session log and workspace registry without polling or extra services.
 */
window.__ModuleLoader__.load({
  id: '@local/session-dashboard',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    /** Main-panel key shared by the panel and its sidebar entry. */
    const PANEL_ID = 'dashboard';
    /** Locale namespace the runtime dictionaries register under. */
    const NS = 'sessionDashboard';
    /** Cards a workspace section shows before "show all". */
    const PAGE_LIMIT = 6;
    /** The top "recent tasks" block covers sessions touched within this window. */
    const RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;
    /** Relative timestamps refresh while the page stays mounted. */
    const TIME_TICK_MS = 60 * 1000;
    /** How long an action failure stays on the page. */
    const NOTICE_TTL_MS = 6000;
    /**
     * Waiting-session precedence. The values are ascending sort keys, so plan
     * review leads question, which leads approval — the host's own precedence
     * (a larger `precedence` wins there) read in reverse.
     */
    const PENDING_RANK = { 'plan-review': 0, question: 1, approval: 2 };
    const UNKNOWN_PENDING_RANK = 5;
    const RANK_RUNNING = 100;
    const RANK_IDLE = 200;
    /** Defensive bound for malformed nested-workspace chains. */
    const MAX_ANCESTOR_HOPS = 16;
    /** Stored title of the automatic first-use workspace, which the host localizes. */
    const DEFAULT_WORKSPACE_TITLE = 'default-workspace';
    /** Stable selector for the whole snapshot; inline arrows would churn the hook cache. */
    const IDENTITY = value => value;

    const FOCUS_RING = 'var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary))';

    const CSS_PAGE = [
      '.dsh-sd-dash{--dsh-sd-inset:clamp(24px,4vw,48px);display:flex;flex-direction:column;align-items:center;width:100%;min-width:0;height:100%;min-height:0;overflow-y:auto;box-sizing:border-box;padding:calc(28px + var(--dsh-frame-top-clearance,0px)) var(--dsh-sd-inset) 48px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:clamp(14px,var(--dsh-content-font-size,14px),16px);line-height:1.5}',
      '.dsh-sd-inner{display:flex;flex:0 0 auto;flex-direction:column;width:100%;min-width:0}',
      '.dsh-sd-head{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;flex:none;margin-bottom:22px}',
      '.dsh-sd-title{margin:0;font-size:1.45em;font-weight:700;letter-spacing:.2px;line-height:1.3}',
      '.dsh-sd-subtitle{font-size:.86em;font-weight:500;color:var(--dsw-alias-label-secondary)}',
      '.dsh-sd-spacer{flex:1 1 auto;min-width:8px}',
      '.dsh-sd-ghost{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border:1px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md,8px);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:.86em;font-weight:500;cursor:pointer;white-space:nowrap}',
      '.dsh-sd-ghost:active{background:var(--dsw-alias-interactive-bg-hover)}',
      '.dsh-sd-ghost:focus-visible{outline:' + FOCUS_RING + ';outline-offset:2px}',
      '.dsh-sd-notice{display:flex;align-items:center;flex:none;margin:-6px 0 16px;padding:9px 12px;border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-state-warn-tertiary);color:var(--dsw-alias-label-primary);font-size:.9em;font-weight:500;line-height:1.5}',
      '.dsh-sd-block{flex:none;margin-bottom:26px}',
      '.dsh-sd-block.is-featured{background:color-mix(in srgb,var(--dsw-alias-label-primary) 4%,var(--dsw-alias-bg-base));border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:16px 0 8px}',
      '.dsh-sd-block.is-featured>.dsh-sd-block-head{padding:0 5px}',
      '.dsh-sd-block-head{display:flex;align-items:baseline;flex-wrap:wrap;gap:6px 10px;margin-bottom:14px}',
      '.dsh-sd-block-label{display:inline-flex;align-items:center;gap:8px;font-size:1.05em;font-weight:600}',
      '.dsh-sd-strip{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(240px,100%),1fr));gap:12px;padding:4px 4px 10px}',
      '.dsh-sd-section{flex:none;border-top:1px solid var(--dsw-alias-border-l1);padding-top:18px;margin-bottom:26px}',
      '.dsh-sd-section-head{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;margin-bottom:14px}',
      '.dsh-sd-section-title{font-size:1.15em;font-weight:600;white-space:nowrap}',
      '.dsh-sd-section-suffix{border:1px solid var(--dsw-alias-border-l3);border-radius:999px;padding:1px 8px;font-size:.8em;color:var(--dsw-alias-label-secondary);white-space:nowrap}',
      '.dsh-sd-section-path{flex:1 1 auto;min-width:0;font-size:.82em;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.dsh-sd-count{border:1px solid var(--dsw-alias-border-l3);border-radius:999px;padding:1px 9px;font-size:.78em;color:var(--dsw-alias-label-secondary);white-space:nowrap}',
      '.dsh-sd-expand{border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-state-business-primary);font:inherit;font-size:.86em;font-weight:500;padding:3px 5px;cursor:pointer;white-space:nowrap}',
      '.dsh-sd-expand:active{background:var(--dsw-alias-interactive-bg-hover)}',
      '.dsh-sd-expand:focus-visible{outline:' + FOCUS_RING + ';outline-offset:1px}',
      '.dsh-sd-new{display:inline-flex;flex:none;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '.dsh-sd-new:active{background:var(--dsw-alias-interactive-bg-hover)}',
      '.dsh-sd-new:focus-visible{outline:' + FOCUS_RING + ';outline-offset:1px}',
      '.dsh-sd-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(240px,100%),1fr));gap:12px;padding:4px}',
      '.dsh-sd-grid.is-collapsed>.dsh-sd-card:nth-child(n+7){display:none}',
      '.dsh-sd-card{display:flex;flex-direction:column;gap:10px;min-height:104px;padding:13px 14px 12px;border:1px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-card-fill);color:inherit;font:inherit;text-align:left;cursor:pointer;transition:background-color .12s ease,border-color .12s ease}',
      '.dsh-sd-card:active{background:var(--dsw-alias-card-fill-hover)}',
      '.dsh-sd-card:focus-visible{outline:' + FOCUS_RING + ';outline-offset:2px}',
      '.dsh-sd-card.is-running{position:relative;border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary) 34%,var(--dsw-alias-border-l3))}',
      '.dsh-sd-card.is-running::after{content:"";position:absolute;inset:-1px;border-radius:inherit;padding:1.5px;background:conic-gradient(from var(--dsh-sd-sweep),transparent 0turn 0.68turn,var(--dsw-alias-state-business-primary) 0.85turn,transparent 1turn);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude;animation:dsh-sd-sweep 2.8s linear infinite;pointer-events:none}',
      '@property --dsh-sd-sweep{syntax:"<angle>";inherits:false;initial-value:0deg}',
      '@keyframes dsh-sd-sweep{to{--dsh-sd-sweep:360deg}}',
      '.dsh-sd-card-top{display:flex;align-items:flex-start;gap:8px;min-width:0}',
      '.dsh-sd-card-title{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;min-width:0;overflow:hidden;font-size:1em;font-weight:600;line-height:1.5;color:var(--dsw-alias-label-primary);word-break:break-word}',
      '.dsh-sd-card-foot{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;min-width:0;margin-top:auto}',
      '.dsh-sd-card-time{margin-left:auto;font-size:.8em;color:var(--dsw-alias-label-secondary);white-space:nowrap}',
      '.dsh-sd-pin{display:inline-flex;flex:0 0 auto;align-items:center;justify-content:center;width:16px;height:20px;margin-top:2px;color:var(--dsw-alias-label-secondary)}',
      '.dsh-sd-pin svg{display:block}',
      '.dsh-sd-dot{flex:0 0 auto;width:8px;height:8px;margin-top:6px;border-radius:50%;background:var(--dsw-alias-label-secondary);opacity:.55}',
      '.dsh-sd-dot.is-running{background:var(--dsw-alias-state-business-primary);opacity:1;box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-business-primary) 18%,transparent)}',
      '.dsh-sd-dot.is-waiting{background:var(--dsw-alias-state-warn-primary);opacity:1;box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-warn-primary) 20%,transparent)}',
      '.dsh-sd-dot.is-done{background:var(--dsw-alias-state-success-primary);opacity:1}',
      '.dsh-sd-badge{display:inline-flex;align-items:center;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-radius:999px;padding:1px 8px;font-size:.8em;font-weight:500;line-height:1.5;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover)}',
      '.dsh-sd-badge.is-running{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 14%,transparent)}',
      '.dsh-sd-badge.is-waiting{background:var(--dsw-alias-state-warn-tertiary)}',
      '.dsh-sd-badge.is-done{background:var(--dsw-alias-state-success-tertiary)}',
      '.dsh-sd-tag{max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border:1px dashed var(--dsw-alias-border-l3);border-radius:5px;padding:1px 6px;font-size:.75em;font-weight:500;line-height:1.5;color:var(--dsw-alias-label-secondary)}',
      '.dsh-sd-state{display:flex;flex:none;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:220px;padding:28px;border:1px dashed var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md,8px);color:var(--dsw-alias-label-secondary);font-size:.9em;line-height:1.6;text-align:center}',
      '.dsh-sd-state-title{font-size:1em;font-weight:500;color:var(--dsw-alias-label-primary)}',
      '.dsh-sd-state-alert .dsh-sd-state-title{color:var(--dsw-alias-state-error-primary)}',
      '@media (hover:hover){.dsh-sd-card:hover{background:var(--dsw-alias-card-fill-hover);border-color:var(--dsw-alias-border-l2)}.dsh-sd-ghost:hover{background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}.dsh-sd-expand:hover{background:var(--dsw-alias-interactive-bg-hover)}.dsh-sd-new:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}',
      '@media (prefers-reduced-motion:reduce){.dsh-sd-card{transition:none}.dsh-sd-card.is-running::after{animation:none}}',
    ].join('\n');

    const CSS_BACK = [
      '.dsh-sd-back{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px 0 8px;border:1px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:clamp(12px,var(--dsh-content-font-size,12px),14px);font-weight:500;cursor:pointer;white-space:nowrap}',
      '.dsh-sd-back:active{background:var(--dsw-alias-interactive-bg-hover)}',
      '.dsh-sd-back:focus-visible{outline:' + FOCUS_RING + ';outline-offset:2px}',
      '.dsh-sd-back-icon{display:block}',
      '@media (hover:hover){.dsh-sd-back:hover{background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}}',
    ].join('\n');

    /** Runtime dictionaries: static bundles cannot require JSON, so they live here. */
    const DICT = {
      zh: {
        panel: '会话仪表盘',
        title: '会话仪表盘',
        subtitleActive: '{running} 个运行中 · {waiting} 个等待你处理',
        blockRecent: '最近任务',
        sessionsUnit: '{count} 个会话',
        expandAll: '展开全部',
        collapse: '收起',
        defaultWorkspace: '默认工作区',
        newSessionIn: '在 {workspace} 中新建会话',
        startFailed: '无法新建会话',
        backToDashboard: '仪表盘',
        backToDashboardHint: '返回会话仪表盘',
        backToConversation: '回到会话',
        backToConversationHint: '回到当前会话',
        statusWaitApproval: '等待审批',
        statusWaitQuestion: '等待回答',
        statusWaitPlan: '等待确认计划',
        statusWaitOther: '等待你处理',
        statusRunning: '运行中',
        statusDone: '已完成',
        statusIdle: '空闲',
        pinned: '已置顶',
        timeJustNow: '刚刚',
        timeMinutes: '{n} 分钟前',
        timeHours: '{n} 小时前',
        timeYesterday: '昨天',
        timeDays: '{n} 天前',
        emptyTitle: '还没有可展示的会话',
        emptyHint: '新建一个会话，或把它归到某个工作区后再回来查看。',
        loading: '正在读取会话与工作区…',
        errorTitle: '工作区数据读取失败',
        errorHint: '连接恢复后本页会自动刷新。',
        openFailed: '无法打开该会话，它可能已被归档或删除',
        backFailed: '无法切回会话仪表盘',
      },
      en: {
        panel: 'Session dashboard',
        title: 'Session dashboard',
        subtitleActive: '{running} running · {waiting} waiting for you',
        blockRecent: 'Recent tasks',
        sessionsUnit: '{count} sessions',
        expandAll: 'Show all',
        collapse: 'Show less',
        defaultWorkspace: 'Default workspace',
        newSessionIn: 'New session in {workspace}',
        startFailed: 'Could not start a new session',
        backToDashboard: 'Dashboard',
        backToDashboardHint: 'Back to the session dashboard',
        backToConversation: 'Conversation',
        backToConversationHint: 'Back to the current conversation',
        statusWaitApproval: 'Waiting for approval',
        statusWaitQuestion: 'Waiting for an answer',
        statusWaitPlan: 'Waiting for plan review',
        statusWaitOther: 'Waiting for you',
        statusRunning: 'Running',
        statusDone: 'Finished',
        statusIdle: 'Idle',
        pinned: 'Pinned',
        timeJustNow: 'just now',
        timeMinutes: '{n} min ago',
        timeHours: '{n} h ago',
        timeYesterday: 'yesterday',
        timeDays: '{n} d ago',
        emptyTitle: 'No sessions to show yet',
        emptyHint: 'Create a session, or move it into a workspace, then come back.',
        loading: 'Reading sessions and workspaces…',
        errorTitle: 'Workspace data could not be read',
        errorHint: 'This page refreshes itself once the connection is back.',
        openFailed: 'This session could not be opened; it may be archived or deleted',
        backFailed: 'Could not return to the session dashboard',
      },
    };

    function interpolate(template, values) {
      return String(template).replace(/\{(\w+)\}/g, (match, key) => (
        values && values[key] !== undefined ? String(values[key]) : match
      ));
    }

    function makeTranslator(locale) {
      let bound = null;
      if (locale && typeof locale.bind === 'function') {
        try { bound = locale.bind(NS); } catch (error) { bound = null; }
      }
      return function translate(key) {
        if (bound) {
          try {
            const value = bound(key);
            if (typeof value === 'string' && value && value !== key) return value;
          } catch (error) { /* fall through to the bundled dictionary */ }
        }
        const chinese = typeof navigator !== 'undefined' && String(navigator.language || '').toLowerCase().indexOf('zh') === 0;
        const table = chinese ? DICT.zh : DICT.en;
        return table[key] || DICT.en[key] || key;
      };
    }

    /** Minimal snapshot source; the value changes only when `set` receives a new reference. */
    function createSnapshotStore(initial) {
      let value = initial;
      const listeners = new Set();
      return {
        getSnapshot: () => value,
        subscribe(listener) {
          listeners.add(listener);
          return () => { listeners.delete(listener); };
        },
        set(next) {
          if (next === value) return;
          value = next;
          for (const listener of Array.from(listeners)) {
            try { listener(); } catch (error) { /* keep notifying the rest */ }
          }
        },
      };
    }

    /** Session whose header the conversation panel is currently showing (host口径), or none. */
    function selectMainId(list) {
      if (!list || !list.byId) return undefined;
      const ids = Array.isArray(list.ids) ? list.ids : [];
      for (const id of ids) {
        const row = list.byId[id];
        if (row && row.retainedBy && (row.retainedBy.mainView || 0) > 0) return id;
      }
      // Retained rows can outlive list membership (an archived session still open);
      // walk the map without materializing a key array.
      for (const id in list.byId) {
        const row = list.byId[id];
        if (row && row.retainedBy && (row.retainedBy.mainView || 0) > 0) return id;
      }
      return undefined;
    }

    /** Host-compatible path unification: separators and trailing slashes only. */
    function folderPath(value) {
      if (typeof value !== 'string' || value === '') return '';
      const windows = /^[A-Za-z]:[\\/]/.test(value) || value.indexOf('\\\\') === 0;
      return (windows ? value.replace(/\\/g, '/') : value).replace(/\/+$/, '');
    }

    /**
     * Nearest registered ancestor per workspace, keyed by workspace id.
     * Walks each path up one segment at a time, so the cost is
     * O(workspaces × depth) instead of scanning every registered path.
     */
    function parentMapOf(workspaces) {
      const idByPath = new Map();
      for (const workspace of workspaces) {
        const path = folderPath(workspace.path);
        if (path !== '') idByPath.set(path, workspace.workspaceId);
      }
      const parentOf = new Map();
      for (const workspace of workspaces) {
        let current = folderPath(workspace.path);
        while (current !== '') {
          const cut = current.lastIndexOf('/');
          if (cut <= 0) break;
          current = current.slice(0, cut);
          const owner = idByPath.get(current);
          if (owner !== undefined && owner !== workspace.workspaceId) {
            parentOf.set(workspace.workspaceId, owner);
            break;
          }
        }
      }
      return parentOf;
    }

    /** Display label for a workspace nested inside another one. */
    function relativePathSuffix(path, parentPath) {
      const child = folderPath(path);
      const root = folderPath(parentPath);
      if (child === '' || root === '' || child === root) return '';
      if (child.indexOf(root + '/') !== 0) return '';
      return child.slice(root.length + 1);
    }

    /** Shortest trailing path segments that tell same-titled workspaces apart. */
    function distinguishingSuffixes(workspaces) {
      const groups = new Map();
      for (const workspace of workspaces) {
        const title = workspace.title || '';
        const row = { id: workspace.workspaceId, parts: String(workspace.path || '').split(/([\\/])/) };
        const bucket = groups.get(title);
        if (bucket === undefined) groups.set(title, [row]);
        else bucket.push(row);
      }
      const result = new Map();
      const suffixOf = (parts, count) => parts.slice(-(2 * count - 1)).join('');
      for (const peers of groups.values()) {
        if (peers.length < 2) continue;
        for (const row of peers) {
          let count = 1;
          while (
            2 * count - 1 < row.parts.length
            && (suffixOf(row.parts, count) === ''
              || peers.some(peer => peer !== row && suffixOf(peer.parts, count) === suffixOf(row.parts, count)))
          ) count += 1;
          result.set(row.id, suffixOf(row.parts, count));
        }
      }
      return result;
    }

    function startOfDay(ms) {
      const date = new Date(ms);
      date.setHours(0, 0, 0, 0);
      return date.getTime();
    }

    function calendarDayDiff(ms, now) {
      return Math.round((startOfDay(now) - startOfDay(ms)) / 86400000);
    }

    function relativeTime(ms, now, t) {
      if (!ms || !Number.isFinite(ms)) return '';
      const minutes = Math.floor(Math.max(0, now - ms) / 60000);
      if (minutes < 1) return t('timeJustNow');
      if (minutes < 60) return interpolate(t('timeMinutes'), { n: minutes });
      const days = calendarDayDiff(ms, now);
      if (days <= 0) return interpolate(t('timeHours'), { n: Math.floor(minutes / 60) });
      if (days === 1) return t('timeYesterday');
      if (days < 7) return interpolate(t('timeDays'), { n: days });
      return new Date(ms).toLocaleDateString();
    }

    /**
     * Section order: pinned sessions lead, then waiting, running, and finally
     * every other card by recent activity.
     */
    function compareCards(left, right) {
      if (left.pinned !== right.pinned) return left.pinned ? -1 : 1;
      if (left.rank !== right.rank) return left.rank - right.rank;
      if (left.updatedAt !== right.updatedAt) return right.updatedAt - left.updatedAt;
      return left.id < right.id ? -1 : 1;
    }

    function makeCard(row, statuses, tag, tagTitle, pinnedSet) {
      const status = statuses && typeof statuses.get === 'function' ? statuses.get(row.id) : undefined;
      const pendingKind = status && status.pendingInteraction ? status.pendingInteraction.kind : undefined;
      const running = status && typeof status.running === 'boolean' ? status.running : row.running === true;
      let statusKind = 'idle';
      let rank = RANK_IDLE;
      if (pendingKind) {
        statusKind = 'waiting';
        const known = PENDING_RANK[pendingKind];
        rank = known === undefined ? UNKNOWN_PENDING_RANK : known;
      } else if (running) {
        statusKind = 'running';
        rank = RANK_RUNNING;
      } else if (status && status.completionUnread === true) {
        statusKind = 'done';
      }
      return {
        id: row.id,
        title: row.displayTitle || row.title || row.id,
        updatedAt: Number.isFinite(row.updatedAt) ? row.updatedAt : 0,
        statusKind,
        pendingKind: pendingKind || null,
        rank,
        tag: tag || '',
        tagTitle: tagTitle || '',
        pinned: pinnedSet instanceof Set ? pinnedSet.has(row.id) : false,
      };
    }

    /**
     * Derive the dashboard view: visible sessions (list membership, not `byId`
     * padding), first-workspace claiming, nested-workspace folding, and the two
     * top-block variants.
     */
    function deriveModel(list, snapshot, statuses) {
      const sessionList = list || { ids: [], byId: {}, phase: 'pending' };
      const workspaceSnapshot = snapshot || {
        items: [], archivedSessionIds: [], phase: 'pending', state: 'loading', error: null,
      };
      const archived = new Set(Array.isArray(workspaceSnapshot.archivedSessionIds) ? workspaceSnapshot.archivedSessionIds : []);
      const pinned = new Set(Array.isArray(workspaceSnapshot.pinnedSessionIds) ? workspaceSnapshot.pinnedSessionIds : []);
      const rows = [];
      const rowById = new Map();
      const ids = Array.isArray(sessionList.ids) ? sessionList.ids : [];
      for (const id of ids) {
        const row = sessionList.byId ? sessionList.byId[id] : undefined;
        if (!row) continue;
        if (row.origin === 'subagent') continue;
        if (row.blank) continue;
        if (archived.has(id)) continue;
        rows.push(row);
        rowById.set(row.id, row);
      }
      const items = (Array.isArray(workspaceSnapshot.items) ? workspaceSnapshot.items : [])
        .filter(workspace => workspace && workspace.workspaceId !== undefined);
      const byWorkspace = new Map(items.map(workspace => [workspace.workspaceId, workspace]));
      const claim = new Map();
      for (const workspace of items) {
        const sessionIds = Array.isArray(workspace.sessionIds) ? workspace.sessionIds : [];
        for (const sessionId of sessionIds) {
          if (!rowById.has(sessionId) || claim.has(sessionId)) continue;
          claim.set(sessionId, workspace.workspaceId);
        }
      }
      const parentOf = parentMapOf(items);
      const titleSuffixes = distinguishingSuffixes(items);
      const groups = new Map();
      for (const workspace of items) {
        groups.set(workspace.workspaceId, {
          key: String(workspace.workspaceId),
          workspaceId: workspace.workspaceId,
          title: workspace.title || workspace.path || String(workspace.workspaceId),
          path: workspace.path || '',
          titleSuffix: titleSuffixes.get(workspace.workspaceId) || '',
          cards: [],
        });
      }
      let runningCount = 0;
      let waitingCount = 0;
      for (const row of rows) {
        const claimedId = claim.get(row.id);
        if (claimedId === undefined) continue; // Sessions outside every workspace stay off this page (decided).
        const claimedWorkspace = byWorkspace.get(claimedId);
        if (!claimedWorkspace) continue;
        let ownerId = claimedId;
        let hops = 0;
        while (parentOf.get(ownerId) !== undefined && hops < MAX_ANCESTOR_HOPS) {
          ownerId = parentOf.get(ownerId);
          hops += 1;
        }
        const group = groups.get(ownerId);
        if (!group) continue;
        const ownerWorkspace = byWorkspace.get(ownerId);
        const tag = ownerId === claimedId ? '' : relativePathSuffix(claimedWorkspace.path, ownerWorkspace ? ownerWorkspace.path : '');
        const card = makeCard(row, statuses, tag, tag ? claimedWorkspace.path : '', pinned);
        group.cards.push(card);
        if (card.statusKind === 'running') runningCount += 1;
        if (card.statusKind === 'waiting') waitingCount += 1;
      }
      const ordered = [];
      const seenGroups = new Set();
      for (const workspace of items) {
        if (seenGroups.has(workspace.workspaceId)) continue;
        seenGroups.add(workspace.workspaceId);
        const group = groups.get(workspace.workspaceId);
        if (!group || group.cards.length === 0) continue;
        group.cards.sort(compareCards);
        ordered.push(group);
      }
      const allCards = [];
      for (const group of ordered) {
        for (const card of group.cards) allCards.push(card);
      }
      return {
        phase: sessionList.phase,
        workspacePhase: workspaceSnapshot.phase,
        workspaceState: workspaceSnapshot.state,
        error: workspaceSnapshot.error || null,
        allCards,
        groups: ordered,
        total: allCards.length,
        runningCount,
        waitingCount,
      };
    }

    /**
     * Derivation entry point. A malformed snapshot must not throw during render:
     * an entry that throws is abandoned by the renderer for the rest of the page
     * lifetime, so a guard here degrades to the error state instead.
     */
    function buildModel(list, snapshot, statuses) {
      try {
        return deriveModel(list, snapshot, statuses);
      } catch (error) {
        return {
          phase: list && list.phase ? list.phase : 'pending',
          workspacePhase: snapshot && snapshot.phase ? snapshot.phase : 'pending',
          workspaceState: 'error',
          error: { code: 'session-dashboard/invalid-data' },
          allCards: [],
          groups: [],
          total: 0,
          runningCount: 0,
          waitingCount: 0,
        };
      }
    }

    /** Cards the top "recent tasks" block covers: touched today, plus active work. */
    function recentCardsOf(allCards, now) {
      const cutoff = now - RECENT_WINDOW_MS;
      return (Array.isArray(allCards) ? allCards : [])
        .filter(card => card
          && (card.updatedAt >= cutoff
            || card.statusKind === 'running'
            || card.statusKind === 'waiting'))
        .sort((left, right) => {
          // Pinned sessions lead the summary regardless of age.
          if (left.pinned !== right.pinned) return left.pinned ? -1 : 1;
          return right.updatedAt - left.updatedAt;
        });
    }

    return {
      inject: ['slots', 'locale', 'layout', 'uiWorkspace'],
      apply(ctx) {
        const getService = (name) => {
          try { return ctx.get(name); } catch (error) { return undefined; }
        };
        const locale = getService('locale');
        const layout = getService('layout');
        const uiWorkspace = getService('uiWorkspace');

        let translate = makeTranslator(locale);
        if (locale && typeof locale.register === 'function') {
          try {
            ctx.effect(() => locale.register(NS, 'zh', DICT.zh), 'session-dashboard: zh dictionary');
          } catch (error) { /* dictionaries are optional */ }
          try {
            ctx.effect(() => locale.register(NS, 'en', DICT.en), 'session-dashboard: en dictionary');
          } catch (error) { /* dictionaries are optional */ }
          translate = makeTranslator(locale);
        }

        const localeListeners = new Set();
        // The default Workspace's localized name lives in the host's shared
        // `common` dictionary; fall back to our own key when it is unavailable.
        let common = null;
        if (locale && typeof locale.bind === 'function') {
          try { common = locale.bind('common'); } catch (error) { common = null; }
        }
        function defaultWorkspaceName(fallback) {
          if (common) {
            try {
              const value = common('workspace.defaultName');
              if (typeof value === 'string' && value !== '' && value !== 'workspace.defaultName') return value;
            } catch (error) { /* fall through to the bundled label */ }
          }
          return fallback;
        }
        try {
          ctx.on('locale/change', () => {
            for (const listener of Array.from(localeListeners)) {
              try { listener(); } catch (error) { /* keep notifying the rest */ }
            }
          });
        } catch (error) { /* locale events are optional */ }

        function useLocale() {
          const [, force] = React.useState(0);
          React.useEffect(() => {
            const listener = () => force(value => value + 1);
            localeListeners.add(listener);
            return () => { localeListeners.delete(listener); };
          }, []);
        }

        /** Sessions opened from this page; the back control follows the one just opened. */
        const origin = createSnapshotStore(null);
        /** Session whose card should take focus when the dashboard remounts. */
        const pendingFocus = createSnapshotStore(null);
        /** Workspace sections the user expanded; panel switches keep them, a reload resets them. */
        const expandedGroups = createSnapshotStore(new Set());
        /** The last action failure, shown on the page instead of thrown. */
        const notice = createSnapshotStore(null);

        function showNotice(text) {
          notice.set({ text });
        }

        function openSession(sessionId) {
          try {
            if (!uiWorkspace || typeof uiWorkspace.openSession !== 'function') throw new Error('uiWorkspace unavailable');
            uiWorkspace.openSession(sessionId);
            origin.set({ sessionId });
            pendingFocus.set(sessionId);
          } catch (error) {
            origin.set(null);
            showNotice(translate('openFailed'));
          }
        }

        /**
         * Start a New Session in one workspace. `connectWorkspace` reuses the
         * workspace's blank Session or creates one and resolves its id, so the
         * open goes through `openSession` — which records the dashboard origin
         * and therefore keeps the header's back control available here too.
         */
        function startSessionIn(workspaceId) {
          try {
            if (!uiWorkspace) throw new Error('uiWorkspace unavailable');
            if (typeof uiWorkspace.connectWorkspace !== 'function') {
              if (typeof uiWorkspace.startSession === 'function') uiWorkspace.startSession(workspaceId);
              return;
            }
            Promise.resolve(uiWorkspace.connectWorkspace(workspaceId)).then((sessionId) => {
              if (typeof sessionId === 'string' && sessionId !== '') openSession(sessionId);
            }).catch(() => { showNotice(translate('startFailed')); });
          } catch (error) {
            showNotice(translate('startFailed'));
          }
        }

        function backToDashboard() {
          origin.set(null);
          try {
            if (layout && typeof layout.selectPanel === 'function') layout.selectPanel(PANEL_ID);
          } catch (error) {
            showNotice(translate('backFailed'));
          }
        }

        /**
         * Return to the conversation the dashboard was opened over. The session
         * becomes the back control's target, so the loop dashboard → conversation
         * → dashboard stays available.
         */
        function backToConversation(mainSessionId) {
          try {
            if (layout && typeof layout.selectPanel === 'function') layout.selectPanel(null);
            if (mainSessionId) origin.set({ sessionId: mainSessionId });
            else origin.set(null);
          } catch (error) { /* nothing to restore */ }
        }

        function toggleGroup(key) {
          const current = expandedGroups.getSnapshot();
          const next = new Set(current);
          if (next.has(key)) next.delete(key);
          else next.add(key);
          expandedGroups.set(next);
        }

        function StyleTag(props) {
          return h('style', null, props.css);
        }

        function statusText(card, t) {
          if (card.statusKind === 'waiting') {
            if (card.pendingKind === 'approval') return t('statusWaitApproval');
            if (card.pendingKind === 'question') return t('statusWaitQuestion');
            if (card.pendingKind === 'plan-review') return t('statusWaitPlan');
            return t('statusWaitOther');
          }
          if (card.statusKind === 'running') return t('statusRunning');
          if (card.statusKind === 'done') return t('statusDone');
          return t('statusIdle');
        }

        function cardNode(card, t, now, contextMenu) {
          const time = relativeTime(card.updatedAt, now, t);
          const label = statusText(card, t);
          const pinnedLabel = card.pinned ? t('pinned') : '';
          // Right-click (or Shift+F10 / the Menu key) opens the host's own Session
          // menu for this card, so rename/archive/pin/fork stay host-owned.
          const trigger = contextMenu && typeof contextMenu.getTriggerProps === 'function'
            ? contextMenu.getTriggerProps({
              kind: 'session',
              value: { sessionId: card.id, displayTitle: card.title },
            })
            : null;
          return h('button', {
            key: card.id,
            type: 'button',
            className: 'dsh-sd-card' + (card.statusKind === 'running' ? ' is-running' : ''),
            'data-session-id': card.id,
            'aria-label': [card.title, pinnedLabel, label, time].filter(Boolean).join(', '),
            ...(trigger || {}),
            onClick: () => openSession(card.id),
          },
            h('span', { className: 'dsh-sd-card-top' },
              h('i', { className: 'dsh-sd-dot is-' + card.statusKind, 'aria-hidden': 'true' }),
              h('span', { className: 'dsh-sd-card-title', title: card.title }, card.title),
              card.pinned
                ? h('span', { className: 'dsh-sd-pin', title: pinnedLabel, role: 'img', 'aria-label': pinnedLabel },
                  h('svg', {
                    viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', strokeWidth: 1,
                    'aria-hidden': 'true', focusable: 'false',
                  },
                    h('path', {
                      d: 'M9.96976 1.70572L13.1554 3.93629L10.9019 8.12317L11.5158 11.605L10.7192 12.7427L2.52767 7.00693L3.3243 5.86922L6.80612 5.25528L9.96976 1.70572Z',
                      fill: 'currentColor', stroke: 'currentColor', strokeLinejoin: 'round',
                    }),
                    h('path', {
                      d: 'M6.05285 9.47511C6.27284 9.16094 6.70586 9.08458 7.02003 9.30457C7.3342 9.52455 7.41055 9.95757 7.19057 10.2717L3.98587 14.4708L3.21223 13.9291L6.05285 9.47511Z',
                      fill: 'currentColor',
                    })))
                : null),
            h('span', { className: 'dsh-sd-card-foot' },
              h('span', { className: 'dsh-sd-badge is-' + card.statusKind }, label),
              card.tag ? h('span', { className: 'dsh-sd-tag', title: card.tagTitle }, card.tag) : null,
              h('span', { className: 'dsh-sd-card-time' }, time)));
        }

        function stateBlock(t, options) {
          return h('div', {
            className: 'dsh-sd-state' + (options.alert ? ' dsh-sd-state-alert' : ''),
            role: options.alert ? 'alert' : 'status',
            'aria-busy': options.busy ? 'true' : undefined,
          },
            h('div', { className: 'dsh-sd-state-title' }, t(options.title)),
            options.hint ? h('div', null, t(options.hint)) : null);
        }

        function DashboardPage(props) {
          useLocale();
          const t = translate;
          const useSessions = typeof props.useSessions === 'function' ? props.useSessions : () => undefined;
          const useWorkspaces = typeof props.useWorkspaces === 'function' ? props.useWorkspaces : () => undefined;
          const useSessionStatus = typeof props.useSessionStatus === 'function' ? props.useSessionStatus : () => undefined;

          const list = useSessions(IDENTITY);
          const snapshot = useWorkspaces(IDENTITY);
          const statuses = useSessionStatus(IDENTITY);
          const mainSessionId = useSessions(selectMainId);
          const contextMenu = typeof props.useContextMenu === 'function' ? props.useContextMenu() : undefined;
          const expandedKeys = React.useSyncExternalStore(
            expandedGroups.subscribe, expandedGroups.getSnapshot, expandedGroups.getSnapshot,
          );
          const currentNotice = React.useSyncExternalStore(
            notice.subscribe, notice.getSnapshot, notice.getSnapshot,
          );
          const rootRef = React.useRef(null);
          const [, setTick] = React.useState(0);

          React.useEffect(() => {
            const timer = window.setInterval(() => setTick(value => value + 1), TIME_TICK_MS);
            return () => { window.clearInterval(timer); };
          }, []);

          React.useEffect(() => {
            if (!currentNotice) return undefined;
            const timer = window.setTimeout(() => notice.set(null), NOTICE_TTL_MS);
            return () => { window.clearTimeout(timer); };
          }, [currentNotice]);

          // Returning from a session puts the keyboard back on the card that opened it.
          React.useEffect(() => {
            const target = pendingFocus.getSnapshot();
            if (!target) return;
            pendingFocus.set(null);
            const container = rootRef.current;
            if (!container || typeof container.querySelector !== 'function') return;
            let node = null;
            try {
              node = container.querySelector('[data-session-id="' + String(target).replace(/["\\]/g, '\\$&') + '"]');
            } catch (error) {
              node = null;
            }
            if (node && typeof node.focus === 'function') node.focus();
          }, []);

          const model = React.useMemo(
            () => buildModel(list, snapshot, statuses),
            [list, snapshot, statuses],
          );
          const now = Date.now();

          const subtitle = model.runningCount + model.waitingCount > 0
            ? interpolate(t('subtitleActive'), { running: model.runningCount, waiting: model.waitingCount })
            : '';

          const head = h('div', { className: 'dsh-sd-head' },
            h('h1', { className: 'dsh-sd-title' }, t('title')),
            subtitle ? h('div', { className: 'dsh-sd-subtitle' }, subtitle) : null,
            h('div', { className: 'dsh-sd-spacer' }),
            h('button', {
              type: 'button',
              className: 'dsh-sd-ghost',
              title: t('backToConversationHint'),
              onClick: () => backToConversation(mainSessionId),
            },
              h('svg', {
                viewBox: '0 0 24 24', width: 13, height: 13, fill: 'none',
                'aria-hidden': 'true', focusable: 'false',
              }, h('path', {
                d: 'M21 12a8 8 0 1 1-3.2-6.4L21 4v5h-5',
                stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
              })),
              h('span', null, t('backToConversation'))));

          let body;
          if (model.error || model.workspaceState === 'error') {
            body = stateBlock(t, { title: 'errorTitle', hint: 'errorHint', alert: true });
          } else if (model.phase !== 'ready' || model.workspacePhase !== 'ready') {
            body = stateBlock(t, { title: 'loading', busy: true });
          } else if (model.total === 0) {
            body = stateBlock(t, { title: 'emptyTitle', hint: 'emptyHint' });
          } else {
            // The top block is a fixed "recent tasks" window: everything touched
            // in the last day, plus anything still running or waiting so active
            // work never drops out of the summary.
            const recentCards = recentCardsOf(model.allCards, now);
            const topDot = recentCards.some(card => card.statusKind === 'waiting')
              ? 'waiting'
              : recentCards.some(card => card.statusKind === 'running')
                ? 'running'
                : 'idle';
            const top = recentCards.length === 0
              ? null
              : h('section', { className: 'dsh-sd-block is-featured' },
                h('div', { className: 'dsh-sd-block-head' },
                  h('div', { className: 'dsh-sd-block-label' },
                    h('i', { className: 'dsh-sd-dot is-' + topDot, 'aria-hidden': 'true' }),
                    t('blockRecent'))),
                h('div', { className: 'dsh-sd-strip' }, recentCards.map(card => cardNode(card, t, now, contextMenu))));

            const sections = model.groups.map((group) => {
              const expanded = expandedKeys.has(group.key);
              const collapsible = group.cards.length > PAGE_LIMIT;
              const gridId = 'dsh-sd-grid-' + group.key;
              // Same label the host sidebar shows: the automatic first-use
              // workspace reads as the localized default name.
              const sectionTitle = group.title === DEFAULT_WORKSPACE_TITLE
                ? defaultWorkspaceName(t('defaultWorkspace'))
                : group.title;
              return h('section', { className: 'dsh-sd-section', key: group.key },
                h('div', { className: 'dsh-sd-section-head' },
                  h('div', { className: 'dsh-sd-section-title' }, sectionTitle),
                  group.titleSuffix
                    ? h('span', { className: 'dsh-sd-section-suffix', title: group.path }, group.titleSuffix)
                    : null,
                  h('div', { className: 'dsh-sd-section-path', title: group.path }, group.path),
                  h('span', { className: 'dsh-sd-count' }, interpolate(t('sessionsUnit'), { count: group.cards.length })),
                  collapsible
                    ? h('button', {
                      type: 'button',
                      className: 'dsh-sd-expand',
                      'aria-expanded': expanded ? 'true' : 'false',
                      'aria-controls': gridId,
                      onClick: () => toggleGroup(group.key),
                    }, expanded ? t('collapse') : t('expandAll'))
                    : null,
                  h('button', {
                    type: 'button',
                    className: 'dsh-sd-new',
                    title: interpolate(t('newSessionIn'), { workspace: sectionTitle }),
                    'aria-label': interpolate(t('newSessionIn'), { workspace: sectionTitle }),
                    onClick: () => startSessionIn(group.workspaceId),
                  },
                    h('svg', {
                      viewBox: '0 0 16 16', width: 16, height: 16, fill: 'none', strokeWidth: 1,
                      'aria-hidden': 'true', focusable: 'false',
                    },
                      h('path', {
                        d: 'M2.37091 11.2501C1.58745 9.89288 1.32067 8.29835 1.61969 6.76006C1.91872 5.22177 2.76342 3.8433 3.99826 2.87846C5.2331 1.91362 6.77494 1.42737 8.33988 1.50925C9.90482 1.59113 11.3875 2.23562 12.5149 3.32406C13.6425 4.41269 14.3387 5.87206 14.4754 7.4334C14.612 8.99474 14.18 10.5529 13.2587 11.8209C12.3375 13.0888 10.9891 13.9813 9.46194 14.3337C8.18691 14.628 6.85895 14.5294 5.64989 14.0605C5.1712 13.8748 4.76962 13.4932 4.26534 13.3967C3.67413 13.2835 2.95257 13.5598 2.03794 14.3337',
                        stroke: 'currentColor',
                      }),
                      h('path', { d: 'M8 5V11', stroke: 'currentColor' }),
                      h('path', { d: 'M5 8H11', stroke: 'currentColor' })))),
                h('div', {
                  id: gridId,
                  className: 'dsh-sd-grid' + (collapsible && !expanded ? ' is-collapsed' : ''),
                }, (collapsible && !expanded ? group.cards.slice(0, PAGE_LIMIT) : group.cards)
                  .map(card => cardNode(card, t, now, contextMenu))));
            });

            body = h(React.Fragment, null, top, sections);
          }

          return h('div', { className: 'dsh-sd-dash', ref: rootRef },
            h(StyleTag, { css: CSS_PAGE }),
            h('div', { className: 'dsh-sd-inner' },
              head,
              currentNotice ? h('div', { className: 'dsh-sd-notice', role: 'status' }, currentNotice.text) : null,
              body));
        }

        function BackToDashboard(props) {
          useLocale();
          const t = translate;
          const useSessions = typeof props.useSessions === 'function' ? props.useSessions : () => undefined;
          const opened = React.useSyncExternalStore(origin.subscribe, origin.getSnapshot, origin.getSnapshot);
          const mainId = useSessions(selectMainId);
          const armedRef = React.useRef(false);

          // Arm once the opened session is the visible one; a later switch to a
          // different session drops the control so it never outlives its origin.
          React.useEffect(() => {
            if (!opened) {
              armedRef.current = false;
              return;
            }
            if (!mainId) return;
            if (mainId === opened.sessionId) {
              armedRef.current = true;
              return;
            }
            if (armedRef.current) {
              armedRef.current = false;
              origin.set(null);
            }
          }, [opened, mainId]);

          if (!opened || !mainId || opened.sessionId !== mainId) return null;
          return h(React.Fragment, null,
            h(StyleTag, { css: CSS_BACK }),
            h('button', {
              type: 'button',
              className: 'dsh-sd-back',
              title: t('backToDashboardHint'),
              'aria-label': t('backToDashboardHint'),
              onClick: backToDashboard,
            },
              h('svg', {
                viewBox: '0 0 24 24', width: 12, height: 12, fill: 'none',
                'aria-hidden': 'true', focusable: 'false', className: 'dsh-sd-back-icon',
              }, h('path', {
                d: 'M15 5l-7 7 7 7',
                stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
              })),
              h('span', null, t('backToDashboard'))));
        }

        function DashboardIcon(props) {
          const size = props && typeof props.size === 'number' ? props.size : 16;
          return h('svg', {
            viewBox: '0 0 24 24', width: size, height: size, fill: 'none',
            'aria-hidden': 'true', focusable: 'false', style: { display: 'block' },
          },
            h('rect', { x: 3, y: 3, width: 7.5, height: 7.5, rx: 1.8, stroke: 'currentColor', strokeWidth: 1.6 }),
            h('rect', { x: 13.5, y: 3, width: 7.5, height: 7.5, rx: 1.8, stroke: 'currentColor', strokeWidth: 1.6 }),
            h('rect', { x: 3, y: 13.5, width: 7.5, height: 7.5, rx: 1.8, stroke: 'currentColor', strokeWidth: 1.6 }),
            h('rect', { x: 13.5, y: 13.5, width: 7.5, height: 7.5, rx: 1.8, stroke: 'currentColor', strokeWidth: 1.6 }));
        }

        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
        }, DashboardPage)), 'session-dashboard: main panel');

        ctx.effect(() => ctx.slots.inject('conversation.header.leading', () => ctx.slots.register({
          name: 'conversation.header.leading',
        }, BackToDashboard)), 'session-dashboard: conversation back control');

        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 5,
          label: () => translate('panel'),
        }, DashboardIcon)), 'session-dashboard: sidebar entry');
      },
    };
  },
});
