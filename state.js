/* ScopeMirror — State, Multi-Domain Presets & localStorage Persistence */
(function (global) {
  'use strict';

  var PROFILE_KEY = 'scopemirror_profile_v1';
  var WORKSPACE_KEY = 'scopemirror_workspace_v1';

  var DOMAIN_PRESETS = {
    'Architecture & Interior Design': {
      shortLabel: 'Architecture',
      sampleScenario: {
        clientName: 'Vikram Rao',
        project: 'Cafe & Bakery Interior Fit-Out',
        rawMessage: 'Looking for a warm rustic cafe interior with quick contractor handover, standard kitchen equipment hookups, and maybe add outdoor patio seating later.'
      }
    },
    'Web & Software': {
      shortLabel: 'Web & Software',
      sampleScenario: {
        clientName: 'Nadia Park',
        project: 'SaaS Booking Portal MVP',
        rawMessage: 'We need a simple client booking portal with calendar sync, fast onboarding, copy coming soon, and also add team billing if time permits.'
      }
    },
    'Creative & Brand': {
      shortLabel: 'Creative & Brand',
      sampleScenario: {
        clientName: 'Maya Lin',
        project: 'Botanical Skincare Brand & Packaging',
        rawMessage: 'We want a premium organic feel for 4 SKU boxes, a few rounds of tweaks, print-ready soon, and maybe add an animated launch kit later.'
      }
    },
    'General': {
      shortLabel: 'General',
      sampleScenario: {
        clientName: 'Jordan Ellis',
        project: 'Quarterly Investor Deck & Narrative',
        rawMessage: 'Need a crisp 18-slide deck with standard charts, financials coming soon, a few rounds of polish, and maybe add a one-pager later.'
      }
    }
  };

  var TRADEOFF_OPTIONS = [
    {
      id: 'swap',
      title: 'Swap / Remove Scope Item',
      shortTitle: 'Swap Scope Item',
      desc: 'Defer or remove a baseline deliverable so total workload stays at or below 100%.'
    },
    {
      id: 'extend',
      title: 'Extend Timeline',
      shortTitle: 'Extend Timeline',
      desc: 'Keep all deliverables and shift the delivery date to absorb the extra workload.'
    },
    {
      id: 'v1',
      title: 'Smaller v1 Scope',
      shortTitle: 'Smaller v1 Scope',
      desc: 'Deliver a lighter v1 of the incoming request and trim minor polish to hold 100% capacity.'
    },
    {
      id: 'fee',
      title: 'Adjust Capacity / Fee',
      shortTitle: 'Adjust Capacity / Fee',
      desc: 'Add paid studio capacity above 100% to ship the new request on the original date.'
    }
  ];

  function createDefaultClients() {
    return [
      {
        id: 'rohan',
        name: 'Rohan Mehta',
        project: '2BHK Architectural Layout',
        domain: 'Architecture & Interior Design',
        targetDate: 'Jan 20, 2027',
        baselineCapacity: 30,
        baselineItems: [
          { id: 'b1', title: '2BHK Spatial Floor Plan & Circulation', points: 10 },
          { id: 'b2', title: 'Kitchen & Bath Wet-Zone Layouts', points: 8 },
          { id: 'b3', title: 'Electrical & Lighting Point Plan', points: 6 },
          { id: 'b4', title: 'Living/Dining 3D Elevation View', points: 6 }
        ],
        incomingRequest: {
          title: 'Add Home Office / Study Nook',
          points: 6,
          quote: '“maybe add a home office later if space allows”',
          origin: 'AI Suggestion — Working Estimate'
        },
        selectedTradeoff: null,
        swapItemId: 'b4',
        rawMessage: 'We want a spacious modern living area with standard fittings, quick municipal approval, and maybe add a home office later if space allows.',
        vaguePhrases: ['spacious modern living area', 'standard fittings', 'quick municipal approval', 'add a home office later'],
        twins: [
          {
            id: 't1',
            clientWords: '“spacious modern living area”',
            freelancerView: 'Open-plan living/dining (420 sq ft) using non-structural partition removal only.',
            linkedPhrase: 'spacious modern living area',
            origin: 'Human Confirmed',
            status: 'Approved'
          },
          {
            id: 't2',
            clientWords: '“standard fittings”',
            freelancerView: 'Mid-tier modular electrical & plumbing fixtures; custom joinery excluded unless scoped.',
            linkedPhrase: 'standard fittings',
            origin: 'AI Suggestion',
            status: 'Flagged'
          },
          {
            id: 't3',
            clientWords: '“quick municipal approval” + “add a home office later”',
            freelancerView: 'Authority review takes 14–21 days; Home Office (+20% workload) requires Scope Exchange before MEP lock.',
            linkedPhrase: 'add a home office later',
            origin: 'Rule Flagged',
            status: 'Flagged'
          }
        ],
        radar: [
          {
            id: 'r1',
            title: 'Load-bearing wall & room layout lock',
            reversibility: 'low',
            dependencies: 'MEP routing, municipal permits, flooring grid',
            why: 'Moving partitions after structural and permit sign-off invalidates electrical and plumbing drawings.',
            deadline: 'Dec 15, 2026',
            approved: false,
            origin: 'Rule Ranked'
          },
          {
            id: 'r2',
            title: 'Kitchen & bath wet-zone plumbing stacks',
            reversibility: 'medium',
            dependencies: 'Drain slope, kitchen cabinetry, tile layout',
            why: 'Wet-zone changes affect core drainage risers and waterproof membrane layout.',
            deadline: 'Dec 18, 2026',
            approved: false,
            origin: 'AI Suggestion'
          },
          {
            id: 'r3',
            title: 'Wall paint palette & loose furniture finishes',
            reversibility: 'high',
            dependencies: 'Final styling phase only',
            why: 'Surface colors and loose fixtures can be swapped late with zero structural rework.',
            deadline: 'Jan 08, 2027',
            approved: true,
            origin: 'Human Confirmed'
          }
        ],
        signals: {
          unclear: [
            { id: 'u1', text: '“spacious modern living area” — exact sq ft allocation open', phrase: 'spacious modern living area', resolved: false },
            { id: 'u2', text: '“standard fittings” — fixture tier & brand grade unconfirmed', phrase: 'standard fittings', resolved: false },
            { id: 'u3', text: '“quick municipal approval” — authority turnaround outside studio control', phrase: 'quick municipal approval', resolved: false }
          ],
          inputs: [
            { id: 'i1', text: 'Measured site plot dimensions & column plan missing', resolved: false },
            { id: 'i2', text: 'Sanitary & lighting fixture budget tier unconfirmed', resolved: false }
          ]
        },
        snapshots: [
          {
            id: 'v1',
            label: 'v1 Baseline',
            date: 'Dec 06, 2026',
            pointsLabel: '100% (30 pts)',
            tradeoffTitle: 'Original Agreement',
            summary: '2BHK spatial plan (33%), wet-zones (27%), electrical plan (20%), 3D elevation (20%).',
            freelancerApproved: true,
            clientApproved: true
          }
        ],
        readinessTasks: [
          { id: 'rr1', title: 'Measured site plot dimensions', owner: 'Client', completed: false, due: 'Dec 13, 2026', note: 'Laser-measured boundary & wall thickness.' },
          { id: 'rr2', title: 'Load-bearing column plan', owner: 'Client', completed: false, due: 'Dec 14, 2026', note: 'Structural drawings from builder.' },
          { id: 'rr3', title: 'Society NOC / permit rules', owner: 'Client', completed: true, due: 'Dec 10, 2026', note: 'Standard municipal rules shared.' },
          { id: 'rr4', title: 'Fixture & finish budget tier', owner: 'Client', completed: false, due: 'Dec 15, 2026', note: 'Confirm mid-tier vs modular range.' },
          { id: 'rr5', title: 'Inspiration layout references', owner: 'Client', completed: true, due: 'Dec 08, 2026', note: '4 living room moodboard links.' }
        ],
        responsibilities: {
          client: [
            { id: 'rc1', task: 'Share measured site dimensions', due: 'Dec 13, 2026', status: 'Pending', dependency: 'Blocks 2BHK Floor Plan' },
            { id: 'rc2', task: 'Confirm load-bearing wall constraints', due: 'Dec 15, 2026', status: 'Blocked', dependency: 'Blocks MEP & permits' },
            { id: 'rc3', task: 'Approve living room concept', due: 'Dec 09, 2026', status: 'Completed', dependency: 'Unblocked 3D elevation' }
          ],
          freelancer: [
            { id: 'rf1', task: 'Draft 2BHK circulation plan', due: 'Dec 17, 2026', status: 'In Progress', dependency: 'Uses draft grid until site dims arrive' },
            { id: 'rf2', task: 'Map wet-zone plumbing points', due: 'Dec 19, 2026', status: 'Blocked', dependency: 'Waiting on wall constraints' },
            { id: 'rf3', task: 'Prepare electrical point sheet', due: 'Dec 22, 2026', status: 'Pending', dependency: 'Depends on wet-zone points' }
          ]
        },
        replyDraft: ''
      },
      {
        id: 'aanya',
        name: 'Aanya Sharma',
        project: 'E-Commerce Web Store',
        domain: 'Web & Software',
        targetDate: 'Jan 15, 2027',
        baselineCapacity: 30,
        baselineItems: [
          { id: 'w1', title: 'User Login & Account Basics', points: 6 },
          { id: 'w2', title: 'Product Gallery & Category Filters', points: 8 },
          { id: 'w3', title: 'Shopping Cart & Checkout Flow', points: 8 },
          { id: 'w4', title: 'Responsive Mobile & Desktop Layout', points: 8 }
        ],
        incomingRequest: {
          title: 'Add Wishlist Feature',
          points: 6,
          quote: '“Also can we add a Wishlist?”',
          origin: 'AI Suggestion — Working Estimate'
        },
        selectedTradeoff: 'swap',
        swapItemId: 'w2',
        rawMessage: 'Need a clean 20-day store with login, product gallery, cart, and responsive layout. Brand assets coming soon. Also can we add a Wishlist?',
        vaguePhrases: ['clean 20-day store', 'assets coming soon', 'add a Wishlist'],
        twins: [
          {
            id: 'at1',
            clientWords: '“clean 20-day store”',
            freelancerView: '4 core storefront modules (100% baseline) with 2-level category filters and guest + login checkout.',
            linkedPhrase: 'clean 20-day store',
            origin: 'Human Confirmed',
            status: 'Approved'
          },
          {
            id: 'at2',
            clientWords: '“assets coming soon” + “add a Wishlist”',
            freelancerView: '24 SKU photos needed by Dec 14; Wishlist (+20% workload) requires Scope Exchange to protect Jan 15 launch.',
            linkedPhrase: 'add a Wishlist',
            origin: 'AI Suggestion',
            status: 'Flagged'
          }
        ],
        radar: [
          {
            id: 'ar1',
            title: 'Payment gateway selection (Stripe vs. Razorpay)',
            reversibility: 'low',
            dependencies: 'Checkout webhooks, tax rules, refund QA',
            why: 'Switching payment gateways after checkout integration requires rewriting webhook handlers and order state.',
            deadline: 'Dec 14, 2026',
            approved: false,
            origin: 'Rule Ranked'
          },
          {
            id: 'ar2',
            title: 'Product catalogue taxonomy (2-level vs 3-level)',
            reversibility: 'medium',
            dependencies: 'URL routing, navigation menu, filter sidebar',
            why: 'Category depth shapes URL structure and filter queries across gallery pages.',
            deadline: 'Dec 17, 2026',
            approved: false,
            origin: 'AI Suggestion'
          },
          {
            id: 'ar3',
            title: 'Primary button & badge color tokens',
            reversibility: 'high',
            dependencies: 'CSS design tokens only',
            why: 'Stored as CSS variables; can be adjusted in minutes without touching logic.',
            deadline: 'Jan 05, 2027',
            approved: true,
            origin: 'Human Confirmed'
          }
        ],
        signals: {
          unclear: [
            { id: 'au1', text: '“clean 20-day store” — filter depth & search behavior undefined', phrase: 'clean 20-day store', resolved: false },
            { id: 'au2', text: '“assets coming soon” — exact photo handover date missing', phrase: 'assets coming soon', resolved: false }
          ],
          inputs: [
            { id: 'ai1', text: '24 SKU product photos & descriptions missing', resolved: false },
            { id: 'ai2', text: 'Payment provider merchant account ID pending', resolved: false }
          ]
        },
        snapshots: [
          {
            id: 'av1',
            label: 'v1 Baseline',
            date: 'Dec 05, 2026',
            pointsLabel: '100% (30 pts)',
            tradeoffTitle: 'Original Agreement',
            summary: 'Login (20%), Product Gallery (27%), Shopping Cart (27%), Responsive Layout (26%).',
            freelancerApproved: true,
            clientApproved: true
          }
        ],
        readinessTasks: [
          { id: 'ar_t1', title: '24 SKU product photos', owner: 'Client', completed: false, due: 'Dec 12, 2026', note: 'Min 1600px wide studio shots.' },
          { id: 'ar_t2', title: 'Product descriptions & sizing', owner: 'Client', completed: false, due: 'Dec 13, 2026', note: 'Copy and care specs for 12 SKUs.' },
          { id: 'ar_t3', title: 'Brand logo & typography', owner: 'Client', completed: true, due: 'Dec 08, 2026', note: 'SVG suite uploaded.' },
          { id: 'ar_t4', title: 'Merchant account details', owner: 'Client', completed: true, due: 'Dec 09, 2026', note: 'Sandbox IDs shared.' },
          { id: 'ar_t5', title: 'Design references', owner: 'Client', completed: true, due: 'Dec 07, 2026', note: '3 storefront references attached.' },
          { id: 'ar_t6', title: 'About & Shipping copy', owner: 'Client', completed: true, due: 'Dec 10, 2026', note: 'Static page copy finalized.' },
          { id: 'ar_t7', title: 'Final milestone approver', owner: 'Client', completed: false, due: 'Dec 14, 2026', note: 'Assign single sign-off owner.' }
        ],
        responsibilities: {
          client: [
            { id: 'ac1', task: 'Upload 24 SKU product photos', due: 'Dec 12, 2026', status: 'Pending', dependency: 'Blocks Product Gallery QA' },
            { id: 'ac2', task: 'Confirm payment gateway', due: 'Dec 14, 2026', status: 'Blocked', dependency: 'Blocks Checkout integration' },
            { id: 'ac3', task: 'Approve homepage layout', due: 'Dec 09, 2026', status: 'Completed', dependency: 'Unblocked Hero & Nav build' }
          ],
          freelancer: [
            { id: 'af1', task: 'Build product gallery grid', due: 'Dec 16, 2026', status: 'In Progress', dependency: 'Uses placeholder cards until photos arrive' },
            { id: 'af2', task: 'Integrate checkout webhooks', due: 'Dec 18, 2026', status: 'Blocked', dependency: 'Waiting on gateway confirmation' },
            { id: 'af3', task: 'Complete responsive QA', due: 'Dec 21, 2026', status: 'Pending', dependency: 'Depends on gallery & checkout' }
          ]
        },
        replyDraft: ''
      },
      {
        id: 'maya',
        name: 'Maya Lin',
        project: 'Botanical Skincare Brand & Packaging',
        domain: 'Creative & Brand',
        targetDate: 'Jan 25, 2027',
        baselineCapacity: 24,
        baselineItems: [
          { id: 'm1', title: 'Primary Logo & Wordmark System', points: 8 },
          { id: 'm2', title: 'Typography & Earth-Tone Color Ledger', points: 6 },
          { id: 'm3', title: '4 SKU Packaging Dieline Layouts', points: 6 },
          { id: 'm4', title: 'Print & Brand Usage Guide', points: 4 }
        ],
        incomingRequest: {
          title: 'Animated Social Launch Kit',
          points: 6,
          quote: '“maybe add an animated launch kit later”',
          origin: 'AI Suggestion — Working Estimate'
        },
        selectedTradeoff: 'v1',
        swapItemId: 'm4',
        rawMessage: 'We want a premium organic feel for 4 SKU boxes, a few rounds of tweaks, print-ready soon, and maybe add an animated launch kit later.',
        vaguePhrases: ['premium organic feel', 'a few rounds of tweaks', 'print-ready soon', 'launch kit later'],
        twins: [
          {
            id: 'mt1',
            clientWords: '“premium organic feel”',
            freelancerView: 'Uncoated textured stock with serif wordmark and 2-color soy-ink palette; foil stamping excluded from print estimate.',
            linkedPhrase: 'premium organic feel',
            origin: 'Human Confirmed',
            status: 'Approved'
          },
          {
            id: 'mt2',
            clientWords: '“a few rounds of tweaks” + “print-ready soon”',
            freelancerView: 'Includes 2 structured revision rounds; print-ready export requires final printer dielines by Dec 16.',
            linkedPhrase: 'a few rounds of tweaks',
            origin: 'AI Suggestion',
            status: 'Flagged'
          }
        ],
        radar: [
          {
            id: 'mr1',
            title: 'Box dieline dimensions & regulatory ingredient lock',
            reversibility: 'low',
            dependencies: 'Print plates, die-cut tooling, barcode placement',
            why: 'Changing box dimensions or FDA/INCI copy after dieline lock requires rebuilding all 4 mechanicals.',
            deadline: 'Dec 16, 2026',
            approved: false,
            origin: 'Rule Ranked'
          },
          {
            id: 'mr2',
            title: 'Primary mark & label hierarchy',
            reversibility: 'medium',
            dependencies: '4 SKU packaging fronts, brand book',
            why: 'Front-of-pack typography hierarchy cascades across all SKU sizes.',
            deadline: 'Dec 21, 2026',
            approved: true,
            origin: 'Human Confirmed'
          },
          {
            id: 'mr3',
            title: 'Social launch static template accents',
            reversibility: 'high',
            dependencies: 'Digital marketing handoff only',
            why: 'Social templates can be adjusted after print files go to press.',
            deadline: 'Jan 14, 2027',
            approved: true,
            origin: 'Human Confirmed'
          }
        ],
        signals: {
          unclear: [
            { id: 'mu1', text: '“a few rounds of tweaks” — revision cap not fixed (propose 2 rounds)', phrase: 'a few rounds of tweaks', resolved: false },
            { id: 'mu2', text: '“print-ready soon” — printer Pantone/CMYK profile unconfirmed', phrase: 'print-ready soon', resolved: false }
          ],
          inputs: [
            { id: 'mi1', text: 'Print vendor CAD dieline files missing', resolved: false },
            { id: 'mi2', text: 'Final INCI ingredient & net-weight text pending', resolved: false }
          ]
        },
        snapshots: [
          {
            id: 'mv1',
            label: 'v1 Baseline',
            date: 'Dec 07, 2026',
            pointsLabel: '100% (24 pts)',
            tradeoffTitle: 'Original Agreement',
            summary: 'Logo system (33%), Color/Type ledger (25%), 4 SKU Dielines (25%), Usage guide (17%).',
            freelancerApproved: true,
            clientApproved: true
          }
        ],
        readinessTasks: [
          { id: 'mr_t1', title: 'Print vendor CAD dielines', owner: 'Client', completed: false, due: 'Dec 14, 2026', note: 'Exact fold & bleed specs for 4 SKUs.' },
          { id: 'mr_t2', title: 'Final INCI ingredient text', owner: 'Client', completed: false, due: 'Dec 15, 2026', note: 'Regulatory net weight & batch text.' },
          { id: 'mr_t3', title: 'Brand moodboard sign-off', owner: 'Client', completed: true, due: 'Dec 08, 2026', note: 'Botanical editorial palette approved.' },
          { id: 'mr_t4', title: 'SKU naming hierarchy', owner: 'Client', completed: true, due: 'Dec 09, 2026', note: 'All 4 product names locked.' }
        ],
        responsibilities: {
          client: [
            { id: 'mc1', task: 'Send printer CAD dielines', due: 'Dec 14, 2026', status: 'Blocked', dependency: 'Blocks 4 SKU mechanicals' },
            { id: 'mc2', task: 'Confirm INCI copy & net weight', due: 'Dec 15, 2026', status: 'Pending', dependency: 'Blocks back-panel layout' },
            { id: 'mc3', task: 'Approve botanical moodboard', due: 'Dec 08, 2026', status: 'Completed', dependency: 'Unblocked logo exploration' }
          ],
          freelancer: [
            { id: 'mf1', task: 'Draft primary wordmark system', due: 'Dec 16, 2026', status: 'In Progress', dependency: 'On track for review' },
            { id: 'mf2', task: 'Build 4 SKU packaging mechanicals', due: 'Dec 20, 2026', status: 'Blocked', dependency: 'Waiting on printer dielines' },
            { id: 'mf3', task: 'Export print & brand usage guide', due: 'Dec 24, 2026', status: 'Pending', dependency: 'Depends on SKU approval' }
          ]
        },
        replyDraft: ''
      }
    ];
  }

  function safeGet(key) {
    try {
      if (!global.localStorage) return null;
      var raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }

  function safeSet(key, value) {
    try {
      if (!global.localStorage) return false;
      global.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }

  function loadProfile() {
    var p = safeGet(PROFILE_KEY);
    if (!p || typeof p !== 'object') return null;
    return {
      name: p.name || 'Elena Vance',
      role: p.role || 'Vance Studio · Principal',
      preferredDomain: p.preferredDomain || 'Architecture & Interior Design',
      signedIn: Boolean(p.signedIn)
    };
  }

  function saveProfile(profile) {
    return safeSet(PROFILE_KEY, {
      name: profile.name || 'Elena Vance',
      role: profile.role || 'Studio Principal',
      preferredDomain: profile.preferredDomain || 'General',
      signedIn: Boolean(profile.signedIn)
    });
  }

  function signOutProfile() {
    var current = loadProfile();
    if (current) {
      current.signedIn = false;
      saveProfile(current);
    }
  }

  function loadWorkspace() {
    var saved = safeGet(WORKSPACE_KEY);
    if (saved && Array.isArray(saved.clients) && saved.clients.length > 0) {
      return {
        clients: saved.clients,
        activeClientId: saved.activeClientId || saved.clients[0].id
      };
    }
    var defaults = createDefaultClients();
    return {
      clients: defaults,
      activeClientId: defaults[0].id
    };
  }

  function saveWorkspace(state) {
    return safeSet(WORKSPACE_KEY, {
      clients: state.clients,
      activeClientId: state.activeClientId
    });
  }

  function resetWorkspace() {
    var defaults = createDefaultClients();
    var fresh = {
      clients: defaults,
      activeClientId: defaults[0].id
    };
    saveWorkspace(fresh);
    return fresh;
  }

  global.ScopeMirrorState = {
    DOMAIN_PRESETS: DOMAIN_PRESETS,
    TRADEOFF_OPTIONS: TRADEOFF_OPTIONS,
    createDefaultClients: createDefaultClients,
    loadProfile: loadProfile,
    saveProfile: saveProfile,
    signOutProfile: signOutProfile,
    loadWorkspace: loadWorkspace,
    saveWorkspace: saveWorkspace,
    resetWorkspace: resetWorkspace
  };
})(window);
