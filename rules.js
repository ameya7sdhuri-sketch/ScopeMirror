/* ScopeMirror — Deterministic Rule Engine
   Core principle: "AI suggests; rules calculate; humans approve." */
(function (global) {
  'use strict';

  function countDependencies(depsText) {
    if (!depsText) return 0;
    return String(depsText).split(',').map(function (s) { return s.trim(); }).filter(Boolean).length;
  }

  function computeDecisionTiming(rev, dependencies) {
    var depCount = countDependencies(dependencies);
    if (rev === 'low') return 'Decide early';
    if (rev === 'medium' && depCount >= 4) return 'Decide early';
    if (rev === 'medium') return 'Decide soon';
    if (rev === 'high' && depCount >= 3) return 'Decide soon';
    return 'Can decide later';
  }

  function timingRank(timing) {
    if (timing === 'Decide early') return 0;
    if (timing === 'Decide soon') return 1;
    return 2;
  }

  function reversibilityLabel(rev) {
    if (rev === 'low') return 'Hard to Reverse';
    if (rev === 'medium') return 'Medium Reversibility';
    return 'Easy to Reverse';
  }

  function rankDecisions(decisions) {
    return (decisions || []).slice().sort(function (a, b) {
      if (Boolean(a.approved) !== Boolean(b.approved)) {
        return a.approved ? 1 : -1;
      }
      var tA = timingRank(computeDecisionTiming(a.reversibility, a.dependencies));
      var tB = timingRank(computeDecisionTiming(b.reversibility, b.dependencies));
      if (tA !== tB) return tA - tB;
      return countDependencies(b.dependencies) - countDependencies(a.dependencies);
    });
  }

  function sumBaselinePoints(project) {
    var items = project.baselineItems || [];
    if (items.length === 0) return Number(project.baselineCapacity) || 30;
    return items.reduce(function (acc, item) {
      return acc + (Number(item.points) || 0);
    }, 0);
  }

  function calculateScopeExchange(project) {
    var baselineCap = Math.max(1, Number(project.baselineCapacity) || sumBaselinePoints(project) || 30);
    var baselineUsed = sumBaselinePoints(project);
    var incomingPts = project.incomingRequest ? Math.max(0, Number(project.incomingRequest.points) || 0) : 0;
    var incomingTitle = project.incomingRequest ? project.incomingRequest.title : 'Incoming Request';

    // Workload percentages against a 100% baseline
    var baselineUsedPct = Math.round((baselineUsed / baselineCap) * 100);
    var incomingPct = Math.round((incomingPts / baselineCap) * 100);
    var projectedPct = baselineUsedPct + incomingPct;
    var projectedTotal = baselineUsed + incomingPts;
    var overCapacityPct = Math.max(0, projectedPct - 100);
    var overCapacityBy = Math.max(0, projectedTotal - baselineCap);

    var selectedId = project.selectedTradeoff || null;
    var items = project.baselineItems || [];
    var swapItem = items.find(function (i) { return i.id === project.swapItemId; }) || items[items.length - 1] || null;
    var swapPts = swapItem ? (Number(swapItem.points) || 0) : incomingPts;
    var swapPct = Math.round((swapPts / baselineCap) * 100);

    var effectivePct = projectedPct;
    var effectiveLimitPct = 100;
    var effectiveTotal = projectedTotal;
    var effectiveLimit = baselineCap;
    var timelineDeltaDays = 0;
    var tradeoffSummary = '';
    var badgeLabel = '100% Baseline';
    var tradeoffRequired = overCapacityPct > 0;
    var tradeoffSelected = Boolean(selectedId);

    if (overCapacityPct === 0) {
      tradeoffSummary = 'Current workload (' + projectedPct + '%) fits within the 100% baseline.';
      badgeLabel = projectedPct + '% Within Baseline';
    } else if (!selectedId) {
      tradeoffSummary = 'Over 100% baseline by +' + overCapacityPct + '%. Choose one of the 4 trade-offs before saving a scope version.';
      badgeLabel = 'Trade-Off Required (+' + overCapacityPct + '%)';
    } else if (selectedId === 'swap') {
      effectivePct = Math.max(0, projectedPct - swapPct);
      effectiveTotal = Math.max(0, projectedTotal - swapPts);
      effectiveLimitPct = 100;
      effectiveLimit = baselineCap;
      tradeoffSummary = 'Defer "' + (swapItem ? swapItem.title : 'baseline item') + '" (-' + swapPct + '%) to absorb "' + incomingTitle + '" (+' + incomingPct + '%), bringing workload to ' + effectivePct + '%.';
      badgeLabel = effectivePct <= 100 ? (effectivePct + '% Balanced via Swap') : ('Still ' + effectivePct + '% (>100%)');
    } else if (selectedId === 'extend') {
      timelineDeltaDays = Math.max(2, Math.ceil(overCapacityPct / 6));
      effectivePct = projectedPct;
      effectiveLimitPct = projectedPct;
      effectiveTotal = projectedTotal;
      effectiveLimit = projectedTotal;
      tradeoffSummary = 'Keep ' + projectedPct + '% workload and extend delivery by +' + timelineDeltaDays + ' business days (working estimate).';
      badgeLabel = '+' + timelineDeltaDays + ' Days Timeline';
    } else if (selectedId === 'v1') {
      var litePct = Math.max(5, Math.ceil(incomingPct / 2));
      var litePts = Math.max(1, Math.ceil(incomingPts / 2));
      var trimPct = Math.max(0, (baselineUsedPct + litePct) - 100);
      var trimPts = Math.max(0, (baselineUsed + litePts) - baselineCap);
      effectivePct = Math.max(0, baselineUsedPct + litePct - trimPct);
      effectiveTotal = Math.max(0, baselineUsed + litePts - trimPts);
      effectiveLimitPct = 100;
      effectiveLimit = baselineCap;
      tradeoffSummary = 'Ship a lighter v1 of "' + incomingTitle + '" (+' + litePct + '%) and trim ' + trimPct + '% polish to hold 100% baseline.';
      badgeLabel = 'Lighter v1 (' + effectivePct + '%)';
    } else if (selectedId === 'fee') {
      effectivePct = projectedPct;
      effectiveLimitPct = projectedPct;
      effectiveTotal = projectedTotal;
      effectiveLimit = projectedTotal;
      tradeoffSummary = 'Adjust studio capacity / fee (+' + overCapacityPct + '%) to keep target delivery (' + (project.targetDate || 'TBD') + ').';
      badgeLabel = '+' + overCapacityPct + '% Capacity';
    }

    var isBalanced = effectivePct <= effectiveLimitPct;
    var barDenominator = Math.max(100, effectivePct, effectiveLimitPct);
    var baseBarPct = isBalanced
      ? Math.min(100, Math.round((effectivePct / Math.max(100, effectiveLimitPct)) * 100))
      : Math.min(100, Math.round((100 / barDenominator) * 100));
    var overBarPct = isBalanced ? 0 : Math.max(0, 100 - baseBarPct);

    return {
      baselineCapacity: baselineCap,
      baselineUsed: baselineUsed,
      baselineUsedPct: baselineUsedPct,
      incomingPoints: incomingPts,
      incomingPct: incomingPct,
      incomingTitle: incomingTitle,
      projectedTotal: projectedTotal,
      projectedPct: projectedPct,
      overCapacityBy: overCapacityBy,
      overCapacityPct: overCapacityPct,
      selectedTradeoff: selectedId,
      tradeoffRequired: tradeoffRequired,
      tradeoffSelected: tradeoffSelected,
      swapItem: swapItem,
      swapPct: swapPct,
      effectivePct: effectivePct,
      effectiveLimitPct: effectiveLimitPct,
      effectiveTotal: effectiveTotal,
      effectiveLimit: effectiveLimit,
      timelineDeltaDays: timelineDeltaDays,
      tradeoffSummary: tradeoffSummary,
      badgeLabel: badgeLabel,
      isBalanced: isBalanced,
      baseBarPct: baseBarPct,
      overBarPct: overBarPct
    };
  }

  function computeLiveSignals(project) {
    var unclear = (project.signals && project.signals.unclear) ? project.signals.unclear : [];
    var inputs = (project.signals && project.signals.inputs) ? project.signals.inputs : [];
    var radar = project.radar || [];

    var unresolvedUnclear = unclear.filter(function (u) { return !u.resolved; });
    var unresolvedInputs = inputs.filter(function (i) { return !i.resolved; });
    var openDecisions = rankDecisions(radar).filter(function (d) { return !d.approved; });
    var earlyOpen = openDecisions.filter(function (d) {
      return computeDecisionTiming(d.reversibility, d.dependencies) === 'Decide early';
    });
    var unapprovedTwins = (project.twins || []).filter(function (t) { return t.status !== 'Approved'; });

    var scopeCalc = calculateScopeExchange(project);
    var hasResolvedSnapshot = (project.snapshots || []).length > 1;

    var statusNote = 'Aligned';
    var dotClass = 'dot-success';
    if (scopeCalc.overCapacityPct > 0 && !hasResolvedSnapshot) {
      statusNote = earlyOpen.length > 0
        ? earlyOpen.length + ' Decide Early · ' + scopeCalc.projectedPct + '% Load'
        : scopeCalc.projectedPct + '% Over 100% Baseline';
      dotClass = 'dot-error';
    } else if (earlyOpen.length > 0) {
      statusNote = earlyOpen.length + ' Decide Early';
      dotClass = 'dot-warning';
    } else if (unresolvedUnclear.length > 0 || unresolvedInputs.length > 0 || unapprovedTwins.length > 0) {
      statusNote = (unresolvedUnclear.length + unresolvedInputs.length) + ' Open';
      dotClass = 'dot-warning';
    }

    return {
      unclear: unclear,
      inputs: inputs,
      openDecisions: openDecisions,
      unresolvedUnclearCount: unresolvedUnclear.length,
      unresolvedInputsCount: unresolvedInputs.length,
      openDecisionCount: openDecisions.length,
      highRiskCount: earlyOpen.length,
      unapprovedTwinCount: unapprovedTwins.length,
      statusNote: statusNote,
      dotClass: dotClass,
      capacityLabel: scopeCalc.projectedPct + '% / 100%'
    };
  }

  function assembleReplyDraft(project, profile) {
    var firstName = (project.name || 'there').split(' ')[0];
    var senderName = (profile && profile.name) ? profile.name.split('·')[0].trim() : 'Your Studio';
    var approvedTwins = (project.twins || []).filter(function (t) { return t.status === 'Approved'; });
    var flaggedTwins = (project.twins || []).filter(function (t) { return t.status !== 'Approved'; });
    var signals = computeLiveSignals(project);
    var scope = calculateScopeExchange(project);

    var lines = [];
    lines.push('Hi ' + firstName + ',');
    lines.push('');
    lines.push('Thanks for sharing the details for ' + project.project + '. To confirm we share the same expectations before work begins:');
    lines.push('');

    if (approvedTwins.length > 0) {
      lines.push('1. Confirmed Baseline (100% Capacity):');
      approvedTwins.forEach(function (t) {
        lines.push('   • ' + t.freelancerView);
      });
    } else {
      lines.push('1. Baseline (100% Capacity): Pending confirmation on core deliverables.');
    }

    lines.push('');
    var openQuestions = [];
    signals.inputs.filter(function (i) { return !i.resolved; }).forEach(function (i) {
      openQuestions.push(i.text);
    });
    signals.openDecisions.slice(0, 2).forEach(function (d) {
      openQuestions.push(d.title + ' (' + computeDecisionTiming(d.reversibility, d.dependencies) + ' — blocks ' + d.dependencies + ')');
    });
    if (openQuestions.length === 0 && flaggedTwins.length > 0) {
      flaggedTwins.forEach(function (f) {
        openQuestions.push('Clarify ' + f.clientWords + ': ' + f.freelancerView);
      });
    }

    lines.push('2. Key Decisions & Inputs Needed Early:');
    if (openQuestions.length > 0) {
      openQuestions.slice(0, 3).forEach(function (q) {
        lines.push('   • ' + q);
      });
    } else {
      lines.push('   • No open blockers — all early decisions confirmed.');
    }

    if (scope.incomingPct > 0) {
      lines.push('');
      lines.push('3. Incoming Addition (' + scope.incomingTitle + ', +' + scope.incomingPct + '% workload -> ' + scope.projectedPct + '% total):');
      lines.push('   • Trade-Off Option: ' + scope.tradeoffSummary);
    }

    lines.push('');
    lines.push('Once you confirm these points, I will lock the updated scope version and we can begin cleanly.');
    lines.push('');
    lines.push('Best,');
    lines.push(senderName);

    return lines.join('\n');
  }

  function ensureProjectExtensions(project) {
    if (!Array.isArray(project.readinessTasks) || project.readinessTasks.length === 0) {
      var inputs = (project.signals && project.signals.inputs) ? project.signals.inputs : [];
      project.readinessTasks = inputs.map(function (inp, i) {
        return {
          id: 'auto_rt_' + i,
          title: inp.text,
          owner: 'Client',
          completed: Boolean(inp.resolved),
          due: 'Before Kickoff',
          note: ''
        };
      });
      if (project.readinessTasks.length === 0) {
        project.readinessTasks = [
          { id: 'auto_rt_0', title: 'Confirm core scope & assets', owner: 'Client', completed: false, due: 'Before Kickoff', note: '' }
        ];
      }
    }
    if (!project.responsibilities || !Array.isArray(project.responsibilities.client) || !Array.isArray(project.responsibilities.freelancer)) {
      var openDec = (project.radar || [])[0];
      project.responsibilities = {
        client: [
          {
            id: 'auto_rc_0',
            task: openDec ? ('Confirm: ' + openDec.title) : 'Confirm baseline deliverables',
            due: openDec ? (openDec.deadline || 'This week') : 'This week',
            status: (openDec && openDec.approved) ? 'Completed' : 'Pending',
            dependency: openDec ? ('Blocks ' + (openDec.dependencies || 'downstream tasks')) : 'Kickoff'
          }
        ],
        freelancer: [
          {
            id: 'auto_rf_0',
            task: 'Deliver ' + (project.project || 'core scope'),
            due: project.targetDate || 'TBD',
            status: 'In Progress',
            dependency: 'Depends on client sign-off'
          }
        ]
      };
    }
  }

  function calculateReadiness(project) {
    ensureProjectExtensions(project);
    var tasks = project.readinessTasks;
    var total = tasks.length;
    var done = tasks.filter(function (t) { return Boolean(t.completed); }).length;
    var pending = total - done;
    var pct = total > 0 ? Math.round((done / total) * 100) : 100;
    var statusLabel = pct >= 85 ? 'Ready to Start' : (pct >= 50 ? 'Partially Ready' : 'Not Ready');
    var statusClass = pct >= 85 ? 'stamp-success' : (pct >= 50 ? 'stamp-warning' : 'stamp-error');
    var missingTitles = tasks.filter(function (t) { return !t.completed; }).map(function (t) { return t.title.toLowerCase(); });
    var impactText = missingTitles.length === 0
      ? 'All preparation inputs are ready. Work can proceed without input delays.'
      : ('Downstream build may be delayed until ' + missingTitles.slice(0, 2).join(' and ') + (missingTitles.length > 2 ? ' (+' + (missingTitles.length - 2) + ' more)' : '') + ' are confirmed.');

    return {
      tasks: tasks,
      total: total,
      done: done,
      pending: pending,
      pct: pct,
      statusLabel: statusLabel,
      statusClass: statusClass,
      impactText: impactText
    };
  }

  function calculateResponsibilityDebt(project) {
    ensureProjectExtensions(project);
    var clientTasks = project.responsibilities.client;
    var freelancerTasks = project.responsibilities.freelancer;
    var all = clientTasks.concat(freelancerTasks);
    var total = all.length;
    var completed = all.filter(function (t) { return t.status === 'Completed'; }).length;
    var blocking = all.filter(function (t) { return t.status === 'Blocked' || t.status === 'Overdue'; }).length;
    var pending = total - completed;
    var blockers = all.filter(function (t) { return t.status === 'Blocked' || t.status === 'Overdue'; });

    return {
      total: total,
      completed: completed,
      pending: pending,
      blocking: blocking,
      blockers: blockers,
      clientTasks: clientTasks,
      freelancerTasks: freelancerTasks
    };
  }

  function buildAgreementHistory(project) {
    var versions = [];
    var snapshots = project.snapshots || [];
    snapshots.forEach(function (s, idx) {
      versions.push({
        id: s.id || ('v_' + (idx + 1)),
        version: 'v' + (idx + 1),
        title: s.label,
        date: s.date,
        status: (s.freelancerApproved && s.clientApproved) ? 'Approved' : 'Awaiting Approval',
        kind: idx === 0 ? 'Original Agreement' : 'Proposed Change',
        summary: s.summary,
        pointsLabel: s.pointsLabel,
        diff: [
          'Scope Allocation: ' + s.pointsLabel,
          'Trade-Off: ' + (s.tradeoffTitle || 'Baseline'),
          'Freelancer: ' + (s.freelancerApproved ? 'Approved' : 'Pending') + ' · Client: ' + (s.clientApproved ? 'Confirmed' : 'Pending')
        ],
        snapshotIndex: idx
      });
    });
    return versions.slice().reverse();
  }

  function calculateProjectReality(project) {
    var readiness = calculateReadiness(project);
    var debt = calculateResponsibilityDebt(project);
    var scope = calculateScopeExchange(project);
    var radar = project.radar || [];
    var totalDec = radar.length;
    var confirmedDec = radar.filter(function (d) { return d.approved; }).length;
    var decPct = totalDec > 0 ? Math.round((confirmedDec / totalDec) * 100) : 100;
    var scopeStabilityPct = scope.isBalanced ? 100 : Math.max(40, 100 - scope.overCapacityPct);
    var debtClearPct = debt.total > 0 ? Math.round((debt.completed / debt.total) * 100) : 100;

    return {
      readiness: readiness,
      debt: debt,
      scope: scope,
      decisionPct: decPct,
      confirmedDecisions: confirmedDec,
      totalDecisions: totalDec,
      scopeStabilityPct: scopeStabilityPct,
      debtClearPct: debtClearPct
    };
  }

  global.ScopeMirrorRules = {
    reversibilityLabel: reversibilityLabel,
    computeDecisionTiming: computeDecisionTiming,
    rankDecisions: rankDecisions,
    sumBaselinePoints: sumBaselinePoints,
    calculateScopeExchange: calculateScopeExchange,
    computeLiveSignals: computeLiveSignals,
    assembleReplyDraft: assembleReplyDraft,
    ensureProjectExtensions: ensureProjectExtensions,
    calculateReadiness: calculateReadiness,
    calculateResponsibilityDebt: calculateResponsibilityDebt,
    buildAgreementHistory: buildAgreementHistory,
    calculateProjectReality: calculateProjectReality
  };
})(window);
