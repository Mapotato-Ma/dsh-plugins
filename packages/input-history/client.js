/**
 * Composer input history — browser half.
 *
 * The composer owns its draft in the shell's Lexical editor, and the public
 * slot face `inputActions.setDraft(text)` replaces that whole draft. This
 * module therefore only needs two things: a record of what was actually sent,
 * and a command that may run while the editor has focus.
 *
 * Recording: the published input state exposes the submit plane. While
 * `phase === 'sending'` the draft still holds the text being sent; a successful
 * send clears it. Observing that transition records exactly the accepted
 * message, and a refused send never clears the draft, so it records nothing.
 *
 * Recalling: two commands are registered in the shortcuts registry
 * (`desktop:windows` / `desktop:macos` only — the registry reserves the arrow
 * keys everywhere else). On Desktop Windows/macOS the native keyboard bridge
 * dispatches commands before local controls and skips the region filter, so
 * `resolve()` must identify the focused composer defensively and return
 * `pass` whenever the target is not one of ours.
 */
window.__ModuleLoader__.load({
  id: '@local/input-history',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'inputHistory';
    const MAX_ENTRIES = 20;
    const MAX_SESSIONS = 50;
    const SESSION_PREFIX = 'dsh.input-history.v1.session.';
    const INDEX_KEY = 'dsh.input-history.v1.index';
    const PENDING_TTL = 800;

    const DICT = {
      zh: {
        previous: '回填上一条消息',
        next: '回填下一条消息',
      },
      en: {
        previous: 'Recall previous message',
        next: 'Recall next message',
      },
    };

    // ---- browser storage (localStorage may be unavailable or full) ----

    function storage() {
      try {
        return window.localStorage || null;
      } catch (error) {
        return null;
      }
    }

    function readJSON(key) {
      const store = storage();
      if (store === null) return null;
      try {
        const raw = store.getItem(key);
        return raw === null ? null : JSON.parse(raw);
      } catch (error) {
        return null;
      }
    }

    function writeJSON(key, value) {
      const store = storage();
      if (store === null) return;
      try {
        store.setItem(key, JSON.stringify(value));
      } catch (error) {
        // A full or read-only storage keeps the in-memory list working for this page.
      }
    }

    function removeKey(key) {
      const store = storage();
      if (store === null) return;
      try {
        store.removeItem(key);
      } catch (error) {
        // Ignore: the index entry is gone even when the payload cannot be removed.
      }
    }

    function readHistory(sessionId) {
      const raw = readJSON(SESSION_PREFIX + sessionId);
      if (!Array.isArray(raw)) return [];
      return raw.filter(entry => typeof entry === 'string' && entry.trim() !== '').slice(-MAX_ENTRIES);
    }

    /** Keep at most MAX_SESSIONS recorded Sessions, newest first. */
    function touchIndex(sessionId) {
      const raw = readJSON(INDEX_KEY);
      const rows = Array.isArray(raw) ? raw.filter(row => row && typeof row.id === 'string') : [];
      const next = [{ id: sessionId, at: Date.now() }]
        .concat(rows.filter(row => row.id !== sessionId))
        .slice(0, MAX_SESSIONS);
      writeJSON(INDEX_KEY, next);
      const kept = new Set(next.map(row => row.id));
      for (const row of rows) {
        if (!kept.has(row.id)) removeKey(SESSION_PREFIX + row.id);
      }
    }

    function remember(sessionId, text) {
      const entries = readHistory(sessionId);
      if (entries.length > 0 && entries[entries.length - 1] === text) {
        touchIndex(sessionId);
        return;
      }
      writeJSON(SESSION_PREFIX + sessionId, entries.concat([text]).slice(-MAX_ENTRIES));
      touchIndex(sessionId);
    }

    // ---- per-session recall cursor and mounted composer registry ----

    /** sessionId -> { index, snapshot, filled } while stepping through history. */
    const navs = new Map();
    /** One entry per mounted composer that contributes a marker element. */
    const instances = new Set();

    function composerRoot(element) {
      if (element === null || element === undefined) return null;
      try {
        if (typeof element.closest === 'function') {
          const card = element.closest('[data-composer-card]');
          if (card !== null) return card;
        }
      } catch (error) {
        // Fall through to the ancestor scan.
      }
      let node = element.parentElement;
      while (node !== null && node !== undefined) {
        try {
          if (typeof node.querySelector === 'function' && node.querySelector('[data-composer-input]') !== null) return node;
        } catch (error) {
          return null;
        }
        node = node.parentElement;
      }
      return null;
    }

    function isVisible(element) {
      try {
        if (typeof element.checkVisibility === 'function') return element.checkVisibility();
        return element.offsetParent !== null;
      } catch (error) {
        return true;
      }
    }

    /** @returns the composer's contenteditable host when the target really is that editor. */
    function editorOf(target) {
      if (target === null || target === undefined) return null;
      try {
        if (typeof target.closest !== 'function') return null;
        const editor = target.closest('[data-composer-input]');
        if (editor === null) return null;
        if (target !== editor && target.isContentEditable !== true) return null;
        return editor;
      } catch (error) {
        return null;
      }
    }

    function instanceFor(target) {
      if (editorOf(target) === null) return null;
      for (const instance of instances) {
        if (instance.root === null) continue;
        if (!isVisible(instance.root)) continue;
        try {
          if (instance.root.contains(target)) return instance;
        } catch (error) {
          // Ignore and keep looking: a detached root must not swallow the key.
        }
      }
      return null;
    }

    function currentDraft(instance) {
      return typeof instance.draft === 'string' ? instance.draft : '';
    }

    function applyDraft(instance, text) {
      if (instance.actions === undefined || typeof instance.actions.setDraft !== 'function') return false;
      try {
        instance.actions.setDraft(text);
      } catch (error) {
        return false;
      }
      instance.draft = text;
      instance.pending = { text, at: Date.now() };
      return true;
    }

    function canRecallPrevious(instance) {
      if (instance.phase !== undefined && instance.phase !== 'plain') return false;
      const draft = currentDraft(instance);
      const nav = navs.get(instance.sessionId);
      // Stepping inside a recall may leave the filled entry in the draft; only a
      // draft the user wrote themselves blocks the shortcut.
      if (nav !== undefined && nav.filled === draft) return nav.index > 0;
      if (draft.trim() !== '') return false;
      return readHistory(instance.sessionId).length > 0;
    }

    function recallPrevious(instance) {
      if (instance.phase !== undefined && instance.phase !== 'plain') return false;
      const draft = currentDraft(instance);
      let nav = navs.get(instance.sessionId);
      if (nav !== undefined && nav.filled !== draft) {
        navs.delete(instance.sessionId);
        nav = undefined;
      }
      if (nav === undefined) {
        if (draft.trim() !== '') return false;
        const entries = readHistory(instance.sessionId);
        if (entries.length === 0) return false;
        const index = entries.length - 1;
        const started = { index, snapshot: draft, filled: entries[index] };
        if (!applyDraft(instance, started.filled)) return false;
        navs.set(instance.sessionId, started);
        return true;
      }
      if (nav.index <= 0) return false;
      const entries = readHistory(instance.sessionId);
      const index = Math.min(nav.index - 1, entries.length - 1);
      if (index < 0) return false;
      if (!applyDraft(instance, entries[index])) return false;
      nav.index = index;
      nav.filled = entries[index];
      return true;
    }

    function canRecallNext(instance) {
      if (instance.phase !== undefined && instance.phase !== 'plain') return false;
      const nav = navs.get(instance.sessionId);
      if (nav === undefined) return false;
      return nav.filled === currentDraft(instance);
    }

    function recallNext(instance) {
      if (instance.phase !== undefined && instance.phase !== 'plain') return false;
      const nav = navs.get(instance.sessionId);
      if (nav === undefined) return false;
      if (nav.filled !== currentDraft(instance)) {
        navs.delete(instance.sessionId);
        return false;
      }
      const entries = readHistory(instance.sessionId);
      if (nav.index < entries.length - 1) {
        const index = nav.index + 1;
        if (!applyDraft(instance, entries[index])) return false;
        nav.index = index;
        nav.filled = entries[index];
        return true;
      }
      navs.delete(instance.sessionId);
      return applyDraft(instance, typeof nav.snapshot === 'string' ? nav.snapshot : '');
    }

    // ---- slot component: one invisible marker inside each composer card ----

    function HistoryMarker(props) {
      const sessionId = props.sessionId;
      const inputActions = props.inputActions;
      const useInput = props.useInput;
      const markerRef = React.useRef(null);
      const stateRef = React.useRef({
        sessionId: typeof sessionId === 'string' ? sessionId : '',
        actions: inputActions,
        root: null,
        draft: '',
        phase: undefined,
        pending: null,
      });

      const subscribe = typeof useInput === 'function' ? useInput : null;
      const draft = subscribe === null ? undefined : subscribe(state => state.draft);
      const phase = subscribe === null ? undefined : subscribe(state => state.phase);

      // Mirror the newest render into the instance the shortcut reads.
      const instance = stateRef.current;
      instance.sessionId = typeof sessionId === 'string' ? sessionId : instance.sessionId;
      instance.actions = inputActions;
      if (phase !== undefined) instance.phase = phase;
      if (typeof draft === 'string') {
        const pending = instance.pending;
        // A recall holds its optimistic value until the editor publishes it, so
        // two fast presses cannot read the pre-recall draft. A recall the editor
        // rejected expires instead of masking later edits.
        if (pending === null || pending.text === draft || Date.now() - pending.at > PENDING_TTL) {
          instance.pending = null;
          instance.draft = draft;
        }
      }

      React.useEffect(() => {
        const element = markerRef.current;
        if (element === null || element === undefined) return undefined;
        if (instance.sessionId === '') return undefined;
        instance.root = composerRoot(element);
        instances.add(instance);
        navs.delete(instance.sessionId);
        return () => {
          instances.delete(instance);
          navs.delete(instance.sessionId);
        };
      }, [instance, sessionId]);

      // Record an accepted send: the submit phase leaves `sending` with a cleared draft.
      const previousPhase = React.useRef(phase);
      const candidate = React.useRef(null);
      React.useEffect(() => {
        const previous = previousPhase.current;
        if (phase === 'sending' && previous !== 'sending' && typeof draft === 'string' && draft.trim() !== '') {
          candidate.current = draft;
        }
        if (previous === 'sending' && phase !== 'sending') {
          const sent = candidate.current;
          candidate.current = null;
          const cleared = draft === undefined || draft === '';
          if (sent !== null && cleared && instance.sessionId !== '') {
            remember(instance.sessionId, sent);
            navs.delete(instance.sessionId);
          }
        }
        previousPhase.current = phase;
      }, [draft, phase, instance]);

      return h('span', { ref: markerRef, hidden: true, 'aria-hidden': 'true', 'data-input-history': '' });
    }

    return {
      inject: ['slots', 'locale', 'shortcuts'],
      apply(ctx) {
        ctx.effect(
          () => ctx.locale.register(NS, { zh: DICT.zh, en: DICT.en }),
          'input-history: dictionaries',
        );

        const translate = (() => {
          try {
            const bound = ctx.locale.bind(NS);
            if (typeof bound === 'function') return key => { try { return bound(key) } catch (error) { return key } };
          } catch (error) {
            // Fall through to the literal keys.
          }
          return key => key;
        })();

        ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
          name: 'conversation.input.overlay',
          id: 'input-history',
          order: 90,
          locale: NS,
        }, HistoryMarker));

        const binding = { code: 'ArrowUp', modifiers: ['alt'] };
        const bindingDown = { code: 'ArrowDown', modifiers: ['alt'] };

        // A future build could reserve Alt+ArrowUp for another command; the
        // registry throws on conflicting defaults, and that must not take the
        // whole client bundle down.
        const registerShortcut = (command, effectLabel) => {
          ctx.effect(() => {
            try {
              return ctx.shortcuts.register(command);
            } catch (error) {
              console.warn('[input-history] shortcut registration refused', error);
              return () => {};
            }
          }, effectLabel);
        };

        registerShortcut({
          id: 'input.history.previous',
          label: () => translate('previous'),
          aliases: ['input history', 'recall message', 'previous message', '上一条', '输入历史'],
          defaults: {
            'desktop:windows': binding,
            'desktop:macos': binding,
          },
          regions: ['editable'],
          modals: [],
          resolve: (context) => {
            const instance = instanceFor(context.target);
            if (instance === null) return { status: 'pass' };
            if (!canRecallPrevious(instance)) return { status: 'pass' };
            return { status: 'handled', run: () => { recallPrevious(instance) } };
          },
        }, 'input-history: recall previous');

        registerShortcut({
          id: 'input.history.next',
          label: () => translate('next'),
          aliases: ['input history', 'next message', '下一条', '输入历史'],
          defaults: {
            'desktop:windows': bindingDown,
            'desktop:macos': bindingDown,
          },
          regions: ['editable'],
          modals: [],
          resolve: (context) => {
            const instance = instanceFor(context.target);
            if (instance === null) return { status: 'pass' };
            if (!canRecallNext(instance)) return { status: 'pass' };
            return { status: 'handled', run: () => { recallNext(instance) } };
          },
        }, 'input-history: recall next');
      },
    };
  },
});
