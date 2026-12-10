'use strict';

var DOMAIN_DEFAULTS = {
  'Architecture & Interior Design': {
    vagueTerms: [
      { phrase: 'spacious modern living area', note: 'Exact sq ft allocation and partition boundaries unconfirmed' },
      { phrase: 'standard fittings', note: 'Fixture tier, brand grade, and MEP allowance undefined' },
      { phrase: 'quick municipal approval', note: 'Authority review turnaround (14-21 days) is outside studio control' },
      { phrase: 'add a home office later', note: 'Later room addition affects partitions, daylighting, and electrical points' }
    ],
    inputs: [
      'Measured plot / site plan dimensions',
      'Existing structural & load-bearing wall drawings'
    ],
    decision: {
      title: 'Load-bearing wall & primary spatial layout lock',
      reversibility: 'low',
      dependencies: 'MEP routing, municipal permits, flooring grid',
      why: 'Structural partitions and wet-zone stacks cannot be moved cheaply after MEP drawings begin.',
      deadline: 'Before Kickoff'
    }
  },
  'Web & Software': {
    vagueTerms: [
      { phrase: 'clean 20-day store', note: 'Module scope and filter complexity not specified' },
      { phrase: 'assets coming soon', note: 'Exact handover date for product photos and copy missing' },
      { phrase: 'add a Wishlist', note: 'Requires saved-item state, DB schema, and card toggles' }
    ],
    inputs: [
      'Product photos, copy, and brand assets',
      'Payment gateway / API credentials'
    ],
    decision: {
      title: 'Core data model & payment/auth provider lock',
      reversibility: 'low',
      dependencies: 'Checkout webhooks, user accounts, QA testing',
      why: 'Changing core schema or third-party providers mid-build forces backend and UI rewrites.',
      deadline: 'Before Kickoff'
    }
  },
  'Creative & Brand': {
    vagueTerms: [
      { phrase: 'premium organic feel', note: 'Typography tone, paper stock, and print finishes unconfirmed' },
      { phrase: 'a few rounds of tweaks', note: 'Revision round limit is not capped' },
      { phrase: 'print-ready soon', note: 'Vendor CAD dielines and Pantone/CMYK target missing' }
    ],
    inputs: [
      'Print vendor dieline templates',
      'Final SKU copy and compliance text'
    ],
    decision: {
      title: 'Primary brand mark & packaging dieline lock',
      reversibility: 'low',
      dependencies: 'Print plates, die-cut tooling, brand guidelines',
      why: 'Print tooling and SKU mechanicals depend on locked logo proportions and dieline dimensions.',
      deadline: 'Before Kickoff'
    }
  },
  'General': {
    vagueTerms: [],
    inputs: [
      'Source brief and reference examples',
      'Primary decision-maker sign-off schedule'
    ],
    decision: {
      title: 'Core deliverable structure & milestone lock',
      reversibility: 'low',
      dependencies: 'Downstream drafting, client review, final delivery',
      why: 'Foundational scope structure drives all downstream milestones.',
      deadline: 'Before Kickoff'
    }
  }
};

var GENERAL_VAGUE_PATTERNS = [
  { re: /\b(minimal(?:ist)?|clean|modern|sleek|professional|nice|good|aesthetic|premium|luxury|organic)\b/gi, note: 'Subjective style — needs 2-3 visual references & concrete boundaries' },
  { re: /\b(fast|quick(?:ly)?|asap|urgent(?:ly)?|rush|soon)\b/gi, note: 'Turnaround expectation is not pinned to a calendar date' },
  { re: /\b(simple|basic|light|easy|standard|regular)\b/gi, note: 'Complexity boundary and edge cases unconfirmed' },
  { re: /\b(spacious|big|large|compact|cozy)\b/gi, note: 'Dimensions or capacity allocation not quantified' },
  { re: /\b(a few|few|couple(?:\s+of)?|some|several|multiple|many)\b/gi, note: 'Exact quantity or revision limit is not capped' },
  { re: /\b(later|eventually|down the road|if time permits|if space allows|if budget fits|maybe)\b/gi, note: 'Conditional or deferred scope — clarify phase & capacity impact' },
  { re: /\b(coming soon|will send|will share|tbd|pending|to be decided)\b/gi, note: 'Client dependency has no firm handover date (blocks progress)' },
  { re: /\b(etc\.?|and more|everything|complete|full)\b/gi, note: 'Open-ended deliverable list — define explicit inclusions' }
];

function detectDomainFromText(message, projectTitle) {
  var combined = (String(projectTitle || '') + ' ' + String(message || '')).toLowerCase();
  if (/\b(bhk|architect|interior|floor\s*plan|kitchen|living\s*area|plumbing|mep|wall|partition|municipal|patio|cafe|renovation|sq\s*ft|home\s*office|elevation|furniture)\b/i.test(combined)) {
    return 'Architecture & Interior Design';
  }
  if (/\b(web|website|app|software|e-?commerce|store|cart|checkout|login|api|saas|portal|database|dashboard|wishlist|responsive|frontend|backend|react|booking)\b/i.test(combined)) {
    return 'Web & Software';
  }
  if (/\b(logo|brand|branding|packaging|dieline|sku|skincare|typography|pantone|cmyk|print|brochure|poster|illustration|identity|wordmark|social\s*kit)\b/i.test(combined)) {
    return 'Creative & Brand';
  }
  if (/\b(video|film|reel|youtube|podcast|audio|animation|motion|edit|cut)\b/i.test(combined)) {
    return 'Video & Media';
  }
  if (/\b(deck|pitch|strategy|consulting|audit|research|report|financial)\b/i.test(combined)) {
    return 'Consulting & Strategy';
  }
  return 'General';
}

function analyzeFallback(message, domainOrTitle, projectTitle) {
  var text = String(message || '').trim();
  var detectedDomain = (domainOrTitle && DOMAIN_DEFAULTS[domainOrTitle])
    ? domainOrTitle
    : detectDomainFromText(text, projectTitle || domainOrTitle);
  var domainKey = DOMAIN_DEFAULTS[detectedDomain] ? detectedDomain : 'General';
  var preset = DOMAIN_DEFAULTS[domainKey];
  var lower = text.toLowerCase();

  var vaguePhrases = [];
  var unclearSignals = [];
  var twins = [];
  var seen = {};

  function recordMatch(slice, note) {
    var key = slice.toLowerCase();
    if (!slice || seen[key]) return;
    var overlaps = Object.keys(seen).some(function (existing) {
      return existing.indexOf(key) !== -1 || key.indexOf(existing) !== -1;
    });
    if (overlaps) return;

    seen[key] = true;
    vaguePhrases.push(slice);
    unclearSignals.push({ text: '“' + slice + '” — ' + note, phrase: slice });
    twins.push({
      clientWords: '“' + slice + '”',
      freelancerView: 'To Be Confirmed: ' + note + '.',
      linkedPhrase: slice
    });
  }

  preset.vagueTerms.forEach(function (term) {
    var idx = lower.indexOf(term.phrase.toLowerCase());
    if (idx !== -1) {
      recordMatch(text.slice(idx, idx + term.phrase.length), term.note);
    }
  });

  GENERAL_VAGUE_PATTERNS.forEach(function (entry) {
    var m;
    entry.re.lastIndex = 0;
    while ((m = entry.re.exec(text)) !== null) {
      recordMatch(m[0], entry.note);
    }
  });

  if (twins.length === 0 && text.length > 0) {
    twins.push({
      clientWords: '“' + text.slice(0, 88) + (text.length > 88 ? '…' : '') + '”',
      freelancerView: 'To Be Confirmed: Define explicit deliverable count, revision cap, and target date.',
      linkedPhrase: ''
    });
  }

  var incomingRequest = null;
  var addMatch = text.match(/(?:also\s+(?:can\s+(?:we|you)\s+)?add|maybe\s+(?:also\s+)?add|plus\s+(?:add\s+)?|can\s+(?:we|you)\s+(?:also\s+)?add|on\s+top\s+of\s+that|extra)\s+(?:an?\s+)?([^.,;!?]+)/i);
  if (addMatch && addMatch[1]) {
    var reqTitle = addMatch[1].trim().replace(/\s+if\s+.*$/i, '').replace(/\s+later$/i, '').replace(/\?+$/, '');
    if (reqTitle.length > 48) reqTitle = reqTitle.slice(0, 48);
    incomingRequest = {
      title: reqTitle,
      workloadPct: 20,
      points: 6,
      quote: '“' + addMatch[0].trim() + '”'
    };
  }

  var inputSignals = [];
  if (/\b(coming soon|will send|will share|later|pending|tbd)\b/i.test(text)) {
    inputSignals.push('Client mentioned upcoming materials — confirm exact handover date');
  }
  if (!/\b(budget|price|cost|rs|inr|\$|usd|eur)\b/i.test(text)) {
    inputSignals.push('Budget / fee ceiling not stated in brief');
  }
  preset.inputs.forEach(function (inp) { inputSignals.push(inp); });

  var decisions = [preset.decision];
  if (/\b(concept|style|theme|layout|design|color|palette|font|logo|ui|ux|finish)\b/i.test(text)) {
    decisions.push({
      title: 'Visual direction & primary layout sign-off',
      reversibility: 'medium',
      dependencies: 'Draft concepts, revision rounds',
      why: 'Confirming visual direction early avoids redoing detailed drafts.',
      deadline: 'Week 1'
    });
  }
  decisions.push({
    title: 'Final export formats & surface polish',
    reversibility: 'high',
    dependencies: 'Final handoff only',
    why: 'Surface polish and export formats can be adjusted right before delivery.',
    deadline: 'Before Delivery'
  });

  return {
    source: 'fallback',
    detectedDomain: detectedDomain,
    vaguePhrases: vaguePhrases,
    twins: twins,
    unclearSignals: unclearSignals.length ? unclearSignals : [{ text: 'Verify implicit timeline and revision boundaries', phrase: '' }],
    inputSignals: inputSignals,
    decisions: decisions,
    incomingRequest: incomingRequest
  };
}

function copilotFallback(message, domain, action, context) {
  var ctx = context || {};
  var clientName = ctx.clientName || 'Client';
  var projectTitle = ctx.projectTitle || 'this project';
  var topDecision = ctx.topDecision || 'primary structural/scope call';
  var firstInput = ctx.firstInput || 'missing client materials';
  var incomingTitle = ctx.incomingTitle || 'Requested Addition';
  var projectedPct = Number(ctx.projectedPct) || 120;
  var tradeoffSummary = ctx.tradeoffSummary || 'Select a scope trade-off to keep workload at 100%.';

  if (action === 'questions') {
    var qText = 'Polite questions for ' + clientName + ': (1) When can you share ' + firstInput.toLowerCase() + '? (2) Can we confirm "' + topDecision + '" before kickoff so downstream tasks are unblocked?';
    return {
      source: 'fallback',
      label: 'Rule Fallback — Client Questions',
      text: qText,
      replySnippet: 'Quick alignment questions:\n- Handover date for: ' + firstInput + '\n- Early confirmation needed on: ' + topDecision,
      workspacePatch: { type: 'signal_input', payload: 'Confirm target handover date for: ' + firstInput }
    };
  }

  if (action === 'v1') {
    var v1Text = 'Lower-scope v1 suggestion: Keep the 100% baseline intact and ship a lightweight v1 of "' + incomingTitle + '" (+10% workload, trimming -10% polish), or schedule the full addition for Phase 2.';
    return {
      source: 'fallback',
      label: 'Rule Fallback — Smaller v1 Scope',
      text: v1Text,
      replySnippet: 'Lower-scope v1 option: We can include a starter v1 of "' + incomingTitle + '" within the 100% baseline and defer the full version to Phase 2.',
      workspacePatch: { type: 'tradeoff_select', payload: 'v1' }
    };
  }

  if (action === 'assumptions') {
    var dom = String(domain || 'General');
    var tip = 'Verify revision caps, third-party dependencies, and sign-off turnaround before committing to fixed dates.';
    if (dom.indexOf('Architecture') !== -1) {
      tip = 'Confirm whether "standard fittings" includes MEP/wet-zone relocation or assumes existing plumbing stacks and non-load-bearing partitions only.';
    } else if (dom.indexOf('Web') !== -1) {
      tip = 'Verify payment gateway merchant credentials, SKU photo readiness, and whether admin/reporting screens are excluded from the 100% baseline.';
    } else if (dom.indexOf('Creative') !== -1) {
      tip = 'Confirm print vendor CAD dielines, Pantone vs CMYK profiles, and a strict 2-round revision cap before production.';
    }
    return {
      source: 'fallback',
      label: 'Rule Fallback — Hidden Assumptions',
      text: 'Domain check (' + dom + '): ' + tip,
      replySnippet: 'Assumption check (' + dom + '): ' + tip,
      workspacePatch: {
        type: 'twin',
        payload: {
          clientWords: '“Implicit domain assumption”',
          freelancerView: 'To Be Confirmed: ' + tip,
          linkedPhrase: ''
        }
      }
    };
  }

  if (action === 'tradeoff') {
    var trText = 'Trade-off summary (' + projectedPct + '% projected vs 100% baseline): ' + tradeoffSummary;
    return {
      source: 'fallback',
      label: 'Rule Fallback — Trade-Off Summary',
      text: trText,
      replySnippet: 'Scope Trade-Off (' + incomingTitle + '): ' + tradeoffSummary,
      workspacePatch: { type: 'signal_unclear', payload: 'Confirm client preference on Scope Exchange trade-off' }
    };
  }

  if (action === 'polish') {
    return {
      source: 'fallback',
      label: 'Rule Fallback — Draft Polish',
      text: 'Polished draft ready (connect GEMINI_API_KEY in .env for LLM rewriting).',
      replySnippet: String(message || '').trim(),
      workspacePatch: null
    };
  }

  var prompt = String(message || '').trim();
  var pLower = prompt.toLowerCase();
  var unclearItems = Array.isArray(ctx.unclearItems) ? ctx.unclearItems : [];
  var inputBlockers = Array.isArray(ctx.inputBlockers) ? ctx.inputBlockers : [];
  var openDecisions = Array.isArray(ctx.openDecisions) ? ctx.openDecisions : [];
  var overPct = Math.max(0, projectedPct - 100);

  if (/\b(risks?|blocks?|blockers?|blocking|missing|needs?|pending|first|priorit(?:y|ies)|unclear|worr(?:y|ies)|problems?)\b/i.test(pLower)) {
    var r1 = openDecisions[0] || topDecision;
    var r2 = inputBlockers[0] || firstInput;
    var r3 = unclearItems[0] || 'vague phrasing in the brief';
    var riskText = 'Top priorities for ' + clientName + ': (1) Decide "' + r1 + '" early; (2) Request "' + r2 + '"; (3) Clarify ' + r3 + '.';
    return {
      source: 'fallback',
      label: 'Co-Pilot — Risk & Priority Check',
      text: riskText,
      replySnippet: 'Before we begin ' + projectTitle + ', could we align on:\n- ' + r1 + '\n- ' + r2,
      workspacePatch: { type: 'signal_input', payload: 'Follow up on: ' + r2 }
    };
  }

  if (/\b(time|timeline|dates?|deadlines?|schedule|delays?|days?|when|long)\b/i.test(pLower)) {
    var timeText = overPct > 0
      ? ('Workload is at ' + projectedPct + '% (+' + overPct + '% over 100% baseline due to "' + incomingTitle + '"). Keep the original deadline by swapping a baseline item / using Smaller v1, or extend the schedule.')
      : ('Workload is within the 100% baseline. Lock "' + topDecision + '" first so downstream phases stay on schedule.');
    return {
      source: 'fallback',
      label: 'Co-Pilot — Schedule Analysis',
      text: timeText,
      replySnippet: 'Schedule note: ' + timeText,
      workspacePatch: overPct > 0 ? { type: 'tradeoff_select', payload: 'extend' } : { type: 'signal_unclear', payload: 'Confirm milestone dates after locking ' + topDecision }
    };
  }

  if (/\b(scope|budgets?|pric(?:e|ing)|fees?|costs?|swaps?|trade(?:-?offs?)?|v1|extras?|add(?:ition)?s?|capacity|points?|percents?|%)\b/i.test(pLower)) {
    var scopeText = overPct > 0
      ? ('"' + incomingTitle + '" pushes ' + projectTitle + ' to ' + projectedPct + '% (+' + overPct + '% over 100% baseline). ' + tradeoffSummary)
      : ('Current scope is balanced at ' + projectedPct + '% of the 100% baseline.');
    return {
      source: 'fallback',
      label: 'Co-Pilot — Scope & Capacity',
      text: scopeText,
      replySnippet: 'Scope check: ' + scopeText,
      workspacePatch: { type: 'tradeoff_select', payload: 'swap' }
    };
  }

  if (/\b(repl(?:y|ies)|emails?|messages?|say|ask|write|drafts?|clients?)\b/i.test(pLower)) {
    var msgText = 'Suggested client message for ' + clientName + ': Thank them for the brief, confirm baseline scope, ask for "' + firstInput + '", and request early sign-off on "' + topDecision + '".';
    return {
      source: 'fallback',
      label: 'Co-Pilot — Draft Reply Advice',
      text: msgText,
      replySnippet: 'Hi ' + clientName.split(' ')[0] + ', to keep ' + projectTitle + ' on track, could you share "' + firstInput + '" and confirm "' + topDecision + '"?',
      workspacePatch: { type: 'signal_input', payload: 'Await client response on: ' + firstInput }
    };
  }

  var summaryText = projectTitle + ' (' + domain + ') is at ' + projectedPct + '% load' +
    (overPct > 0 ? ' (+' + overPct + '% over baseline)' : '') +
    '. Next step for "' + prompt + '": lock "' + topDecision + '" and confirm "' + firstInput + '".';
  return {
    source: 'fallback',
    label: 'Co-Pilot — Project Insight',
    text: summaryText,
    replySnippet: 'Regarding ' + projectTitle + ': Let us confirm "' + topDecision + '" and "' + firstInput + '" before proceeding.',
    workspacePatch: { type: 'signal_unclear', payload: 'Review: ' + prompt.slice(0, 72) }
  };
}

module.exports = {
  detectDomainFromText: detectDomainFromText,
  analyzeFallback: analyzeFallback,
  copilotFallback: copilotFallback
};
