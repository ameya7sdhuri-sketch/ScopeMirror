/* ScopeMirror — DOM Wiring & UI Controller */
(function (global) {
  'use strict';

  var State = global.ScopeMirrorState;
  var Rules = global.ScopeMirrorRules;
  var Copilot = global.ScopeMirrorCopilot;

  var appState = {
    profile: null,
    clients: [],
    activeClientId: null,
    centerMode: 'radar',
    activeSignalTab: 'unclear',
    selectedDecisionId: null,
    linkedPhrase: null,
    currentCopilotSuggestion: null,
    selectedAgreementId: null,
    serverAiAvailable: false
  };

  function el(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getActiveClient() {
    var found = appState.clients.find(function (c) { return c.id === appState.activeClientId; });
    return found || appState.clients[0];
  }

  function persistWorkspace(statusLabel) {
    State.saveWorkspace({
      clients: appState.clients,
      activeClientId: appState.activeClientId
    });
    var saveText = el('local-save-text');
    if (saveText) {
      saveText.textContent = statusLabel || 'Saved locally';
    }
  }

  function updateServerAiBadges() {
    var topBtn = el('btn-ai-settings');
    var cpBtn = el('btn-copilot-connect-ai');
    if (topBtn) {
      topBtn.textContent = appState.serverAiAvailable ? 'Gemini Server ✓' : 'Server Fallback';
    }
    if (cpBtn) {
      cpBtn.textContent = appState.serverAiAvailable ? 'Gemini ✓' : 'Fallback';
    }
  }

  /* =========================================================
     PORTAL / WORKSPACE ROUTING
     ========================================================= */
  function showPortal() {
    el('portal-view').classList.remove('hidden');
    el('workspace-view').classList.add('hidden');
  }

  function showWorkspace() {
    el('portal-view').classList.add('hidden');
    el('workspace-view').classList.remove('hidden');
    renderProfileHeader();
    renderAll();
  }

  function renderProfileHeader() {
    if (!appState.profile) return;
    el('freelancer-display-name').textContent = appState.profile.name;
    el('freelancer-display-meta').textContent = appState.profile.role;
    updateServerAiBadges();
  }

  /* =========================================================
     LEFT SIDEBAR: MINIMAL CLIENT LIST
     ========================================================= */
  function renderClientList() {
    var query = (el('client-search').value || '').trim().toLowerCase();
    var container = el('client-list-items');
    container.innerHTML = '';

    var filtered = appState.clients.filter(function (c) {
      return !query ||
        c.name.toLowerCase().indexOf(query) !== -1 ||
        c.project.toLowerCase().indexOf(query) !== -1 ||
        c.domain.toLowerCase().indexOf(query) !== -1;
    });

    if (filtered.length === 0) {
      container.innerHTML = '<p style="font-size:12.5px; color:var(--color-on-surface-muted); margin:6px 0;">No matching client threads.</p>';
      return;
    }

    filtered.forEach(function (c) {
      var signals = Rules.computeLiveSignals(c);
      var isActive = c.id === appState.activeClientId;
      var dotColor = signals.dotClass === 'dot-error'
        ? 'var(--color-error)'
        : (signals.dotClass === 'dot-warning' ? 'var(--color-warning)' : 'var(--color-success)');

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'client-item' + (isActive ? ' active' : '');
      btn.addEventListener('click', function () {
        appState.activeClientId = c.id;
        appState.selectedDecisionId = null;
        appState.linkedPhrase = null;
        appState.currentCopilotSuggestion = null;
        appState.selectedAgreementId = null;
        persistWorkspace();
        closeDrawers();
        renderAll();
      });

      btn.innerHTML =
        '<div class="client-item-top">' +
          '<span class="client-item-name">' + escapeHtml(c.name) + '</span>' +
          '<span class="stamp-dot" style="background:' + dotColor + ';" aria-hidden="true"></span>' +
        '</div>' +
        '<p class="client-item-proj">' + escapeHtml(c.project) + '</p>';

      container.appendChild(btn);
    });
  }

  /* =========================================================
     CENTER: HEADER & HIGHLIGHTED CLIENT MESSAGE
     ========================================================= */
  function renderCenterHeaderAndMessage() {
    var c = getActiveClient();

    el('active-project-title').textContent = c.name + ' — ' + c.project;
    el('active-domain-tag').textContent = c.domain;
    el('active-project-meta').textContent = '';

    var phrases = (c.vaguePhrases || []).slice().sort(function (a, b) {
      return b.length - a.length;
    });
    el('vague-count-stamp').textContent = '';

    var rendered = escapeHtml(c.rawMessage || '');
    phrases.forEach(function (phrase) {
      var safePhrase = escapeHtml(phrase);
      if (!safePhrase) return;
      var activeCls = appState.linkedPhrase === phrase ? ' linked-active' : '';
      var spanHtml = '<span class="vague-phrase' + activeCls + '" role="button" tabindex="0" data-phrase="' + safePhrase + '">' + safePhrase + '</span>';
      rendered = rendered.replace(safePhrase, spanHtml);
    });

    var msgBox = el('pasted-message-box');
    msgBox.innerHTML = rendered;
    msgBox.querySelectorAll('.vague-phrase').forEach(function (node) {
      function triggerLink() {
        linkSourcePhrase(node.getAttribute('data-phrase'));
      }
      node.addEventListener('click', triggerLink);
      node.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          triggerLink();
        }
      });
    });
  }

  function linkSourcePhrase(phrase) {
    appState.linkedPhrase = phrase;
    appState.activeSignalTab = 'unclear';
    renderCenterHeaderAndMessage();
    renderExpectationTwin();
    renderSignals();

    var list = el('signals-feed-list');
    list.classList.remove('pulse-highlight');
    void list.offsetWidth;
    list.classList.add('pulse-highlight');
  }

  /* =========================================================
     CENTER MODE 1: EXPECTATION TWIN & DECISION RADAR
     ========================================================= */
  function renderExpectationTwin() {
    var c = getActiveClient();
    var container = el('twin-cards');
    container.innerHTML = '';

    (c.twins || []).forEach(function (tw, idx) {
      var isApproved = tw.status === 'Approved';
      var isLinked = appState.linkedPhrase && tw.linkedPhrase && tw.linkedPhrase.toLowerCase() === appState.linkedPhrase.toLowerCase();
      var card = document.createElement('article');
      card.className = 'twin-card' + (isApproved ? '' : ' flagged') + (isLinked ? ' pulse-highlight' : '');

      var originCls = (tw.origin || '').indexOf('AI') !== -1 ? 'stamp-ai' : ((tw.origin || '').indexOf('Rule') !== -1 ? 'stamp-warning' : 'stamp-success');
      var statusCls = isApproved ? 'stamp-success' : 'stamp-error';

      card.innerHTML =
        '<div class="twin-card-top">' +
          '<p class="twin-quote" style="margin:0; min-width:0;">' + escapeHtml(tw.clientWords) + '</p>' +
          '<button type="button" class="stamp ' + statusCls + '" data-action="toggle-twin">' +
            (isApproved ? 'Approved' : 'Approve') +
          '</button>' +
        '</div>' +
        '<input id="twin-input-' + idx + '" class="input" type="text" aria-label="Freelancer view" value="' + escapeHtml(tw.freelancerView) + '" style="background:var(--color-surface); font-size:13px;">' +
        '<div class="twin-meta-row">' +
          '<span class="stamp ' + originCls + '">' + escapeHtml(tw.origin || 'Manual') + '</span>' +
          '<button type="button" class="btn btn-ghost btn-xs" data-action="remove-twin" style="color:var(--color-on-surface-muted);">Remove</button>' +
        '</div>';

      card.querySelector('[data-action="toggle-twin"]').addEventListener('click', function () {
        tw.status = isApproved ? 'Flagged' : 'Approved';
        if (tw.status === 'Approved') tw.origin = 'Human Confirmed';
        persistWorkspace();
        renderAll();
      });

      card.querySelector('#twin-input-' + idx).addEventListener('change', function (ev) {
        tw.freelancerView = ev.target.value;
        persistWorkspace();
        renderReplyComposerIfAuto();
      });

      card.querySelector('[data-action="remove-twin"]').addEventListener('click', function () {
        c.twins.splice(idx, 1);
        persistWorkspace();
        renderAll();
      });

      container.appendChild(card);
    });
  }

  function renderDecisionRadar() {
    var c = getActiveClient();
    var container = el('radar-cards');
    container.innerHTML = '';

    var ranked = Rules.rankDecisions(c.radar || []);
    ranked.forEach(function (d) {
      var timing = Rules.computeDecisionTiming(d.reversibility, d.dependencies);
      var revLabel = Rules.reversibilityLabel(d.reversibility);
      var timingCls = timing === 'Decide early'
        ? 'stamp-error'
        : (timing === 'Decide soon' ? 'stamp-warning' : 'stamp-success');

      var row = document.createElement('article');
      row.className = 'radar-row' + (appState.selectedDecisionId === d.id ? ' selected' : '');

      row.innerHTML =
        '<div style="min-width:0; flex:1;">' +
          '<div class="radar-title-row">' +
            '<span class="radar-title">' + escapeHtml(d.title) + '</span>' +
            '<span class="stamp ' + timingCls + '">' + escapeHtml(timing) + '</span>' +
            '<span class="stamp">' + escapeHtml(revLabel) + '</span>' +
          '</div>' +
          '<p class="radar-deps">' + escapeHtml(d.dependencies || 'No dependencies') + ' · ' + escapeHtml(d.deadline || 'TBD') + '</p>' +
        '</div>' +
        '<div class="radar-actions">' +
          '<button type="button" class="btn btn-sm ' + (d.approved ? 'btn-secondary' : 'btn-primary') + '" data-action="toggle-decision">' +
            (d.approved ? 'Confirmed ✓' : 'Confirm') +
          '</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" data-action="ask-decision">Ask Client</button>' +
        '</div>';

      row.querySelector('[data-action="toggle-decision"]').addEventListener('click', function () {
        d.approved = !d.approved;
        if (d.approved) d.origin = 'Human Confirmed';
        persistWorkspace();
        renderAll();
      });

      row.querySelector('[data-action="ask-decision"]').addEventListener('click', function () {
        var ta = el('reply-composer-textarea');
        var question = '• Could we confirm "' + d.title + '" by ' + (d.deadline || 'this week') + '? (' + timing + ' — impacts ' + (d.dependencies || 'downstream tasks') + ')';
        if (ta.value.indexOf(d.title) === -1) {
          ta.value = ta.value.trim() + '\n\n' + question;
          c.replyDraft = ta.value;
          persistWorkspace('Added to Reply');
        }
        el('reply-copy-status').textContent = 'Added decision prompt to reply';
      });

      container.appendChild(row);
    });
  }

  /* =========================================================
     CENTER MODE 2: SCOPE EXCHANGE ENGINE (100% BASELINE MATH)
     ========================================================= */
  function renderScopeExchange() {
    var c = getActiveClient();
    var calc = Rules.calculateScopeExchange(c);

    el('scope-incoming-label').textContent =
      calc.baselineUsedPct + '% Baseline + ' + calc.incomingTitle + ' (+' + calc.incomingPct + '%)';
    el('scope-overflow-badge').textContent = calc.effectivePct + '% / ' + calc.effectiveLimitPct + '%';
    el('scope-overflow-badge').style.color = calc.isBalanced ? 'var(--color-success)' : 'var(--color-error)';

    el('scope-fill-base').style.width = calc.baseBarPct + '%';
    el('scope-fill-over').style.width = calc.overBarPct + '%';

    el('scope-base-legend').textContent = '100% Baseline';
    var noteEl = el('scope-overflow-note');
    if (calc.overCapacityPct > 0 && !calc.tradeoffSelected) {
      noteEl.textContent = 'OVER 100% BY +' + calc.overCapacityPct + '% — CHOOSE A TRADE-OFF';
      noteEl.style.color = 'var(--color-error)';
    } else if (calc.overCapacityPct > 0 && !calc.isBalanced) {
      noteEl.textContent = 'STILL ' + calc.effectivePct + '% (>100%) — ADJUST TRADE-OFF';
      noteEl.style.color = 'var(--color-error)';
    } else if (calc.overCapacityPct > 0) {
      noteEl.textContent = 'BALANCED: ' + calc.badgeLabel.toUpperCase();
      noteEl.style.color = 'var(--color-success)';
    } else {
      noteEl.textContent = 'WITHIN 100% BASELINE';
      noteEl.style.color = 'var(--color-success)';
    }

    // Baseline items as % share of 100% baseline
    el('scope-baseline-sum').textContent = calc.baselineUsedPct + '% (' + calc.baselineUsed + ' pts)';
    var baseList = el('scope-baseline-list');
    baseList.innerHTML = '';
    (c.baselineItems || []).forEach(function (item) {
      var itemPct = Math.round(((Number(item.points) || 0) / calc.baselineCapacity) * 100);
      var row = document.createElement('div');
      row.className = 'scope-line-item';
      row.innerHTML =
        '<span>' + escapeHtml(item.title) + '</span>' +
        '<span class="font-mono tabular-nums" style="color:var(--color-on-surface-muted);">' + itemPct + '% (' + item.points + ' pts)</span>';
      baseList.appendChild(row);
    });

    el('incoming-title-input').value = c.incomingRequest ? c.incomingRequest.title : '';
    el('incoming-pts-input').value = c.incomingRequest ? c.incomingRequest.points : 0;
    el('baseline-cap-input').value = c.baselineCapacity || 30;

    var swapSel = el('swap-item-select');
    swapSel.innerHTML = '';
    (c.baselineItems || []).forEach(function (item) {
      var itemPct = Math.round(((Number(item.points) || 0) / calc.baselineCapacity) * 100);
      var opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = item.title + ' (-' + itemPct + '%)';
      if (item.id === c.swapItemId) opt.selected = true;
      swapSel.appendChild(opt);
    });
    el('swap-picker-wrap').classList.toggle('hidden', c.selectedTradeoff !== 'swap');

    // 4 Mandatory Trade-Off Choices
    var grid = el('scope-tradeoff-grid');
    grid.innerHTML = '';
    State.TRADEOFF_OPTIONS.forEach(function (opt) {
      var isSelected = opt.id === c.selectedTradeoff;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tradeoff-card' + (isSelected ? ' active' : '');
      btn.innerHTML =
        '<div class="tradeoff-card-head">' +
          '<span class="tradeoff-title">' + escapeHtml(opt.title) + '</span>' +
          '<span class="stamp ' + (isSelected ? 'stamp-success' : '') + '">' + (isSelected ? 'Selected' : 'Choose') + '</span>' +
        '</div>' +
        '<p class="tradeoff-desc">' + escapeHtml(opt.desc) + '</p>';
      btn.addEventListener('click', function () {
        c.selectedTradeoff = opt.id;
        persistWorkspace();
        renderScopeExchange();
        renderReplyComposerIfAuto();
      });
      grid.appendChild(btn);
    });

    var saveSnapBtn = el('btn-save-snapshot');
    var mustPickTradeoff = calc.tradeoffRequired && !calc.tradeoffSelected;
    saveSnapBtn.disabled = mustPickTradeoff;
    saveSnapBtn.style.opacity = mustPickTradeoff ? '0.55' : '1';
    saveSnapBtn.style.cursor = mustPickTradeoff ? 'not-allowed' : 'pointer';

    var selectedOpt = State.TRADEOFF_OPTIONS.find(function (o) { return o.id === c.selectedTradeoff; });
    el('scope-version-preview').textContent = selectedOpt
      ? ('v' + ((c.snapshots || []).length + 1) + ' Proposed: ' + selectedOpt.shortTitle + ' (' + calc.effectivePct + '% / ' + calc.effectiveLimitPct + '%)')
      : ('Trade-Off Required (+' + calc.overCapacityPct + '% over 100%)');
    el('scope-version-sub').textContent = calc.tradeoffSummary;

    var snapRow = el('scope-snapshots-row');
    snapRow.innerHTML = '';
    (c.snapshots || []).forEach(function (snap, idx) {
      var card = document.createElement('article');
      card.className = 'snapshot-card';
      card.innerHTML =
        '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">' +
          '<span class="font-mono" style="font-size:12px; font-weight:600;">' + escapeHtml(snap.label) + '</span>' +
          '<span class="stamp stamp-success tabular-nums">' + escapeHtml(snap.pointsLabel) + '</span>' +
        '</div>' +
        '<p style="margin:0; font-size:12.5px; color:var(--color-on-surface-subtle);">' + escapeHtml(snap.summary) + '</p>' +
        '<div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:6px; padding-top:6px; border-top:1px solid var(--color-outline-variant);">' +
          '<span class="font-mono" style="font-size:11px; color:var(--color-on-surface-muted);">' + escapeHtml(snap.date) + '</span>' +
          '<button type="button" class="stamp ' + (snap.clientApproved ? 'stamp-success' : 'stamp-warning') + '" data-action="toggle-client-ack">' +
            (snap.clientApproved ? 'Client Confirmed' : 'Client Confirmation Pending') +
          '</button>' +
        '</div>';

      card.querySelector('[data-action="toggle-client-ack"]').addEventListener('click', function () {
        if (idx === 0) return;
        snap.clientApproved = !snap.clientApproved;
        persistWorkspace();
        renderScopeExchange();
      });

      snapRow.appendChild(card);
    });
  }

  /* =========================================================
     RIGHT PANEL: LIVE SIGNALS & SCOPED CO-PILOT
     ========================================================= */
  function renderSignals() {
    var c = getActiveClient();
    var signals = Rules.computeLiveSignals(c);

    el('sig-tab-unclear').textContent = 'Unclear (' + signals.unresolvedUnclearCount + ')';
    el('sig-tab-inputs').textContent = 'Blockers (' + signals.unresolvedInputsCount + ')';
    el('sig-tab-open').textContent = 'Decisions (' + signals.openDecisionCount + ')';

    ['unclear', 'inputs', 'open'].forEach(function (tabKey) {
      el('sig-tab-' + tabKey).classList.toggle('active', appState.activeSignalTab === tabKey);
    });

    var list = el('signals-feed-list');
    list.innerHTML = '';

    if (appState.activeSignalTab === 'open') {
      if (signals.openDecisions.length === 0) {
        list.innerHTML = '<div class="signal-item">All decisions confirmed.</div>';
        return;
      }
      signals.openDecisions.forEach(function (d) {
        var item = document.createElement('div');
        item.className = 'signal-item';
        item.innerHTML =
          '<div style="min-width:0;">' +
            '<strong style="display:block; font-size:12.5px;">' + escapeHtml(d.title) + '</strong>' +
            '<span class="font-mono" style="font-size:11px; color:var(--color-on-error-container);">' +
              escapeHtml(Rules.computeDecisionTiming(d.reversibility, d.dependencies)) + ' · ' + escapeHtml(d.dependencies || '') +
            '</span>' +
          '</div>' +
          '<button type="button" class="btn btn-secondary btn-xs" data-action="focus-decision">Inspect</button>';
        item.querySelector('[data-action="focus-decision"]').addEventListener('click', function () {
          appState.selectedDecisionId = d.id;
          switchCenterMode('radar');
          renderDecisionRadar();
          closeDrawers();
        });
        list.appendChild(item);
      });
      return;
    }

    var arr = appState.activeSignalTab === 'unclear' ? signals.unclear : signals.inputs;
    if (arr.length === 0) {
      list.innerHTML = '<div class="signal-item">No items flagged in this category.</div>';
      return;
    }

    arr.forEach(function (sig) {
      var isLinked = appState.linkedPhrase && sig.phrase && sig.phrase.toLowerCase() === appState.linkedPhrase.toLowerCase();
      var item = document.createElement('div');
      item.className = 'signal-item' + (isLinked ? ' pulse-highlight' : '');
      item.style.opacity = sig.resolved ? '0.62' : '1';
      item.innerHTML =
        '<span style="text-decoration:' + (sig.resolved ? 'line-through' : 'none') + ';">' + escapeHtml(sig.text) + '</span>' +
        '<button type="button" class="btn btn-secondary btn-xs" data-action="toggle-sig">' +
          (sig.resolved ? 'Reopen' : 'Resolve') +
        '</button>';

      item.querySelector('[data-action="toggle-sig"]').addEventListener('click', function () {
        sig.resolved = !sig.resolved;
        persistWorkspace();
        renderClientList();
        renderCenterHeaderAndMessage();
        renderSignals();
      });
      list.appendChild(item);
    });
  }

  function renderCopilot() {
    var c = getActiveClient();
    var originTag = el('copilot-origin-tag');
    if (!appState.currentCopilotSuggestion) {
      var signals = Rules.computeLiveSignals(c);
      var topDecision = (signals.openDecisions && signals.openDecisions[0]) ? signals.openDecisions[0].title : 'core layout/architecture';
      originTag.classList.add('hidden');
      el('copilot-suggestion-text').textContent = 'Select a prompt or ask about ' + c.name + '.';
      appState.currentCopilotSuggestion = {
        isIdle: true,
        label: '',
        text: 'Select a prompt or ask about ' + c.name + '.',
        replySnippet: 'Alignment check on ' + c.project + ': Let us confirm "' + topDecision + '" before locking the timeline.',
        workspacePatch: { type: 'signal_unclear', payload: 'Confirm early boundary on: ' + topDecision }
      };
      return;
    }
    originTag.classList.toggle('hidden', Boolean(appState.currentCopilotSuggestion.isIdle));
    originTag.textContent = appState.currentCopilotSuggestion.label;
    el('copilot-suggestion-text').textContent = appState.currentCopilotSuggestion.text;
  }

  /* =========================================================
     BOTTOM DOCKED REPLY COMPOSER
     ========================================================= */
  function renderReplyComposer(forceRebuild) {
    var c = getActiveClient();
    var ta = el('reply-composer-textarea');
    if (forceRebuild || !c.replyDraft) {
      c.replyDraft = Rules.assembleReplyDraft(c, appState.profile);
    }
    ta.value = c.replyDraft;
  }

  function renderReplyComposerIfAuto() {
    var c = getActiveClient();
    c.replyDraft = Rules.assembleReplyDraft(c, appState.profile);
    el('reply-composer-textarea').value = c.replyDraft;
    persistWorkspace();
  }

  /* =========================================================
     CENTER MODE 4: CLIENT READINESS SIMULATOR
     ========================================================= */
  function renderReadiness() {
    var c = getActiveClient();
    var r = Rules.calculateReadiness(c);

    el('readiness-score').textContent = r.pct + '%';
    el('readiness-count').textContent = r.done + ' of ' + r.total + ' ready';
    el('readiness-bar').style.width = r.pct + '%';
    el('readiness-bar').style.backgroundColor = r.pct >= 85
      ? 'var(--color-success)'
      : (r.pct >= 50 ? 'var(--color-warning)' : 'var(--color-error)');

    var badge = el('readiness-status-badge');
    badge.className = 'stamp ' + r.statusClass;
    badge.textContent = r.statusLabel;
    el('readiness-impact').textContent = r.impactText;

    var list = el('readiness-checklist');
    list.innerHTML = '';
    r.tasks.forEach(function (task) {
      var row = document.createElement('div');
      row.className = 'checklist-row';
      row.innerHTML =
        '<div class="checklist-left">' +
          '<input type="checkbox" id="rd-' + escapeHtml(task.id) + '" ' + (task.completed ? 'checked' : '') + '>' +
          '<div style="min-width:0;">' +
            '<label for="rd-' + escapeHtml(task.id) + '" style="font-weight:500; cursor:pointer; text-decoration:' + (task.completed ? 'line-through' : 'none') + '; color:' + (task.completed ? 'var(--color-on-surface-muted)' : 'var(--color-on-surface)') + ';">' + escapeHtml(task.title) + '</label>' +
            (task.note ? '<p style="margin:2px 0 0; font-size:12px; color:var(--color-on-surface-subtle);">' + escapeHtml(task.note) + '</p>' : '') +
          '</div>' +
        '</div>' +
        '<div style="display:flex; align-items:center; gap:6px;">' +
          '<span class="font-mono" style="font-size:11px; color:var(--color-on-surface-muted);">' + escapeHtml(task.due || 'TBD') + '</span>' +
          '<span class="stamp ' + (task.completed ? 'stamp-success' : 'stamp-warning') + '">' + (task.completed ? 'Ready' : 'Pending') + '</span>' +
        '</div>';

      row.querySelector('input[type="checkbox"]').addEventListener('change', function (ev) {
        task.completed = ev.target.checked;
        persistWorkspace();
        renderReadiness();
        renderAgreementOverview();
      });
      list.appendChild(row);
    });
  }

  /* =========================================================
     CENTER MODE 5: RESPONSIBILITY DEBT METER
     ========================================================= */
  var RESP_STATUSES = ['Pending', 'In Progress', 'Blocked', 'Completed'];

  function respStampClass(status) {
    if (status === 'Completed') return 'stamp-success';
    if (status === 'In Progress') return 'stamp-ai';
    if (status === 'Blocked' || status === 'Overdue') return 'stamp-error';
    return 'stamp-warning';
  }

  function renderResponsibilityColumn(items, containerEl) {
    containerEl.innerHTML = '';
    items.forEach(function (item) {
      var card = document.createElement('article');
      card.className = 'resp-card';
      card.innerHTML =
        '<div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">' +
          '<strong style="font-size:13.5px; color:var(--color-on-surface);">' + escapeHtml(item.task) + '</strong>' +
          '<button type="button" class="stamp ' + respStampClass(item.status) + '" data-action="cycle-resp" title="Click to update status">' + escapeHtml(item.status) + '</button>' +
        '</div>' +
        '<div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:6px; font-size:12px; color:var(--color-on-surface-subtle);">' +
          '<span>' + escapeHtml(item.dependency || '') + '</span>' +
          '<span class="font-mono" style="font-size:11px; color:var(--color-on-surface-muted);">' + escapeHtml(item.due || 'TBD') + '</span>' +
        '</div>';

      card.querySelector('[data-action="cycle-resp"]').addEventListener('click', function () {
        var idx = RESP_STATUSES.indexOf(item.status);
        item.status = RESP_STATUSES[(idx + 1) % RESP_STATUSES.length];
        persistWorkspace();
        renderResponsibilities();
        renderAgreementOverview();
      });
      containerEl.appendChild(card);
    });
  }

  function renderResponsibilities() {
    var c = getActiveClient();
    var debt = Rules.calculateResponsibilityDebt(c);
    el('resp-total').textContent = String(debt.total);
    el('resp-done').textContent = String(debt.completed);
    el('resp-pending').textContent = String(debt.pending);
    el('resp-blocking').textContent = String(debt.blocking);

    renderResponsibilityColumn(debt.clientTasks, el('resp-client-list'));
    renderResponsibilityColumn(debt.freelancerTasks, el('resp-freelancer-list'));
  }

  /* =========================================================
     CENTER MODE 6: PROJECT REALITY OVERVIEW & AGREEMENT HISTORY
     ========================================================= */
  function renderAgreementOverview() {
    var c = getActiveClient();
    var ov = Rules.calculateProjectReality(c);

    el('ov-readiness').textContent = ov.readiness.pct + '%';
    el('ov-decisions').textContent = ov.confirmedDecisions + '/' + ov.totalDecisions;
    el('ov-debt').textContent = String(ov.debt.pending);
    el('ov-scope').textContent = ov.scope.effectivePct + '%';

    var healthRows = [
      { label: 'Client Preparation', pct: ov.readiness.pct, note: ov.readiness.done + '/' + ov.readiness.total + ' ready', color: ov.readiness.pct >= 85 ? 'var(--color-success)' : 'var(--color-warning)' },
      { label: 'Decisions Locked', pct: ov.decisionPct, note: ov.confirmedDecisions + '/' + ov.totalDecisions + ' confirmed', color: ov.decisionPct === 100 ? 'var(--color-success)' : 'var(--color-primary)' },
      { label: 'Responsibility Progress', pct: ov.debtClearPct, note: ov.debt.completed + '/' + ov.debt.total + ' completed', color: ov.debt.blocking > 0 ? 'var(--color-error)' : 'var(--color-primary)' },
      { label: 'Scope Stability', pct: ov.scopeStabilityPct, note: ov.scope.badgeLabel, color: ov.scope.isBalanced ? 'var(--color-success)' : 'var(--color-error)' }
    ];

    var barsEl = el('ov-health-bars');
    barsEl.innerHTML = '';
    healthRows.forEach(function (row) {
      var wrap = document.createElement('div');
      wrap.className = 'health-row';
      wrap.innerHTML =
        '<div class="health-row-top">' +
          '<span style="font-weight:500;">' + escapeHtml(row.label) + '</span>' +
          '<span class="font-mono" style="font-size:11.5px; color:var(--color-on-surface-muted);">' + escapeHtml(row.note) + '</span>' +
        '</div>' +
        '<div class="capacity-bar-track" style="height:10px;">' +
          '<div class="capacity-bar-base" style="width:' + row.pct + '%; background:' + row.color + ';"></div>' +
        '</div>';
      barsEl.appendChild(wrap);
    });

    var versions = Rules.buildAgreementHistory(c);
    if (!appState.selectedAgreementId && versions[0]) {
      appState.selectedAgreementId = versions[0].id;
    }
    var activeVer = versions.find(function (v) { return v.id === appState.selectedAgreementId; }) || versions[0];

    var listEl = el('agreement-timeline-list');
    listEl.innerHTML = '';
    versions.forEach(function (v) {
      var selected = activeVer && v.id === activeVer.id;
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'client-item' + (selected ? ' active' : '');
      card.innerHTML =
        '<div class="client-item-top">' +
          '<span class="font-mono" style="font-size:11.5px; font-weight:600;">' + escapeHtml(v.version + ' · ' + v.kind) + '</span>' +
          '<span class="stamp ' + (v.status === 'Approved' ? 'stamp-success' : 'stamp-warning') + '">' + escapeHtml(v.status) + '</span>' +
        '</div>' +
        '<strong style="font-size:14px;">' + escapeHtml(v.title) + '</strong>' +
        '<span class="font-mono" style="font-size:11px; color:var(--color-on-surface-muted);">' + escapeHtml(v.date) + '</span>';
      card.addEventListener('click', function () {
        appState.selectedAgreementId = v.id;
        renderAgreementOverview();
      });
      listEl.appendChild(card);
    });

    var insp = el('agreement-inspector');
    if (!activeVer) {
      insp.innerHTML = '<span class="section-kicker">No versions recorded</span>';
    } else {
      insp.innerHTML =
        '<div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">' +
          '<span class="font-mono" style="font-size:12px; color:var(--color-primary);">' + escapeHtml(activeVer.version) + '</span>' +
          '<span class="stamp ' + (activeVer.status === 'Approved' ? 'stamp-success' : 'stamp-warning') + '">' + escapeHtml(activeVer.status) + '</span>' +
        '</div>' +
        '<strong style="font-family:var(--font-headline); font-size:16px;">' + escapeHtml(activeVer.title) + '</strong>' +
        '<p style="margin:0; font-size:12.5px; color:var(--color-on-surface-subtle);">' + escapeHtml(activeVer.summary) + '</p>' +
        '<ul style="margin:0; padding-left:16px; font-size:12px; color:var(--color-on-surface);">' +
          activeVer.diff.map(function (line) { return '<li>' + escapeHtml(line) + '</li>'; }).join('') +
        '</ul>';
    }
  }

  /* =========================================================
     MODE SWITCHING & DRAWERS
     ========================================================= */
  var CENTER_MODES = ['radar', 'scope', 'readiness', 'responsibilities', 'agreement'];

  function switchCenterMode(mode) {
    if (CENTER_MODES.indexOf(mode) === -1) mode = 'radar';
    appState.centerMode = mode;
    CENTER_MODES.forEach(function (m) {
      el('center-mode-' + m).classList.toggle('hidden', mode !== m);
      el('mode-btn-' + m).classList.toggle('active', mode === m);
      el('mode-btn-' + m).setAttribute('aria-selected', mode === m ? 'true' : 'false');
    });
    if (mode === 'readiness') renderReadiness();
    if (mode === 'responsibilities') renderResponsibilities();
    if (mode === 'agreement') renderAgreementOverview();
  }

  function closeDrawers() {
    el('left-sidebar').classList.remove('open');
    el('right-sidebar').classList.remove('open');
    el('drawer-backdrop').classList.add('hidden');
  }

  function renderAll() {
    renderClientList();
    renderCenterHeaderAndMessage();
    renderExpectationTwin();
    renderDecisionRadar();
    renderScopeExchange();
    renderReadiness();
    renderResponsibilities();
    renderAgreementOverview();
    renderSignals();
    renderCopilot();
    renderReplyComposer(false);
    switchCenterMode(appState.centerMode);
  }

  /* =========================================================
     EVENT BINDINGS
     ========================================================= */
  function bindEvents() {
    // Portal Login & Quick Demo Login
    el('portal-login-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      appState.profile = {
        name: el('login-name').value.trim() || 'Elena Vance',
        role: el('login-role').value.trim() || 'Studio Principal',
        preferredDomain: 'Auto-Detected',
        signedIn: true
      };
      State.saveProfile(appState.profile);
      showWorkspace();
    });

    el('quick-demo-btn').addEventListener('click', function () {
      appState.profile = {
        name: 'Elena Vance',
        role: 'Vance Studio · Principal',
        preferredDomain: 'Architecture & Interior Design',
        signedIn: true
      };
      State.saveProfile(appState.profile);
      var fresh = State.resetWorkspace();
      appState.clients = fresh.clients;
      appState.activeClientId = fresh.activeClientId;
      appState.currentCopilotSuggestion = null;
      showWorkspace();
    });

    el('btn-sign-out').addEventListener('click', function () {
      State.signOutProfile();
      closeDrawers();
      showPortal();
    });

    el('client-search').addEventListener('input', renderClientList);

    function handleResetDemo() {
      var fresh = State.resetWorkspace();
      appState.clients = fresh.clients;
      appState.activeClientId = fresh.activeClientId;
      appState.selectedDecisionId = null;
      appState.linkedPhrase = null;
      appState.currentCopilotSuggestion = null;
      renderAll();
      el('local-save-text').textContent = 'Demo data reset';
    }
    el('btn-top-reset').addEventListener('click', handleResetDemo);
    el('btn-sidebar-reset').addEventListener('click', handleResetDemo);

    // Collapsible Left Sidebar & Mobile Drawers
    el('btn-toggle-left').addEventListener('click', function () {
      var left = el('left-sidebar');
      if (window.innerWidth >= 960) {
        var isCollapsed = left.classList.toggle('collapsed');
        el('btn-toggle-left').setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
      } else {
        var open = left.classList.toggle('open');
        el('right-sidebar').classList.remove('open');
        el('drawer-backdrop').classList.toggle('hidden', !open);
        el('btn-toggle-left').setAttribute('aria-expanded', open ? 'true' : 'false');
      }
    });
    el('btn-toggle-right').addEventListener('click', function () {
      var right = el('right-sidebar');
      if (window.innerWidth >= 1080) {
        var isCollapsed = right.classList.toggle('collapsed');
        el('btn-toggle-right').setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
      } else {
        var open = right.classList.toggle('open');
        el('left-sidebar').classList.remove('open');
        el('drawer-backdrop').classList.toggle('hidden', !open);
        el('btn-toggle-right').setAttribute('aria-expanded', open ? 'true' : 'false');
      }
    });
    el('drawer-backdrop').addEventListener('click', closeDrawers);

    // Center Mode Tabs
    CENTER_MODES.forEach(function (m) {
      el('mode-btn-' + m).addEventListener('click', function () { switchCenterMode(m); });
    });

    el('btn-add-readiness').addEventListener('click', function () {
      el('new-readiness-form').classList.remove('hidden');
      el('nrd-title').focus();
    });
    el('btn-cancel-readiness').addEventListener('click', function () {
      el('new-readiness-form').classList.add('hidden');
    });
    el('btn-save-readiness').addEventListener('click', function () {
      var title = el('nrd-title').value.trim();
      if (!title) return;
      var c = getActiveClient();
      Rules.ensureProjectExtensions(c);
      c.readinessTasks.push({
        id: 'rd_' + Date.now(),
        title: title,
        owner: 'Client',
        completed: false,
        due: el('nrd-due').value.trim() || 'Before Kickoff',
        note: ''
      });
      el('nrd-title').value = '';
      el('nrd-due').value = '';
      el('new-readiness-form').classList.add('hidden');
      persistWorkspace('Added readiness task');
      renderReadiness();
      renderAgreementOverview();
    });

    el('btn-add-resp').addEventListener('click', function () {
      el('new-resp-form').classList.remove('hidden');
      el('nrs-task').focus();
    });
    el('btn-cancel-resp').addEventListener('click', function () {
      el('new-resp-form').classList.add('hidden');
    });
    el('btn-save-resp').addEventListener('click', function () {
      var task = el('nrs-task').value.trim();
      if (!task) return;
      var owner = el('nrs-owner').value;
      var c = getActiveClient();
      Rules.ensureProjectExtensions(c);
      var targetArr = owner === 'client' ? c.responsibilities.client : c.responsibilities.freelancer;
      targetArr.push({
        id: 'resp_' + Date.now(),
        task: task,
        due: el('nrs-due').value.trim() || 'This week',
        status: 'Pending',
        dependency: el('nrs-dep').value.trim() || 'Added manually'
      });
      el('nrs-task').value = '';
      el('nrs-dep').value = '';
      el('nrs-due').value = '';
      el('new-resp-form').classList.add('hidden');
      persistWorkspace('Added responsibility');
      renderResponsibilities();
      renderAgreementOverview();
    });

    // Paste / Edit Client Message -> POST /api/analyze
    el('btn-toggle-msg-edit').addEventListener('click', function () {
      var panel = el('message-edit-panel');
      if (panel.classList.contains('hidden')) {
        el('raw-message-editor').value = getActiveClient().rawMessage || '';
      }
      panel.classList.toggle('hidden');
    });

    el('btn-cancel-msg-edit').addEventListener('click', function () {
      el('message-edit-panel').classList.add('hidden');
    });

    document.querySelectorAll('.sample-load-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var domain = btn.getAttribute('data-domain');
        var preset = State.DOMAIN_PRESETS[domain];
        if (preset && preset.sampleScenario) {
          el('raw-message-editor').value = preset.sampleScenario.rawMessage;
        }
      });
    });

    el('btn-analyze-msg').addEventListener('click', function () {
      var c = getActiveClient();
      var newMsg = el('raw-message-editor').value.trim();
      if (!newMsg) return;
      var analyzeBtn = el('btn-analyze-msg');
      analyzeBtn.disabled = true;
      analyzeBtn.textContent = 'Analyzing...';

      Copilot.analyzeMessage(newMsg, c.project).then(function (scan) {
        c.rawMessage = newMsg;
        if (scan.detectedDomain) {
          c.domain = scan.detectedDomain;
        }
        c.vaguePhrases = scan.vaguePhrases;
        c.twins = scan.twins;
        c.signals.unclear = scan.unclearSignals;
        if (scan.inputSignals && scan.inputSignals.length) {
          c.signals.inputs = scan.inputSignals;
        }
        if (scan.radarItems && scan.radarItems.length) {
          c.radar = scan.radarItems;
        }
        if (scan.incomingSuggestion) {
          c.incomingRequest = scan.incomingSuggestion;
          c.selectedTradeoff = null;
        } else {
          c.incomingRequest = { title: 'No Incoming Addition', points: 0, quote: '', origin: '' };
          c.selectedTradeoff = null;
        }
        el('message-edit-panel').classList.add('hidden');
        appState.linkedPhrase = null;
        appState.currentCopilotSuggestion = null;
        c.replyDraft = Rules.assembleReplyDraft(c, appState.profile);
        persistWorkspace(scan.source === 'gemini' ? 'Analyzed with Gemini' : 'Analyzed via fallback rules');
        renderAll();
      }).catch(function () {
        el('local-save-text').textContent = 'Analyze failed';
      }).finally(function () {
        analyzeBtn.disabled = false;
        analyzeBtn.textContent = 'Analyze Message';
      });
    });

    // Expectation Twin Add
    el('btn-add-twin').addEventListener('click', function () {
      var c = getActiveClient();
      c.twins.push({
        id: 't_' + Date.now(),
        clientWords: '“New client expectation”',
        freelancerView: 'To Be Confirmed: Specify exact deliverable scope & boundary.',
        linkedPhrase: '',
        origin: 'Human Entry',
        status: 'Flagged'
      });
      persistWorkspace();
      renderExpectationTwin();
      renderClientList();
    });

    // Decision Radar Add
    el('btn-add-decision').addEventListener('click', function () {
      el('new-decision-form').classList.remove('hidden');
    });
    el('btn-cancel-decision').addEventListener('click', function () {
      el('new-decision-form').classList.add('hidden');
    });
    el('btn-save-decision').addEventListener('click', function () {
      var title = el('nd-title').value.trim();
      if (!title) return;
      var c = getActiveClient();
      c.radar.unshift({
        id: 'r_' + Date.now(),
        title: title,
        reversibility: el('nd-rev').value,
        dependencies: el('nd-deps').value.trim() || 'Downstream deliverables',
        why: 'Added manually by freelancer for early alignment.',
        deadline: el('nd-deadline').value.trim() || 'This week',
        approved: false,
        origin: 'Human Entry'
      });
      el('nd-title').value = '';
      el('nd-deps').value = '';
      el('nd-deadline').value = '';
      el('new-decision-form').classList.add('hidden');
      persistWorkspace();
      renderAll();
    });

    // Scope Exchange inputs
    el('incoming-title-input').addEventListener('input', function (ev) {
      var c = getActiveClient();
      c.incomingRequest = c.incomingRequest || { title: '', points: 0 };
      c.incomingRequest.title = ev.target.value;
      persistWorkspace();
      renderScopeExchange();
      renderClientList();
      renderCenterHeaderAndMessage();
    });
    el('incoming-pts-input').addEventListener('input', function (ev) {
      var c = getActiveClient();
      c.incomingRequest = c.incomingRequest || { title: 'Incoming Addition', points: 0 };
      c.incomingRequest.points = Math.max(0, Number(ev.target.value) || 0);
      persistWorkspace();
      renderScopeExchange();
      renderClientList();
      renderCenterHeaderAndMessage();
    });
    el('baseline-cap-input').addEventListener('input', function (ev) {
      var c = getActiveClient();
      c.baselineCapacity = Math.max(5, Number(ev.target.value) || 30);
      persistWorkspace();
      renderScopeExchange();
      renderClientList();
      renderCenterHeaderAndMessage();
    });
    el('swap-item-select').addEventListener('change', function (ev) {
      var c = getActiveClient();
      c.swapItemId = ev.target.value;
      persistWorkspace();
      renderScopeExchange();
      renderReplyComposerIfAuto();
    });

    el('btn-save-snapshot').addEventListener('click', function () {
      var c = getActiveClient();
      var calc = Rules.calculateScopeExchange(c);
      if (calc.tradeoffRequired && !calc.tradeoffSelected) return;
      var opt = State.TRADEOFF_OPTIONS.find(function (o) { return o.id === c.selectedTradeoff; });
      var nextNum = (c.snapshots || []).length + 1;
      c.snapshots.push({
        id: 'snap_' + Date.now(),
        label: 'v' + nextNum + ' Proposed' + (opt ? (' (' + opt.shortTitle + ')') : ''),
        date: 'Saved ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        pointsLabel: calc.effectivePct + '% / ' + calc.effectiveLimitPct + '%',
        tradeoffTitle: opt ? opt.title : 'Within Baseline',
        summary: calc.tradeoffSummary,
        freelancerApproved: true,
        clientApproved: false
      });
      c.replyDraft = Rules.assembleReplyDraft(c, appState.profile);
      persistWorkspace('Saved v' + nextNum + ' snapshot');
      renderAll();
    });

    // Signal Tabs
    document.querySelectorAll('.signal-tab').forEach(function (tabBtn) {
      tabBtn.addEventListener('click', function () {
        appState.activeSignalTab = tabBtn.getAttribute('data-tab');
        renderSignals();
      });
    });

    // Scoped Co-Pilot -> POST /api/copilot
    function runCopilotQuery(action, message) {
      var c = getActiveClient();
      var askBtn = el('copilot-prompt-form').querySelector('button[type="submit"]');
      var outBox = el('copilot-output-box');
      el('copilot-origin-tag').classList.remove('hidden');
      el('copilot-origin-tag').textContent = 'Thinking...';
      el('copilot-suggestion-text').textContent = 'Analyzing thread...';
      if (askBtn) askBtn.disabled = true;

      Copilot.askCopilot(
        action,
        message,
        c,
        Rules.computeLiveSignals(c),
        Rules.calculateScopeExchange(c)
      ).then(function (suggestion) {
        appState.currentCopilotSuggestion = suggestion;
        renderCopilot();
        outBox.classList.remove('pulse-highlight');
        void outBox.offsetWidth;
        outBox.classList.add('pulse-highlight');
        if (outBox.scrollIntoView) {
          outBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }).finally(function () {
        if (askBtn) askBtn.disabled = false;
      });
    }

    document.querySelectorAll('.copilot-chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var c = getActiveClient();
        runCopilotQuery(chip.getAttribute('data-kind'), c.rawMessage);
      });
    });

    el('copilot-prompt-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var input = el('copilot-input');
      var prompt = input.value.trim();
      if (!prompt) {
        input.focus();
        return;
      }
      input.value = '';
      runCopilotQuery('custom', prompt);
    });

    // Explicit human approval required to insert or apply Co-Pilot suggestions
    el('btn-copilot-insert').addEventListener('click', function () {
      if (!appState.currentCopilotSuggestion || appState.currentCopilotSuggestion.isIdle || !appState.currentCopilotSuggestion.replySnippet) {
        el('copilot-origin-tag').classList.remove('hidden');
        el('copilot-origin-tag').textContent = 'Select a prompt first';
        return;
      }
      var c = getActiveClient();
      var ta = el('reply-composer-textarea');
      ta.value = ta.value.trim() + '\n\n' + appState.currentCopilotSuggestion.replySnippet;
      c.replyDraft = ta.value;
      persistWorkspace('Inserted into reply');
      el('reply-copy-status').textContent = 'Co-Pilot draft inserted into reply';
    });

    el('btn-copilot-apply').addEventListener('click', function () {
      if (!appState.currentCopilotSuggestion || appState.currentCopilotSuggestion.isIdle || !appState.currentCopilotSuggestion.workspacePatch) {
        el('copilot-origin-tag').classList.remove('hidden');
        el('copilot-origin-tag').textContent = 'Select a prompt first';
        return;
      }
      var c = getActiveClient();
      var patch = appState.currentCopilotSuggestion.workspacePatch;
      if (patch.type === 'signal_unclear') {
        c.signals.unclear.unshift({ id: 'cp_u_' + Date.now(), text: patch.payload, phrase: '', resolved: false });
        appState.activeSignalTab = 'unclear';
      } else if (patch.type === 'signal_input') {
        c.signals.inputs.unshift({ id: 'cp_i_' + Date.now(), text: patch.payload, resolved: false });
        appState.activeSignalTab = 'inputs';
      } else if (patch.type === 'tradeoff_select') {
        c.selectedTradeoff = patch.payload;
        switchCenterMode('scope');
      } else if (patch.type === 'twin') {
        c.twins.unshift(Object.assign({ id: 'cp_t_' + Date.now(), origin: 'AI Suggestion', status: 'Flagged' }, patch.payload));
        switchCenterMode('radar');
      }
      persistWorkspace('Applied suggestion');
      renderAll();
    });

    // Bottom Reply Composer
    el('reply-composer-textarea').addEventListener('input', function (ev) {
      var c = getActiveClient();
      c.replyDraft = ev.target.value;
      persistWorkspace();
    });

    el('btn-refresh-reply').addEventListener('click', function () {
      renderReplyComposerIfAuto();
      el('reply-copy-status').textContent = 'Refreshed from approved items';
    });

    el('btn-polish-reply').addEventListener('click', function () {
      var c = getActiveClient();
      var ta = el('reply-composer-textarea');
      var polishBtn = el('btn-polish-reply');
      polishBtn.disabled = true;
      polishBtn.textContent = 'Polishing...';
      Copilot.askCopilot(
        'polish',
        ta.value,
        c,
        Rules.computeLiveSignals(c),
        Rules.calculateScopeExchange(c)
      ).then(function (res) {
        if (res.replySnippet) {
          ta.value = res.replySnippet;
          c.replyDraft = res.replySnippet;
          persistWorkspace(res.source === 'gemini' ? 'Polished with Gemini' : 'Polish checked');
          el('reply-copy-status').textContent = res.source === 'gemini' ? 'Polished with Gemini ✓' : 'Rule check complete';
        }
      }).catch(function () {
        el('reply-copy-status').textContent = 'Polish request failed';
      }).finally(function () {
        polishBtn.disabled = false;
        polishBtn.textContent = 'Polish with AI';
      });
    });

    el('btn-copy-reply').addEventListener('click', function () {
      var ta = el('reply-composer-textarea');
      ta.select();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(ta.value).then(function () {
          el('reply-copy-status').textContent = 'Copied to clipboard ✓';
        }).catch(function () {
          document.execCommand('copy');
          el('reply-copy-status').textContent = 'Copied to clipboard ✓';
        });
      } else {
        document.execCommand('copy');
        el('reply-copy-status').textContent = 'Copied to clipboard ✓';
      }
    });

    // New Client Modal
    el('btn-open-new-client').addEventListener('click', function () {
      el('new-client-modal').classList.remove('hidden');
      closeDrawers();
    });
    el('btn-cancel-new-client').addEventListener('click', function () {
      el('new-client-modal').classList.add('hidden');
    });
    var sampleIdx = 0;
    var sampleKeys = Object.keys(State.DOMAIN_PRESETS);
    el('btn-fill-sample-client').addEventListener('click', function () {
      var key = sampleKeys[sampleIdx % sampleKeys.length];
      sampleIdx += 1;
      var sample = State.DOMAIN_PRESETS[key].sampleScenario;
      el('nc-name').value = sample.clientName;
      el('nc-project').value = sample.project;
      el('nc-message').value = sample.rawMessage;
    });
    el('new-client-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var name = el('nc-name').value.trim();
      var project = el('nc-project').value.trim();
      var cap = Math.max(10, Number(el('nc-capacity').value) || 30);
      var msg = el('nc-message').value.trim();
      if (!name || !project || !msg) return;

      var submitBtn = el('btn-submit-new-client');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Analyzing...';

      Copilot.analyzeMessage(msg, project).then(function (scan) {
        var newId = 'client_' + Date.now();
        var baseUnit = Math.floor(cap / 3);
        var rem = cap - baseUnit * 2;

        var newClient = {
          id: newId,
          name: name,
          project: project,
          domain: scan.detectedDomain || 'General',
          targetDate: 'Feb 05, 2027',
          baselineCapacity: cap,
          baselineItems: [
            { id: 'nb1', title: 'Core Architecture / Discovery', points: baseUnit },
            { id: 'nb2', title: 'Primary Deliverable Build', points: rem },
            { id: 'nb3', title: 'Review, Polish & Final Handoff', points: baseUnit }
          ],
          incomingRequest: scan.incomingSuggestion || {
            title: 'Potential Addition (Optional)',
            points: 0,
            quote: '',
            origin: 'AI Suggestion — Working Estimate'
          },
          selectedTradeoff: null,
          swapItemId: 'nb3',
          rawMessage: msg,
          vaguePhrases: scan.vaguePhrases,
          twins: scan.twins,
          radar: scan.radarItems,
          signals: {
            unclear: scan.unclearSignals,
            inputs: scan.inputSignals
          },
          snapshots: [
            {
              id: 'nv1',
              label: 'v1 Baseline',
              date: 'Created Today',
              pointsLabel: '100% (' + cap + ' pts)',
              tradeoffTitle: 'Initial Baseline',
              summary: 'Initial 100% (' + cap + '-pt) capacity allocation across 3 core phases.',
              freelancerApproved: true,
              clientApproved: false
            }
          ],
          readinessTasks: (scan.inputSignals || []).map(function (inp, idx) {
            return { id: 'nrd_' + Date.now() + '_' + idx, title: inp.text, owner: 'Client', completed: false, due: 'Before Kickoff', note: '' };
          }),
          responsibilities: {
            client: (scan.inputSignals || []).slice(0, 2).map(function (inp, idx) {
              return { id: 'nrc_' + Date.now() + '_' + idx, task: inp.text, due: 'Before Kickoff', status: 'Pending', dependency: 'Needed for kickoff' };
            }),
            freelancer: [
              { id: 'nrf_' + Date.now(), task: 'Deliver ' + project, due: 'Feb 05, 2027', status: 'In Progress', dependency: 'Depends on client sign-off' }
            ]
          },
          replyDraft: ''
        };

        appState.clients.unshift(newClient);
        appState.activeClientId = newId;
        appState.selectedDecisionId = null;
        appState.linkedPhrase = null;
        appState.currentCopilotSuggestion = null;
        persistWorkspace('Added ' + name);
        el('new-client-form').reset();
        el('nc-capacity').value = '30';
        el('new-client-modal').classList.add('hidden');
        renderAll();
      }).catch(function () {
        el('local-save-text').textContent = 'Failed to analyze new client';
      }).finally(function () {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Create & Analyze';
      });
    });

    // Server AI Status Modal (no API key stored or handled on frontend)
    function openServerStatusModal() {
      el('ai-live-fields').classList.add('hidden');
      el('ai-provider').parentElement.classList.add('hidden');
      el('ai-test-status').textContent = '';
      el('ai-settings-title').textContent = 'Backend Gemini AI Status';
      el('ai-settings-modal').querySelector('.stamp').textContent = appState.serverAiAvailable ? 'Gemini Connected' : 'Fallback Mode';
      var statusNote = appState.serverAiAvailable
        ? 'Connected on backend via GEMINI_API_KEY (gemini-2.5-flash). No API key is exposed in the browser.'
        : 'Running on deterministic backend fallback (server/fallback.js). Add GEMINI_API_KEY in .env and restart the Express server to enable live Gemini.';
      el('ai-settings-modal').querySelector('p').textContent = statusNote;
      el('ai-settings-modal').classList.remove('hidden');
    }

    el('btn-ai-settings').addEventListener('click', openServerStatusModal);
    el('btn-open-ai-from-msg').addEventListener('click', openServerStatusModal);
    el('btn-copilot-connect-ai').addEventListener('click', openServerStatusModal);
    el('btn-cancel-ai-settings').addEventListener('click', function () {
      el('ai-settings-modal').classList.add('hidden');
    });
    el('ai-settings-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      Copilot.checkServerHealth().then(function (health) {
        appState.serverAiAvailable = Boolean(health.aiAvailable);
        updateServerAiBadges();
        el('ai-settings-modal').classList.add('hidden');
      });
    });
  }

  function init() {
    appState.profile = State.loadProfile();
    var ws = State.loadWorkspace();
    appState.clients = ws.clients;
    appState.activeClientId = ws.activeClientId;

    bindEvents();

    Copilot.checkServerHealth().then(function (health) {
      appState.serverAiAvailable = Boolean(health.aiAvailable);
      updateServerAiBadges();
    });

    if (appState.profile && appState.profile.signedIn) {
      showWorkspace();
    } else {
      showPortal();
    }
  }

  init();
})(window);
