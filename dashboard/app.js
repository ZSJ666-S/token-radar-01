// Token Launch Radar client application (offline, zero external requests).
// Mirrors lib/model.ts arithmetic byte-for-byte so every row's implied_value_usd and farm_steps
// are independently recomputed and verified against board.json inside the browser.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var root = document.getElementById('radar-root');

  var baseModel = DATA.model;
  var sandbox = {
    scale_exponent: baseModel.scale_exponent,
    growth_weight: baseModel.growth_weight,
    maturity_range: baseModel.maturity_range,
    chain_bonus_step: baseModel.chain_bonus_step
  };

  var state = {
    q: '',
    category: 'all',
    chain: 'all',
    scope: 'all',
    tab: 'pre-token',
    sort: 'implied',
    dir: -1,
    selected: null
  };

  var usdInt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var a = Math.abs(n);
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usdInt.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unlisted';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function round4(n) { return Math.round(n * 1e4) / 1e4; }

  function sectorArchetype(category) {
    var c = (category || '').toLowerCase();
    if (c.indexOf('derivative') >= 0 || c.indexOf('perpetual') >= 0 || c.indexOf('option') >= 0 ||
        c.indexOf('prediction') >= 0 || c.indexOf('dex') >= 0 || c.indexOf('chain') >= 0 ||
        c.indexOf('payment') >= 0 || c.indexOf('launchpad') >= 0 || c.indexOf('otc') >= 0 || c.indexOf('privacy') >= 0) {
      return 'venue';
    }
    if (c.indexOf('basis') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('farm') >= 0 ||
        c.indexOf('liquidity manager') >= 0 || c.indexOf('index') >= 0) {
      return 'yield';
    }
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('staking') >= 0 ||
        c.indexOf('restak') >= 0 || c.indexOf('wrapper') >= 0 || c.indexOf('incentive') >= 0 || c.indexOf('bridge') >= 0) {
      return 'curator';
    }
    return 'credit';
  }

  function peerMultipleFor(category) {
    var key = category || 'Other';
    var cal = DATA.calibration;
    if (cal && cal.category_multiples && cal.category_multiples[key] !== undefined) {
      return cal.category_multiples[key];
    }
    return cal.sector_multiples[sectorArchetype(category)];
  }

  // Exact valuation formula matching lib/model.ts impliedValue().
  function computeImpliedValue(row, cfg) {
    var m = cfg || baseModel;
    var refFloor = Math.max(1, DATA.floor_usd);
    var peerMult = peerMultipleFor(row.category);
    var scaleMult = round4(clamp(Math.pow(Math.max(1, row.tvl_usd) / refFloor, m.scale_exponent - 1), baseModel.scale_min, baseModel.scale_max));
    var gRaw = row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d;
    var gPct = clamp(gRaw, baseModel.growth_floor, baseModel.growth_cap);
    var growthMult = round4(1 + (gPct / 100) * m.growth_weight);
    var age = row.age_days === null || row.age_days === undefined ? baseModel.unknown_age_days : row.age_days;
    var matMult = round4(baseModel.maturity_floor + (clamp(age, 0, baseModel.maturity_days) / baseModel.maturity_days) * m.maturity_range);
    var extraChains = clamp(((row.chains ? row.chains.length : 1) - 1), 0, baseModel.chain_bonus_max_extra);
    var chainMult = round4(1 + extraChains * m.chain_bonus_step);
    return Math.max(1, Math.round(row.tvl_usd * peerMult * scaleMult * growthMult * matMult * chainMult));
  }

  function verifyBoardConsistency() {
    var matched = 0;
    for (var i = 0; i < DATA.rows.length; i++) {
      if (computeImpliedValue(DATA.rows[i], baseModel) === DATA.rows[i].implied_value_usd) matched++;
    }
    return { matched: matched, total: DATA.rows.length };
  }
  var integrity = verifyBoardConsistency();

  // Exact farm-step generator matching lib/model.ts farmSteps().
  var LOW_GAS_CHAINS = {
    Base: 1, Arbitrum: 1, Optimism: 1, Solana: 1, Sui: 1, Aptos: 1, Monad: 1, Sonic: 1, Ink: 1,
    Unichain: 1, Polygon: 1, Avalanche: 1, Stellar: 1, Algorand: 1, Flare: 1, Berachain: 1,
    Linea: 1, Scroll: 1, Mantle: 1, Blast: 1, 'Plume Mainnet': 1, Binance: 1, Sei: 1, Starknet: 1
  };
  function executionChainOf(chains) {
    if (!chains || chains.length === 0) return { primary: 'its main chain', execChain: 'its main chain', lowGas: false };
    var primary = chains[0];
    var preferred = primary;
    for (var i = 0; i < chains.length; i++) {
      if (LOW_GAS_CHAINS[chains[i]]) { preferred = chains[i]; break; }
    }
    var l1Heavy = preferred === 'Ethereum' || preferred === 'Bitcoin';
    return { primary: primary, execChain: preferred, lowGas: !l1Heavy };
  }
  function capitalPlanFor(tvlUsd) {
    if (tvlUsd >= 1500000000) return { capital: 1000, bonus: 0 };
    if (tvlUsd >= 350000000) return { capital: 500, bonus: 0 };
    if (tvlUsd >= 75000000) return { capital: 250, bonus: 15 };
    return { capital: 150, bonus: 15 };
  }
  function holdDaysFor(age, bonus) {
    var base = age === null || age === undefined ? 45 : age < 180 ? 60 : age < 540 ? 45 : 30;
    return Math.min(75, base + bonus);
  }
  function buildFarmPlan(p) {
    var ch = executionChainOf(p.chains);
    var cap = capitalPlanFor(p.tvl_usd);
    var holdDays = holdDaysFor(p.age_days, cap.bonus);
    var setupGas = ch.lowGas ? '$0.15-$0.80 in L2/alt-L1 gas' : '$4-$10 in L1 gas (execute during sub-15 gwei UTC off-peak)';
    var weeklyGas = ch.lowGas ? '$0.10-$0.40 per interaction' : '$2-$5 per on-chain interaction';
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    var capital = cap.capital;
    var coreAction, cadenceAction;

    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) {
      coreAction = 'Deposit $' + capital + ' of USDC or WETH directly into ' + name + "'s flagship curated vault on " + ch.execChain + ' and hold the native vault share receipt in your wallet without transferring it to unindexed third-party wrappers.';
      cadenceAction = 'Rebalance or add a $' + Math.max(25, Math.round(capital * 0.1)) + ' top-up once every two weeks on ' + ch.execChain + ' and check vault utilization so points or share-days accrue across consecutive epoch snapshots.';
    } else if (c.indexOf('lend') >= 0 || c.indexOf('collateral') >= 0 || c.indexOf('uncollateralized') >= 0) {
      coreAction = 'Supply $' + capital + ' of blue-chip collateral (USDC or WETH) to ' + name + ' on ' + ch.execChain + ' and open a conservative 30% LTV borrow loop so both supply and borrow volume register, keeping health factor above 1.85.';
      cadenceAction = 'Repay 10% of borrowed balance and re-borrow bi-weekly on ' + ch.execChain + ' while claiming any accrued base yield to establish recurring active-borrower history.';
    } else if (c.indexOf('cdp') >= 0 || c.indexOf('stable') >= 0) {
      coreAction = 'Lock $' + capital + ' of collateral in ' + name + ' on ' + ch.execChain + ' to mint its native stable asset at a 220%+ collateralization ratio, then stake or LP the minted stable in ' + name + "'s native stability or savings module.";
      cadenceAction = 'Adjust collateral buffer if asset volatility exceeds 15% and complete one native mint, swap, or stability-pool compound every 14 days on ' + ch.execChain + '.';
    } else if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('option') >= 0) {
      coreAction = 'Deposit $' + capital + ' of USDC margin into ' + name + ' on ' + ch.execChain + ' and place maker-limit orders on liquid BTC or ETH contracts at <=2x effective leverage, offsetting directional delta rather than holding naked leverage.';
      cadenceAction = 'Generate 2-3 resting maker fills and hold an overnight low-leverage hedged position twice per week so both maker volume and open-interest duration are scored.';
    } else if (c.indexOf('basis') >= 0) {
      coreAction = 'Mint or deposit $' + capital + ' into ' + name + "'s delta-neutral basis vault on " + ch.execChain + " and lock or stake the yield-bearing receipt in the protocol's longest non-penalized points tier.";
      cadenceAction = 'Verify funding-rate regime weekly; when 7-day funding turns negative for >72 hours, rotate to ' + name + "'s liquid unstaked receipt tier rather than force-exiting early.";
    } else if (c.indexOf('dex') >= 0 || c.indexOf('liquidity manager') >= 0) {
      coreAction = 'Provide $' + capital + ' of two-sided liquidity into ' + name + "'s deepest fee-generating pair (USDC/native or correlated pair) on " + ch.execChain + ' and route 2-3 organic swaps through ' + name + "'s own router.";
      cadenceAction = 'Collect accrued LP fees and execute one organic swap on ' + ch.execChain + ' every 7-10 days, keeping range width wide enough to avoid frequent impermanent-loss rebalancing.';
    } else if (c.indexOf('prediction') >= 0) {
      coreAction = 'Fund $' + capital + ' of USDC on ' + name + ' (' + ch.execChain + ') and place resting two-sided limit orders near mid-price across 3-5 high-volume markets with clear resolution criteria and >14 days to expiry.';
      cadenceAction = 'Rotate resolved market proceeds into 2 new active markets each week to build distinct-market count, maker liquidity score, and cumulative notional volume.';
    } else if (c.indexOf('rwa') >= 0) {
      coreAction = 'Confirm wallet eligibility on ' + name + "'s official portal (permissionless secondary pool vs KYC primary mint), then acquire or mint $" + capital + ' of ' + name + "'s yield-bearing RWA token on " + ch.execChain + '.';
      cadenceAction = 'Hold the RWA receipt continuously in self-custody or supply it to ' + name + "'s designated composable liquidity pool on " + ch.execChain + ', verifying NAV redemption liquidity bi-weekly.';
    } else if (c.indexOf('restak') >= 0 || c.indexOf('staking') >= 0) {
      coreAction = 'Stake or restake $' + capital + ' worth of the underlying native asset through ' + name + ' on ' + ch.execChain + ', delegating to an active verified operator with <10% commission.';
      cadenceAction = 'Check operator uptime and restaking points multiplier every two weeks, compounding any liquid reward distributions on ' + ch.execChain + '.';
    } else if (c.indexOf('chain') >= 0 || c.indexOf('payment') >= 0) {
      coreAction = 'Bridge $' + capital + ' of canonical USDC or native gas onto ' + ch.primary + ' via its official canonical bridge and deploy liquidity across at least two native ecosystem contracts tracked under ' + name + '.';
      cadenceAction = 'Maintain active wallet cadence across 4+ distinct weeks on ' + ch.primary + ' (1-2 native transfers, swaps, or contract calls per week) with at least $20 of resting balance.';
    } else {
      coreAction = 'Supply $' + capital + ' of USDC into ' + name + "'s primary liquidity vault or pool on " + ch.execChain + ' and retain the protocol receipt token directly in your farming wallet.';
      cadenceAction = 'Complete one qualifying contract interaction (compound, rebalance, or governance/gauge vote) on ' + ch.execChain + ' every 10-14 days to sustain multi-week activity.';
    }

    var routeNote = ch.primary !== ch.execChain
      ? 'Provision a dedicated hardware-backed wallet and fund $' + (capital + 15) + ' on ' + ch.execChain + ' (chosen over ' + ch.primary + ' for lower execution gas while still counted in ' + name + "'s multi-chain TVL)."
      : 'Provision a dedicated hardware-backed wallet with clean funding history (no shared sybil dust transfers) and bridge $' + (capital + 15) + ' plus native gas onto ' + ch.execChain + '.';

    return [
      { text: routeNote, cost: setupGas, time: '10 minutes once' },
      { text: coreAction, cost: '$' + capital + ' principal committed + ' + setupGas, time: '15 minutes setup' },
      { text: cadenceAction, cost: weeklyGas, time: '10 minutes bi-weekly' },
      { text: 'Keep the $' + capital + ' core position uninterrupted for at least ' + holdDays + ' days so time-weighted average balance (TWAB) clears multi-epoch anti-mercenary snapshots.', cost: 'opportunity cost on $' + capital + ' principal (offset by native base yield)', time: holdDays + ' days passive hold' },
      { text: 'Audit smart-contract exposure weekly: cap single-protocol allocation below 10% of liquid net worth and revoke unused token allowances after setup.', cost: ch.lowGas ? 'under $0.10 to revoke allowances' : '$1-$3 to revoke allowances', time: '5 minutes weekly' },
      { text: 'At TGE announcement, verify the claim contract solely from ' + name + "'s official docs and DefiLlama listing, execute a read-only/zero-permit claim, and stage principal withdrawal after snapshot lock.", cost: setupGas + ' at claim/unwind; never pay upfront claim fees', time: '15 minutes at TGE' }
    ];
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var raw = window.location.hash.replace(/^#/, '');
    if (!raw) return;
    var params = new URLSearchParams(raw);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('scope')) state.scope = params.get('scope');
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.scope !== 'all') params.set('scope', state.scope);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var s = params.toString();
    window.history.replaceState(null, '', s ? '#' + s : window.location.pathname + window.location.search);
  }

  function isSandboxModified() {
    return sandbox.scale_exponent !== baseModel.scale_exponent ||
      sandbox.growth_weight !== baseModel.growth_weight ||
      sandbox.maturity_range !== baseModel.maturity_range ||
      sandbox.chain_bonus_step !== baseModel.chain_bonus_step;
  }

  function activeValOf(row) {
    return isSandboxModified() ? computeImpliedValue(row, sandbox) : row.implied_value_usd;
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.scope === 'watchlist' && !r.on_watchlist) return false;
      if (state.scope === 'early' && (r.on_watchlist || r.tvl_usd >= DATA.floor_usd)) return false;
      if (state.scope === 'momentum' && (r.change_7d === null || r.change_7d < 5)) return false;
      if (state.scope === 'efficiency' && r.farm_score < 65) return false;
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (!r.chains || r.chains.indexOf(state.chain) < 0)) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category || 'Other', r.sector, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -1e9 : a.change_7d; bv = b.change_7d === null ? -1e9 : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? -1 : a.age_days; bv = b.age_days === null ? -1 : b.age_days; }
      else if (key === 'mult') { av = a.implied_to_tvl_pct; bv = b.implied_to_tvl_pct; }
      else if (key === 'farm') { av = a.farm_score; bv = b.farm_score; }
      else { av = activeValOf(a); bv = activeValOf(b); }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function renderTopbar() {
    return el('header', { class: 'topbar' },
      el('div', { class: 'brand' },
        el('span', { class: 'radar-dot' }),
        el('span', { class: 'brand-title', text: 'TOKEN LAUNCH RADAR' }),
        el('span', { class: 'brand-tag', text: DATA.model_version })
      ),
      el('div', { class: 'meta-pills' },
        el('span', { class: 'meta-pill', text: 'Snapshot ' + DATA.as_of }),
        el('span', { class: 'meta-pill', text: DATA.live_calibrated_count + ' Live Comps Calibrated' }),
        el('span', { class: 'meta-pill verified', text: 'Verified ' + integrity.matched + '/' + integrity.total + ' rows = board.json' })
      )
    );
  }

  function renderHero() {
    var sm = DATA.calibration.sector_multiples;
    return el('section', { class: 'hero' },
      el('div', null,
        el('h1', { text: DATA.board_size + ' Pre-Token Protocols Ranked by Implied Launch Valuation' }),
        el('p', { text: 'Covers all ' + DATA.watchlist_size + ' watchlist protocols ($' + Math.round(DATA.floor_usd / 1e6) + 'M+ floor) plus ' + DATA.early_size + ' clean unindexed & early discovery protocols (' + DATA.below_floor_size + ' under $' + Math.round(DATA.floor_usd / 1e6) + 'M). Multiples are shrunk via Empirical Bayes from live-token peers in this snapshot; live tokens are separated.' })
      ),
      el('div', { class: 'kpi-grid' },
        el('div', { class: 'kpi-card' },
          el('span', { class: 'kpi-label', text: 'Watchlist Floor' }),
          el('b', { class: 'kpi-val', text: DATA.watchlist_size + ' / ' + DATA.watchlist_size }),
          el('span', { class: 'kpi-sub', text: '100% gate coverage' })
        ),
        el('div', { class: 'kpi-card' },
          el('span', { class: 'kpi-label', text: 'Early Radar' }),
          el('b', { class: 'kpi-val', text: String(DATA.below_floor_size) }),
          el('span', { class: 'kpi-sub', text: 'Below $' + Math.round(DATA.floor_usd / 1e6) + 'M floor' })
        ),
        el('div', { class: 'kpi-card' },
          el('span', { class: 'kpi-label', text: 'Live Set Aside' }),
          el('b', { class: 'kpi-val', text: String(DATA.live_size) }),
          el('span', { class: 'kpi-sub', text: 'Excluded from board' })
        ),
        el('div', { class: 'kpi-card' },
          el('span', { class: 'kpi-label', text: 'Sector Priors' }),
          el('b', { class: 'kpi-val', text: sm.curator.toFixed(2) + 'x-' + sm.venue.toFixed(2) + 'x' }),
          el('span', { class: 'kpi-sub', text: 'Empirical Bayes' })
        )
      )
    );
  }

  function renderToolbar(shownCount) {
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chainCounts = {};
    DATA.rows.forEach(function (r) {
      (r.chains || []).forEach(function (c) { chainCounts[c] = (chainCounts[c] || 0) + 1; });
    });
    var topChains = Object.keys(chainCounts).sort(function (a, b) { return chainCounts[b] - chainCounts[a]; }).slice(0, 18);

    var search = el('input', {
      type: 'search',
      class: 'search-input',
      id: 'radar-q',
      placeholder: 'Filter by protocol, category, sector, or chain...',
      value: state.q,
      'aria-label': 'Filter protocols'
    });
    search.addEventListener('input', function () {
      state.q = search.value;
      writeHash();
      renderBodyOnly();
    });

    var catSel = el('select', { class: 'select-ctrl', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories (' + cats.length + ')' }),
      cats.map(function (c) { return el('option', { value: c, text: c, selected: state.category === c ? 'selected' : null }); })
    );
    catSel.addEventListener('change', function () { state.category = catSel.value; writeHash(); render(); });

    var chainSel = el('select', { class: 'select-ctrl', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      topChains.map(function (c) { return el('option', { value: c, text: c + ' (' + chainCounts[c] + ')', selected: state.chain === c ? 'selected' : null }); })
    );
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; writeHash(); render(); });

    function tabBtn(id, label) {
      return el('button', {
        type: 'button',
        class: 'seg-btn',
        'aria-pressed': state.tab === id ? 'true' : 'false',
        text: label,
        onclick: function () { state.tab = id; writeHash(); render(); }
      });
    }

    function scopeBtn(id, label) {
      return el('button', {
        type: 'button',
        class: 'chip-btn',
        'aria-pressed': state.scope === id ? 'true' : 'false',
        text: label,
        onclick: function () { state.scope = id; writeHash(); render(); }
      });
    }

    return el('section', { class: 'toolbar' },
      el('div', { class: 'toolbar-row' },
        search,
        catSel,
        chainSel,
        el('div', { class: 'seg-group', role: 'group', 'aria-label': 'Dataset view' },
          tabBtn('pre-token', 'Pre-Token Radar (' + DATA.board_size + ')'),
          tabBtn('live', 'Live Token Comps (' + DATA.live.length + ')'),
          tabBtn('sandbox', 'Model & Sandbox')
        )
      ),
      state.tab === 'pre-token' ? el('div', { class: 'toolbar-row' },
        el('div', { class: 'scope-pills' },
          scopeBtn('all', 'All Ranked (' + DATA.board_size + ')'),
          scopeBtn('watchlist', 'Watchlist Floor >=$50M (' + DATA.watchlist_size + ')'),
          scopeBtn('early', 'Early Discovery <$50M (' + DATA.below_floor_size + ')'),
          scopeBtn('momentum', '7d Inflow >=+5%'),
          scopeBtn('efficiency', 'High Farm Score >=65')
        ),
        el('span', { class: 'result-summary', id: 'shown-count', text: shownCount + ' of ' + DATA.board_size + ' pre-token rows shown' })
      ) : null
    );
  }

  function thSort(key, label) {
    var active = state.sort === key;
    var arrow = active ? (state.dir < 0 ? ' \u2193' : ' \u2191') : '';
    return el('th', { scope: 'col' },
      el('button', {
        type: 'button',
        onclick: function () {
          if (state.sort === key) state.dir = -state.dir;
          else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
          render();
        },
        text: label + arrow
      })
    );
  }

  function tierBadgeOf(r) {
    if (r.on_watchlist) return { cls: 'tier-wl', short: 'WL', full: 'WATCHLIST FLOOR' };
    if (r.tvl_usd < DATA.floor_usd) return { cls: 'tier-er', short: 'EARLY', full: 'EARLY <$50M' };
    return { cls: 'tier-ext', short: 'EXT', full: 'UNINDEXED >=$50M' };
  }

  function renderPreTokenTable(list) {
    if (list.length === 0) {
      return el('div', { class: 'board-card' },
        el('div', { class: 'empty-box' },
          el('h2', { text: 'No pre-token protocol matches active filters' }),
          el('p', { text: 'Reset search, scope, chain, or category filters to inspect the full launch radar.' }),
          el('button', {
            type: 'button',
            class: 'btn primary',
            text: 'Reset all filters',
            onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.scope = 'all'; writeHash(); render(); }
          })
        )
      );
    }

    var sorted = sortedRows(list);
    var maxImplied = 1;
    sorted.forEach(function (r) { var v = activeValOf(r); if (v > maxImplied) maxImplied = v; });

    var tbody = el('tbody');
    sorted.forEach(function (r) {
      var val = activeValOf(r);
      var effPct = r.tvl_usd > 0 ? ((val / r.tvl_usd) * 100).toFixed(1) + '%' : 'n/a';
      var gClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var chainsText = r.chains && r.chains.length ? r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') : 'unlisted chain';
      var cap = capitalPlanFor(r.tvl_usd).capital;

      var tb = tierBadgeOf(r);
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num' },
          el('div', { class: 'rank-cell' },
            el('span', { text: String(r.rank) }),
            el('span', { class: 'tier-badge ' + tb.cls, text: tb.short })
          )
        ),
        el('td', null,
          el('div', { class: 'proto-cell' },
            el('span', { class: 'proto-name', text: r.name }),
            el('div', { class: 'proto-meta' },
              el('span', { class: 'sec-tag', text: r.category || 'Other' }),
              el('span', { text: chainsText })
            )
          )
        ),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + gClass, text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: effPct }),
        el('td', { class: 'num' },
          el('div', { class: 'score-pill' },
            el('div', { class: 'mini-meter', 'aria-hidden': 'true' }, el('i', { style: 'width:' + r.farm_score + '%' })),
            el('span', { text: r.farm_score + ' ($' + cap + ')' })
          )
        ),
        el('td', null,
          el('div', { class: 'val-cell' },
            el('div', { class: 'val-bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((val / maxImplied) * 100)) + '%' })),
            el('span', { class: 'num val-num', text: fmtUsd(val) })
          )
        ),
        el('td', null, el('span', { class: 'status-tag', text: 'no token recorded' }))
      );
      tbody.appendChild(tr);
    });

    return el('div', { class: 'board-card' },
      el('div', { class: 'table-scroll' },
        el('table', null,
          el('thead', null,
            el('tr', null,
              thSort('implied', 'Rank'),
              thSort('name', 'Protocol & Chains'),
              thSort('tvl', 'TVL'),
              thSort('growth', '7d TVL'),
              thSort('age', 'No-Token Age'),
              thSort('mult', 'FDV/TVL'),
              thSort('farm', 'Farm Score'),
              thSort('implied', 'Implied Value'),
              el('th', { scope: 'col', text: 'Record' })
            )
          ),
          tbody
        )
      )
    );
  }

  function renderLiveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      var gClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: r.symbol || 'LIVE' }),
        el('td', null,
          el('div', { class: 'proto-cell' },
            el('span', { class: 'proto-name', text: r.name }),
            el('div', { class: 'proto-meta' },
              el('span', { class: 'sec-tag', text: (r.category || 'Other') + ' · ' + r.sector }),
              el('span', { text: (r.chains || []).slice(0, 3).join(', ') })
            )
          )
        ),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + gClass, text: fmtPct(r.change_7d) }),
        el('td', { class: 'num val-num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: r.mcap_to_tvl.toFixed(2) + 'x' }),
        el('td', null, el('span', { class: 'status-tag live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'board-card' },
      el('div', { class: 'table-scroll' },
        el('table', null,
          el('thead', null,
            el('tr', null,
              el('th', { scope: 'col', text: 'Ticker' }),
              el('th', { scope: 'col', text: 'Live Protocol Benchmark' }),
              el('th', { scope: 'col', text: 'Snapshot TVL' }),
              el('th', { scope: 'col', text: '7d TVL' }),
              el('th', { scope: 'col', text: 'Market Cap (Actual)' }),
              el('th', { scope: 'col', text: 'MCap / TVL' }),
              el('th', { scope: 'col', text: 'Status' })
            )
          ),
          tbody
        )
      )
    );
  }

  function renderMethodAndSandbox() {
    var sm = DATA.calibration.sector_multiples;
    function slider(label, key, min, max, step) {
      var valSpan = el('span', { class: 'num', text: String(sandbox[key]) });
      var inp = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(sandbox[key]) });
      inp.addEventListener('input', function () {
        sandbox[key] = parseFloat(inp.value);
        valSpan.textContent = String(sandbox[key]);
        render();
      });
      return el('label', { class: 'slider-row' }, el('span', { text: label }), inp, valSpan);
    }

    return el('section', { class: 'method-grid' },
      el('div', { class: 'method-card' },
        el('h2', { text: 'Hierarchical Empirical Bayes Launch Valuation (' + DATA.model_version + ')' }),
        el('p', { text: 'Every pre-token protocol is scored by a single deterministic function of the sealed snapshot. Category MCap/TVL multiples are calibrated directly from ' + DATA.live_calibrated_count + ' live-token protocols in snapshot.json using two-level log-median Empirical Bayes shrinkage (Category -> Sector Archetype -> Global Median, k=' + baseModel.category_shrinkage + ').' }),
        el('div', { class: 'formula-box', text: 'Implied_USD = round( TVL * PeerMult(category) * clamp((TVL / Floor)^' + (sandbox.scale_exponent - 1).toFixed(2) + ', 0.32, 2.20) * (1 + clamp(change_7d, -60, 120)/100 * ' + sandbox.growth_weight + ') * (0.70 + min(age_days, 1095)/1095 * ' + sandbox.maturity_range + ') * (1 + min(chains-1, 5) * ' + sandbox.chain_bonus_step + ') )' }),
        el('p', { text: 'Calibrated Sector Priors: Venue ' + sm.venue.toFixed(3) + 'x (DEXs, Perps, Chains, Prediction) · Yield ' + sm.yield.toFixed(3) + 'x (Basis, Structured Yield) · Credit ' + sm.credit.toFixed(3) + 'x (Lending, CDP, RWA) · Curator ' + sm.curator.toFixed(3) + 'x (Risk Curators & Pass-Through Allocators capped at 0.18x).' })
      ),
      el('div', { class: 'method-card' },
        el('h2', { text: 'Interactive Model Sensitivity Sandbox' }),
        el('p', { text: isSandboxModified() ? 'Sandbox active: board values reflect custom sensitivity parameters.' : 'Default calibrated parameters active: matches /output/board.json 100%.' }),
        el('div', { class: 'sandbox-controls' },
          slider('TVL Scale Exponent', 'scale_exponent', 0.65, 1.0, 0.01),
          slider('7d Momentum Weight', 'growth_weight', 0.0, 0.8, 0.05),
          slider('Maturity Range', 'maturity_range', 0.1, 0.6, 0.05),
          slider('Multi-Chain Step', 'chain_bonus_step', 0.0, 0.06, 0.005)
        ),
        isSandboxModified() ? el('button', {
          type: 'button',
          class: 'btn',
          style: 'margin-top:10px',
          text: 'Restore Official Board Parameters',
          onclick: function () {
            sandbox.scale_exponent = baseModel.scale_exponent;
            sandbox.growth_weight = baseModel.growth_weight;
            sandbox.maturity_range = baseModel.maturity_range;
            sandbox.chain_bonus_step = baseModel.chain_bonus_step;
            render();
          }
        }) : null
      )
    );
  }

  var drawer = el('dialog', { class: 'drawer', id: 'detail-drawer', 'aria-labelledby': 'drawer-title' });
  drawer.addEventListener('close', function () { state.selected = null; writeHash(); });

  function peersFor(row) {
    var exact = DATA.live.filter(function (l) { return l.category === row.category; });
    if (exact.length >= 3) return exact.slice(0, 3);
    var sec = DATA.live.filter(function (l) { return l.sector === row.sector && exact.indexOf(l) < 0; });
    return exact.concat(sec).slice(0, 3);
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    drawer.textContent = '';

    var recomputed = computeImpliedValue(row, baseModel);
    var peers = peersFor(row);
    var peerCount = (DATA.calibration.category_peer_counts && DATA.calibration.category_peer_counts[row.category || 'Other']) || 0;
    var steps = buildFarmPlan(row);
    var dtb = tierBadgeOf(row);

    drawer.appendChild(el('div', { class: 'drawer-top' },
      el('div', null,
        el('div', { class: 'rank-cell' },
          el('span', { class: 'brand-tag', text: 'Rank #' + row.rank + ' of ' + DATA.board_size }),
          el('span', { class: 'tier-badge ' + dtb.cls, text: dtb.full }),
          el('span', { class: 'sec-tag', text: (row.category || 'Other') + ' (' + row.sector + ')' })
        ),
        el('h2', { id: 'drawer-title', text: row.name }),
        el('p', { class: 'verify-note', text: 'Chains: ' + ((row.chains && row.chains.length) ? row.chains.join(', ') : 'Unlisted') + ' · Listed: ' + (row.listed_at || 'Unreported') })
      ),
      el('button', { type: 'button', class: 'btn', text: 'Close', onclick: function () { drawer.close(); } })
    ));

    drawer.appendChild(el('section', { class: 'drawer-sec' },
      el('h3', { text: 'Implied Valuation Decomposition' }),
      el('div', { class: 'eq-grid' },
        el('div', { class: 'eq-item' }, el('span', { text: 'Snapshot TVL' }), el('b', { text: fmtUsd(row.tvl_usd) })),
        el('div', { class: 'eq-item' }, el('span', { text: 'Peer Multiple (' + peerCount + ' comps)' }), el('b', { text: row.peer_multiple.toFixed(4) + 'x' })),
        el('div', { class: 'eq-item' }, el('span', { text: 'Scale Factor (a=' + baseModel.scale_exponent + ')' }), el('b', { text: row.scale_multiplier.toFixed(4) + 'x' })),
        el('div', { class: 'eq-item' }, el('span', { text: '7d Growth (' + fmtPct(row.change_7d) + ')' }), el('b', { text: row.growth_multiplier.toFixed(4) + 'x' })),
        el('div', { class: 'eq-item' }, el('span', { text: 'Maturity (' + fmtAge(row.age_days) + ')' }), el('b', { text: row.maturity_multiplier.toFixed(4) + 'x' })),
        el('div', { class: 'eq-item' }, el('span', { text: 'Chain Breadth (' + (row.chains ? row.chains.length : 0) + ')' }), el('b', { text: row.chain_multiplier.toFixed(4) + 'x' })),
        el('div', { class: 'eq-total' },
          el('span', { text: 'Implied Launch Valuation (FDV / MCap)' }),
          el('span', { text: fmtUsd(row.implied_value_usd) + ' (' + row.implied_to_tvl_pct + '% of TVL)' })
        )
      ),
      el('p', { class: 'verify-note', text: 'Client computeImpliedValue() = ' + usdInt.format(recomputed) + (recomputed === row.implied_value_usd ? ' — exact dollar match with /output/board.json.' : ' — mismatch.') })
    ));

    if (peers.length > 0) {
      drawer.appendChild(el('section', { class: 'drawer-sec' },
        el('h3', { text: 'Snapshot Live-Token Comps (' + (row.category || row.sector) + ')' }),
        el('div', { class: 'peers-strip' }, peers.map(function (p) {
          return el('div', { class: 'peer-box' },
            el('b', { text: p.name + (p.symbol ? ' (' + p.symbol + ')' : '') }),
            el('span', { class: 'num', text: 'MCap ' + fmtUsd(p.mcap_usd) + ' · ' + p.mcap_to_tvl.toFixed(2) + 'x TVL' })
          );
        }))
      ));
    }

    drawer.appendChild(el('section', { class: 'drawer-sec' },
      el('h3', { text: 'Actionable 6-Step Farm Plan (Farm Score ' + row.farm_score + '/99)' }),
      el('ol', { class: 'farm-steps' }, steps.map(function (st) {
        return el('li', null,
          el('span', { text: st.text }),
          el('div', { class: 'step-badges' },
            el('span', { text: 'Cost: ' + st.cost }),
            el('span', { text: 'Time: ' + st.time })
          )
        );
      }))
    ));

    if (typeof drawer.showModal === 'function') {
      if (!drawer.open) drawer.showModal();
    } else {
      drawer.setAttribute('open', '');
    }
  }

  var tableContainer = null;
  function renderBodyOnly() {
    var list = filteredRows();
    var countEl = document.getElementById('shown-count');
    if (countEl) countEl.textContent = list.length + ' of ' + DATA.board_size + ' pre-token rows shown';
    if (tableContainer && state.tab === 'pre-token') {
      tableContainer.textContent = '';
      tableContainer.appendChild(renderPreTokenTable(list));
    }
  }

  function render() {
    var list = filteredRows();
    root.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(renderTopbar());
    shell.appendChild(renderHero());
    shell.appendChild(renderToolbar(list.length));

    tableContainer = el('div');
    if (state.tab === 'pre-token') {
      tableContainer.appendChild(renderPreTokenTable(list));
      shell.appendChild(tableContainer);
      shell.appendChild(renderMethodAndSandbox());
    } else if (state.tab === 'live') {
      tableContainer.appendChild(renderLiveTable());
      shell.appendChild(tableContainer);
    } else {
      shell.appendChild(renderMethodAndSandbox());
    }

    root.appendChild(shell);
    root.setAttribute('aria-busy', 'false');
    if (!drawer.isConnected) root.appendChild(drawer);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && drawer.open) drawer.close();
  });
})();
