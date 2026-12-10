'use strict';

var path = require('path');
var express = require('express');
var dotenv = require('dotenv');
var fallback = require('./fallback');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

var app = express();
var PORT = Number(process.env.PORT) || 3000;
var ROOT_DIR = path.join(__dirname, '..');

app.use(express.json({ limit: '1mb' }));
app.use(express.static(ROOT_DIR));

function extractJsonBlock(rawText) {
  var cleaned = String(rawText || '').trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  var firstBrace = cleaned.indexOf('{');
  var lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  return JSON.parse(cleaned);
}

async function callGeminiJson(systemPrompt, userPrompt) {
  var apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    throw new Error('GEMINI_API_KEY not configured');
  }

  var url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + encodeURIComponent(apiKey);
  var response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!response.ok) {
    var errText = await response.text();
    throw new Error('Gemini HTTP ' + response.status + ': ' + errText.slice(0, 140));
  }

  var data = await response.json();
  var text = data && data.candidates && data.candidates[0] && data.candidates[0].content &&
    data.candidates[0].content.parts && data.candidates[0].content.parts[0] &&
    data.candidates[0].content.parts[0].text;

  if (!text) {
    throw new Error('Empty Gemini response');
  }
  return extractJsonBlock(text);
}

app.get('/api/health', function (req, res) {
  var apiKey = (process.env.GEMINI_API_KEY || '').trim();
  var hasKey = Boolean(apiKey && apiKey !== 'your_gemini_api_key_here');
  res.json({
    ok: true,
    aiAvailable: hasKey,
    model: 'gemini-2.5-flash'
  });
});

app.post('/api/analyze', async function (req, res) {
  var body = req.body || {};
  var message = String(body.message || '').trim();
  var projectTitle = String(body.projectTitle || '').trim();
  var hintDomain = String(body.domain || '').trim();

  if (!message) {
    return res.status(400).json({ error: 'message is required' });
  }

  var fb = fallback.analyzeFallback(message, hintDomain || null, projectTitle);
  var systemPrompt = 'You are ScopeMirror, an expectation-alignment analyzer for freelancers in any domain. ' +
    'Automatically detect the project domain from the title and message, then analyze hidden assumptions, vague wording, missing inputs, irreversible decisions, and scope additions. ' +
    'Return ONLY valid JSON with exact keys:\n' +
    '- detectedDomain: short human-readable domain string (e.g. "Architecture & Interior Design", "Web & Software", "Creative & Brand", "Video Production", etc.)\n' +
    '- vaguePhrases: array of exact substrings from the client message that are ambiguous\n' +
    '- twins: array of {clientWords, freelancerView, linkedPhrase}\n' +
    '- unclearSignals: array of {text, phrase}\n' +
    '- inputSignals: array of strings listing missing client assets, inputs, specs, budget, or dates\n' +
    '- decisions: array of {title, reversibility ("low"|"medium"|"high"), dependencies, why, deadline}\n' +
    '- incomingRequest: null or {title, workloadPct (integer 5-50), points (integer 1-15), quote}';
  var userPrompt = (projectTitle ? ('Project Title: ' + projectTitle + '\n') : '') + 'Client message:\n' + message;

  try {
    var parsed = await callGeminiJson(systemPrompt, userPrompt);
    var lowerMsg = message.toLowerCase();
    var validPhrases = (Array.isArray(parsed.vaguePhrases) ? parsed.vaguePhrases : [])
      .map(function (p) { return String(p || '').trim(); })
      .filter(function (p) { return p && lowerMsg.indexOf(p.toLowerCase()) !== -1; });

    var twins = (Array.isArray(parsed.twins) ? parsed.twins : []).map(function (t) {
      return {
        clientWords: String(t.clientWords || ''),
        freelancerView: String(t.freelancerView || 'To Be Confirmed'),
        linkedPhrase: String(t.linkedPhrase || '')
      };
    }).filter(function (t) { return t.clientWords; });

    var unclearSignals = (Array.isArray(parsed.unclearSignals) ? parsed.unclearSignals : []).map(function (u) {
      return { text: String(u.text || ''), phrase: String(u.phrase || '') };
    }).filter(function (u) { return u.text; });

    var inputSignals = (Array.isArray(parsed.inputSignals) ? parsed.inputSignals : [])
      .map(function (s) { return String(s || '').trim(); })
      .filter(Boolean);

    var decisions = (Array.isArray(parsed.decisions) ? parsed.decisions : []).map(function (d) {
      var rev = (d.reversibility === 'low' || d.reversibility === 'medium' || d.reversibility === 'high')
        ? d.reversibility
        : 'medium';
      return {
        title: String(d.title || 'Decision'),
        reversibility: rev,
        dependencies: String(d.dependencies || 'Downstream work'),
        why: String(d.why || ''),
        deadline: String(d.deadline || 'Before Kickoff')
      };
    }).filter(function (d) { return d.title; });

    var incomingRequest = parsed.incomingRequest && parsed.incomingRequest.title ? {
      title: String(parsed.incomingRequest.title),
      workloadPct: Math.max(5, Math.min(60, Number(parsed.incomingRequest.workloadPct) || 20)),
      points: Math.max(1, Math.min(20, Number(parsed.incomingRequest.points) || 6)),
      quote: String(parsed.incomingRequest.quote || '')
    } : fb.incomingRequest;

    return res.json({
      source: 'gemini',
      detectedDomain: String(parsed.detectedDomain || fb.detectedDomain || 'General').trim(),
      vaguePhrases: validPhrases.length ? validPhrases : fb.vaguePhrases,
      twins: twins.length ? twins : fb.twins,
      unclearSignals: unclearSignals.length ? unclearSignals : fb.unclearSignals,
      inputSignals: inputSignals.length ? inputSignals : fb.inputSignals,
      decisions: decisions.length ? decisions : fb.decisions,
      incomingRequest: incomingRequest
    });
  } catch (err) {
    return res.json(Object.assign({}, fb, { fallbackReason: err.message }));
  }
});

app.post('/api/copilot', async function (req, res) {
  var body = req.body || {};
  var message = String(body.message || '').trim();
  var domain = String(body.domain || 'General').trim();
  var action = String(body.action || 'custom').trim();
  var context = body.context || {};

  var fb = fallback.copilotFallback(message, domain, action, context);
  var systemPrompt = action === 'polish'
    ? 'You are ScopeMirror. Polish the freelancer reply draft so it is polite, concise, and preserves every scope number, question, and trade-off accurately. Return ONLY JSON: {"label":"Gemini — Polished Reply","text":"short note","replySnippet":"full polished reply"}.'
    : 'You are ScopeMirror Alignment Co-Pilot scoped strictly to one client thread. Return ONLY JSON: {"label":"AI Suggestion — Gemini","text":"concise 1-2 sentence guidance","replySnippet":"polite client-facing paragraph","signalText":"optional short signal string"}.';

  var userPrompt = 'Domain: ' + domain +
    '\nAction: ' + action +
    '\nClient Context: ' + JSON.stringify(context) +
    '\nInput / Prompt: ' + message;

  try {
    var parsed = await callGeminiJson(systemPrompt, userPrompt);
    var patch = fb.workspacePatch;
    if (parsed.signalText) {
      patch = { type: 'signal_unclear', payload: String(parsed.signalText) };
    }
    return res.json({
      source: 'gemini',
      label: String(parsed.label || 'AI Suggestion — Gemini'),
      text: String(parsed.text || fb.text),
      replySnippet: String(parsed.replySnippet || fb.replySnippet),
      workspacePatch: patch
    });
  } catch (err) {
    return res.json(Object.assign({}, fb, { fallbackReason: err.message }));
  }
});

app.listen(PORT, function () {
  console.log('ScopeMirror server listening on http://localhost:' + PORT);
});
