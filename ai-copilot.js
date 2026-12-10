/* ScopeMirror — Backend API & Scoped AI Co-Pilot Bridge
   Calls POST /api/analyze and POST /api/copilot (never stores API keys in frontend JS).
   Enforces: "AI suggests; rules calculate; humans approve." */
(function (global) {
  'use strict';

  function checkServerHealth() {
    return fetch('/api/health')
      .then(function (res) {
        if (!res.ok) throw new Error('Health HTTP ' + res.status);
        return res.json();
      })
      .catch(function () {
        return { ok: false, aiAvailable: false, model: 'gemini-2.5-flash' };
      });
  }

  function normalizeAnalyzeResponse(data) {
    var ts = Date.now();
    var sourceLabel = data.source === 'gemini' ? 'AI Suggestion (Gemini)' : 'Rule Suggestion';

    var twins = (Array.isArray(data.twins) ? data.twins : []).map(function (t, i) {
      return {
        id: 'an_t_' + ts + '_' + i,
        clientWords: String(t.clientWords || ''),
        freelancerView: String(t.freelancerView || 'To Be Confirmed'),
        linkedPhrase: String(t.linkedPhrase || ''),
        origin: sourceLabel,
        status: 'Flagged'
      };
    }).filter(function (t) { return t.clientWords; });

    var unclearSignals = (Array.isArray(data.unclearSignals) ? data.unclearSignals : []).map(function (u, i) {
      return {
        id: 'an_u_' + ts + '_' + i,
        text: String(u.text || ''),
        phrase: String(u.phrase || ''),
        resolved: false
      };
    }).filter(function (u) { return u.text; });

    var inputSignals = (Array.isArray(data.inputSignals) ? data.inputSignals : []).map(function (inp, i) {
      return {
        id: 'an_i_' + ts + '_' + i,
        text: String(inp),
        resolved: false
      };
    }).filter(function (inp) { return inp.text; });

    var radarItems = (Array.isArray(data.decisions) ? data.decisions : []).map(function (d, i) {
      var rev = (d.reversibility === 'low' || d.reversibility === 'medium' || d.reversibility === 'high')
        ? d.reversibility
        : 'medium';
      return {
        id: 'an_r_' + ts + '_' + i,
        title: String(d.title || 'Decision'),
        reversibility: rev,
        dependencies: String(d.dependencies || 'Downstream work'),
        why: String(d.why || ''),
        deadline: String(d.deadline || 'Before Kickoff'),
        approved: false,
        origin: sourceLabel
      };
    }).filter(function (d) { return d.title; });

    var inc = data.incomingRequest && data.incomingRequest.title ? {
      title: String(data.incomingRequest.title),
      points: Math.max(1, Math.min(20, Number(data.incomingRequest.points) || 6)),
      quote: String(data.incomingRequest.quote || ''),
      origin: sourceLabel + ' — Working Estimate'
    } : null;

    return {
      source: data.source || 'fallback',
      detectedDomain: String(data.detectedDomain || 'General'),
      fallbackReason: data.fallbackReason || '',
      vaguePhrases: Array.isArray(data.vaguePhrases) ? data.vaguePhrases : [],
      twins: twins,
      unclearSignals: unclearSignals,
      inputSignals: inputSignals,
      radarItems: radarItems,
      incomingSuggestion: inc
    };
  }

  function analyzeMessage(message, projectTitle) {
    return fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: message,
        projectTitle: projectTitle || ''
      })
    }).then(function (res) {
      if (!res.ok) throw new Error('Analyze HTTP ' + res.status);
      return res.json();
    }).then(normalizeAnalyzeResponse).catch(function () {
      var text = String(message || '').trim();
      return normalizeAnalyzeResponse({
        source: 'fallback',
        detectedDomain: 'General',
        vaguePhrases: [],
        twins: [{
          clientWords: '“' + text.slice(0, 80) + (text.length > 80 ? '…' : '') + '”',
          freelancerView: 'To Be Confirmed: Define explicit deliverable count, revision cap, and delivery date.',
          linkedPhrase: ''
        }],
        unclearSignals: [{ text: 'Verify implicit timeline and revision boundaries', phrase: '' }],
        inputSignals: ['Confirm client materials and target budget'],
        decisions: [{
          title: 'Core deliverable structure & milestone lock',
          reversibility: 'low',
          dependencies: 'Downstream drafting, client review',
          why: 'Foundational scope structure drives all downstream milestones.',
          deadline: 'Before Kickoff'
        }],
        incomingRequest: null
      });
    });
  }

  function askCopilot(action, message, project, signals, scope) {
    var topDecision = (signals.openDecisions && signals.openDecisions[0]) || (project.radar && project.radar[0]);
    var firstInput = (signals.inputs && signals.inputs.find(function (i) { return !i.resolved; })) || (signals.inputs && signals.inputs[0]);

    var context = {
      clientName: project.name,
      projectTitle: project.project,
      rawMessage: project.rawMessage,
      topDecision: topDecision ? topDecision.title : 'Core baseline lock',
      firstInput: firstInput ? firstInput.text : 'Missing client inputs',
      incomingTitle: scope.incomingTitle,
      projectedPct: scope.projectedPct,
      tradeoffSummary: scope.tradeoffSummary,
      unclearItems: (signals.unclear || []).filter(function (u) { return !u.resolved; }).map(function (u) { return u.text; }),
      inputBlockers: (signals.inputs || []).filter(function (i) { return !i.resolved; }).map(function (i) { return i.text; }),
      openDecisions: (signals.openDecisions || []).map(function (d) { return d.title; })
    };

    return fetch('/api/copilot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: message || project.rawMessage || '',
        domain: project.domain || 'General',
        action: action || 'custom',
        context: context
      })
    }).then(function (res) {
      if (!res.ok) throw new Error('Co-Pilot HTTP ' + res.status);
      return res.json();
    }).then(function (data) {
      return {
        source: data.source || 'fallback',
        label: String(data.label || 'AI Suggestion'),
        text: String(data.text || ''),
        replySnippet: String(data.replySnippet || ''),
        workspacePatch: data.workspacePatch || null,
        fallbackReason: data.fallbackReason || ''
      };
    }).catch(function () {
      return {
        source: 'local',
        label: 'Local Check',
        text: 'For ' + project.project + ' (' + scope.projectedPct + '% load): prioritize "' + context.topDecision + '" and request "' + context.firstInput + '".',
        replySnippet: 'Next step on ' + project.project + ': please confirm "' + context.topDecision + '" and share "' + context.firstInput + '".',
        workspacePatch: { type: 'signal_unclear', payload: 'Confirm: ' + context.topDecision },
        fallbackReason: 'Server unreachable'
      };
    });
  }

  global.ScopeMirrorCopilot = {
    checkServerHealth: checkServerHealth,
    analyzeMessage: analyzeMessage,
    askCopilot: askCopilot
  };
})(window);
