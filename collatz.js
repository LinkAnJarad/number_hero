/* Collatz Tinker Lab — exact-integer number experiments, with no dependencies. */
(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var MAX_TRAILS = 8;
  var MAX_SCAN_N = 500;
  var MAX_STEPS = 5000;
  var MAX_TRACE_ROWS = 240;
  var SAFE_INTEGER = BigInt(Number.MAX_SAFE_INTEGER);
  var COLORS = ['#7357d9', '#e16850', '#348574', '#b45191', '#d18a1e', '#417fc1', '#718b32', '#9a65c3'];
  var instanceCount = 0;
  var PRESETS = [
    { id: '3n1', label: '3n + 1', a: 3, b: 1, d: 2 },
    { id: '5n1', label: '5n + 1', a: 5, b: 1, d: 2 },
    { id: '3n-1', label: '3n − 1', a: 3, b: -1, d: 2 },
    { id: '7n1', label: '7n + 1', a: 7, b: 1, d: 2 },
    { id: '3n3', label: '3n + 3', a: 3, b: 3, d: 2 }
  ];

  function svgElement(name, attributes) {
    var element = document.createElementNS(SVG_NS, name);
    Object.keys(attributes || {}).forEach(function (key) {
      element.setAttribute(key, String(attributes[key]));
    });
    return element;
  }

  function addSvgText(svg, x, y, text, className, anchor, transform) {
    var element = svgElement('text', { x: x, y: y, class: className || '', 'text-anchor': anchor || 'middle' });
    if (transform) element.setAttribute('transform', transform);
    element.textContent = text;
    svg.appendChild(element);
    return element;
  }

  function addTitle(element, text) {
    var title = svgElement('title');
    title.textContent = text;
    element.appendChild(title);
  }

  function formatBig(value, maxDigits) {
    var digits = value.toString();
    var negative = digits.charAt(0) === '-';
    var absolute = negative ? digits.slice(1) : digits;
    var limit = maxDigits || 26;
    if (absolute.length > limit) {
      return (negative ? '−' : '') + absolute.slice(0, 7) + '…' + absolute.slice(-4) + ' (' + absolute.length + ' digits)';
    }
    if (absolute.length <= 15) {
      try { return value.toLocaleString('en-US'); } catch (_) { /* Older engines can still show the exact digits. */ }
    }
    return (negative ? '−' : '') + absolute.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function log10BigInt(value) {
    var absolute = value < 0n ? -value : value;
    if (absolute === 0n) return 0;
    var digits = absolute.toString();
    var take = Math.min(15, digits.length);
    var leading = Number(digits.slice(0, take));
    return digits.length - 1 + Math.log10(leading / Math.pow(10, take - 1));
  }

  function wholeNumber(value) {
    var raw = String(value).trim();
    if (!/^-?\d+$/.test(raw)) return null;
    var number = Number(raw);
    return Number.isSafeInteger(number) ? number : null;
  }

  function isClassicRule(rule) {
    return rule.a === 3 && rule.b === 1 && rule.d === 2;
  }

  function ruleName(rule) {
    var odd = String(rule.a) + 'n';
    if (rule.b > 0) odd += ' + ' + rule.b;
    else if (rule.b < 0) odd += ' − ' + Math.abs(rule.b);
    return odd + ' / even: n ÷ ' + rule.d;
  }

  function transition(value, rule, shortcut) {
    var a = BigInt(rule.a);
    var b = BigInt(rule.b);
    var d = BigInt(rule.d);
    if (value % 2n !== 0n) {
      if (shortcut && isClassicRule(rule)) {
        var hiddenEven = 3n * value + 1n;
        var compressed = hiddenEven / 2n;
        return { value: compressed, intermediate: hiddenEven, kind: 'shortcut', formula: '(3 × ' + formatBig(value) + ' + 1) ÷ 2' };
      }
      var oddResult = a * value + b;
      var oddFormula = formatBig(value) + ' × ' + rule.a;
      if (rule.b > 0) oddFormula += ' + ' + rule.b;
      else if (rule.b < 0) oddFormula += ' − ' + Math.abs(rule.b);
      return { value: oddResult, kind: 'odd', formula: oddFormula };
    }
    if (value % d !== 0n) {
      return { error: 'blocked', formula: formatBig(value) + ' ÷ ' + rule.d };
    }
    return { value: value / d, kind: 'even', formula: formatBig(value) + ' ÷ ' + rule.d };
  }

  function statusText(run) {
    if (run.status === 'goal') return 'Reached 1 — nice work!';
    if (run.status === 'cycle') return 'Loop found · ' + run.cycleLength + ' numbers';
    if (run.status === 'limit') return 'Paused at the step limit';
    if (run.status === 'blocked') return 'Not divisible by d — whole-number trail paused';
    if (run.status === 'nonpositive') return 'The rule left positive numbers';
    if (run.status === 'overflow') return 'Too big for safe-number mode';
    return 'Exploring';
  }

  function computeStats(start, rule, shortcut, maxSteps, bigIntEnabled) {
    var values = [start];
    var seen = new Map([[start.toString(), 0]]);
    var value = start;
    var peak = start;
    var cycleStart = null;
    var status = !bigIntEnabled && value > SAFE_INTEGER ? 'overflow' : (isClassicRule(rule) && value === 1n ? 'goal' : 'active');
    while (status === 'active' && values.length - 1 < maxSteps) {
      var step = transition(value, rule, shortcut);
      if (step.error) { status = step.error; break; }
      if (step.value <= 0n) { status = 'nonpositive'; break; }
      if (!bigIntEnabled && ((step.intermediate && step.intermediate > SAFE_INTEGER) || step.value > SAFE_INTEGER)) { status = 'overflow'; break; }
      if (step.intermediate && step.intermediate > peak) peak = step.intermediate;
      value = step.value;
      values.push(value);
      if (value > peak) peak = value;
      if (isClassicRule(rule) && value === 1n) { status = 'goal'; break; }
      var key = value.toString();
      if (seen.has(key)) {
        cycleStart = seen.get(key);
        status = 'cycle';
        break;
      }
      seen.set(key, values.length - 1);
    }
    if (status === 'active') status = 'limit';
    return {
      start: start,
      steps: values.length - 1,
      peak: peak,
      status: status,
      cycleStart: cycleStart,
      cycleLength: cycleStart === null ? 0 : values.length - 1 - cycleStart
    };
  }

  window.initCollatzGame = function (container) {
    if (!container || typeof container.querySelector !== 'function') {
      throw new TypeError('initCollatzGame requires a container element.');
    }
    if (typeof container._collatzGameDestroy === 'function') container._collatzGameDestroy();
    instanceCount += 1;
    var id = 'collatz-' + instanceCount + '-';

    container.innerHTML =
      '<section class="collatz-root" aria-labelledby="' + id + 'title">' +
        '<header class="collatz-header"><div>' +
          '<p class="collatz-eyebrow"><span aria-hidden="true">✳</span> NUMBERS ON AN ADVENTURE</p>' +
          '<h2 id="' + id + 'title">The Collatz <span>tinker lab.</span></h2>' +
          '<p class="collatz-intro">Pick a rule, start a number, and follow the zig-zag. Can you spot a pattern the numbers are hiding?</p>' +
        '</div><div class="collatz-badge"><span aria-hidden="true">↗</span><span>RULES MAKE<br>PATTERNS</span></div></header>' +
        '<div class="collatz-big-idea"><span aria-hidden="true">✦</span><p><strong>The classic puzzle:</strong> if a number is odd, do <b>3n + 1</b>. If it is even, divide by <b>2</b>. Nobody has proved that every start eventually reaches 1 — try it and see!</p></div>' +
        '<div class="collatz-control-grid">' +
          '<section class="collatz-card collatz-rule-card" aria-labelledby="' + id + 'rule-title">' +
            '<div class="collatz-card-top"><div><p class="collatz-kicker">01 / PICK YOUR RULE</p><h3 id="' + id + 'rule-title">Tweak the recipe</h3></div><span class="collatz-rule-stamp" aria-hidden="true">a·n<br>+ b</span></div>' +
            '<label class="collatz-preset-label" for="' + id + 'preset">TRY A PRESET</label>' +
            '<select class="collatz-preset" id="' + id + 'preset">' +
              '<option value="3n1" selected>3n + 1 · classic</option><option value="5n1">5n + 1</option><option value="3n-1">3n − 1</option><option value="7n1">7n + 1</option><option value="3n3">3n + 3</option><option value="custom">Custom rule</option>' +
            '</select>' +
            '<div class="collatz-knobs">' +
              '<div class="collatz-knob"><div class="collatz-knob-title"><label for="' + id + 'a-number"><b>a</b><span>multiply odd n</span></label><output for="' + id + 'a-number" class="collatz-knob-output">3</output></div><div class="collatz-knob-inputs"><input class="collatz-range" data-knob-range="a" type="range" min="1" max="9" step="1" value="3" aria-label="Odd multiplier a slider"><input class="collatz-number" data-knob-number="a" id="' + id + 'a-number" type="number" inputmode="numeric" min="1" max="9" step="1" value="3" aria-label="Odd multiplier a, from 1 to 9"></div></div>' +
              '<div class="collatz-knob"><div class="collatz-knob-title"><label for="' + id + 'b-number"><b>b</b><span>add to odd n</span></label><output for="' + id + 'b-number" class="collatz-knob-output">1</output></div><div class="collatz-knob-inputs"><input class="collatz-range" data-knob-range="b" type="range" min="-10" max="10" step="1" value="1" aria-label="Odd rule add-on b slider"><input class="collatz-number" data-knob-number="b" id="' + id + 'b-number" type="number" inputmode="numeric" min="-10" max="10" step="1" value="1" aria-label="Odd rule add-on b, from minus 10 to 10"></div></div>' +
              '<div class="collatz-knob"><div class="collatz-knob-title"><label for="' + id + 'd-number"><b>d</b><span>divide even n</span></label><output for="' + id + 'd-number" class="collatz-knob-output">2</output></div><div class="collatz-knob-inputs"><input class="collatz-range" data-knob-range="d" type="range" min="2" max="12" step="1" value="2" aria-label="Even rule divisor d slider"><input class="collatz-number" data-knob-number="d" id="' + id + 'd-number" type="number" inputmode="numeric" min="2" max="12" step="1" value="2" aria-label="Even rule divisor d, from 2 to 12"></div></div>' +
            '</div>' +
            '<p class="collatz-rule-help">Odd: <b>a × n + b</b>. Even: divide by <b>d</b> only when it divides evenly, so every step stays a whole number.</p>' +
            '<label class="collatz-shortcut"><input class="collatz-shortcut-check" type="checkbox"><span><strong>Compress classic odd steps</strong><small>Use (3n + 1) ÷ 2 in one step — same trail, fewer dots. Hidden values still count in peak records.</small></span></label>' +
            '<p class="collatz-shortcut-help">This shortcut is available for the classic 3n + 1 rule with d = 2.</p>' +
            '<div class="collatz-rule-bottom"><p class="collatz-rule-status" role="status" aria-live="polite">Using 3n + 1. You can change the rule any time.</p><button class="collatz-apply-rule" type="button">APPLY RULE &amp; RESET TRAILS ↻</button></div>' +
          '</section>' +
          '<section class="collatz-card collatz-run-card" aria-labelledby="' + id + 'run-title">' +
            '<div class="collatz-card-top"><div><p class="collatz-kicker">02 / WATCH IT GO</p><h3 id="' + id + 'run-title">Start a number trail</h3></div><span class="collatz-run-stamp" aria-hidden="true">27<br>↘ 1?</span></div>' +
            '<div class="collatz-start-row"><label for="' + id + 'start-number">START NUMBER</label><div class="collatz-start-controls"><input class="collatz-start-number" id="' + id + 'start-number" type="text" inputmode="numeric" maxlength="120" value="27" autocomplete="off" aria-describedby="' + id + 'start-help"><button class="collatz-add" type="button">ADD TRAIL <span aria-hidden="true">↗</span></button></div><small id="' + id + 'start-help">Try 27, then add a few more starts to compare their trails.</small></div>' +
            '<div class="collatz-playback"><div class="collatz-playback-buttons"><button class="collatz-step" type="button" disabled>STEP ONCE</button><button class="collatz-play" type="button" disabled>▶ PLAY</button><button class="collatz-pause" type="button" disabled>Ⅱ PAUSE</button><button class="collatz-clear" type="button" disabled>↺ RESET</button></div><div class="collatz-speed"><label for="' + id + 'speed"><strong>Speed</strong><output class="collatz-speed-output" for="' + id + 'speed">8 steps/sec</output></label><input id="' + id + 'speed" type="range" min="1" max="30" step="1" value="8"><div><span>Slow</span><span>Zoom!</span></div></div></div>' +
            '<div class="collatz-run-options"><label class="collatz-option collatz-bigint-option"><input class="collatz-bigint-check" type="checkbox" checked><span><strong>BigInt mode</strong><small>Keep giant whole numbers exact. Turn off to stop before 2⁵³.</small></span></label><div class="collatz-option collatz-max-option"><label for="' + id + 'max-steps"><strong>Max steps</strong><small>per trail</small></label><div class="collatz-option-input"><input class="collatz-max-steps" id="' + id + 'max-steps" type="number" inputmode="numeric" min="1" max="5000" step="1" value="500"><button class="collatz-apply-limit" type="button">SET</button></div><small class="collatz-limit-error" aria-live="polite"></small></div></div>' +
            '<div class="collatz-scan"><div class="collatz-scan-heading"><div><strong>SCAN A RANGE</strong><small>Find the records from 1 up to N.</small></div><span aria-hidden="true">↘</span></div><div class="collatz-scan-controls"><label for="' + id + 'scan-n">N</label><input class="collatz-scan-n" id="' + id + 'scan-n" type="number" inputmode="numeric" min="1" max="500" step="1" value="100"><button class="collatz-scan-button" type="button">SCAN 1…N ↗</button></div><small class="collatz-scan-error" aria-live="polite"></small><div class="collatz-scan-progress"><progress class="collatz-progress" max="100" value="0" aria-label="Range scan progress"></progress><span class="collatz-scan-progress-label">Ready when you are.</span><button class="collatz-cancel-scan" type="button" hidden>Cancel</button></div></div>' +
            '<p class="collatz-run-status" role="status" aria-live="polite" aria-atomic="true">Add a start number to begin.</p>' +
          '</section>' +
        '</div>' +
        '<section class="collatz-trails-card" aria-label="Number trails in the graph"><div class="collatz-trails-heading"><div><p class="collatz-kicker">YOUR OVERLAY</p><h3>Compare the trails</h3></div><span class="collatz-trails-help">Add up to ' + MAX_TRAILS + ' starts · shared tails make patterns pop.</span></div><div class="collatz-trail-list"><p class="collatz-empty-trails">No trails yet. Add a number above to draw the first one.</p></div></section>' +
        '<div class="collatz-tabs-wrap"><div class="collatz-tabs" role="tablist" aria-label="Collatz visualizations">' +
          '<button class="collatz-tab is-active" id="' + id + 'tab-graph" type="button" role="tab" aria-selected="true" aria-controls="' + id + 'panel-graph" tabindex="0" data-tab="graph">Hailstone graph</button>' +
          '<button class="collatz-tab" id="' + id + 'tab-trace" type="button" role="tab" aria-selected="false" aria-controls="' + id + 'panel-trace" tabindex="-1" data-tab="trace">Arithmetic trace</button>' +
          '<button class="collatz-tab" id="' + id + 'tab-cycles" type="button" role="tab" aria-selected="false" aria-controls="' + id + 'panel-cycles" tabindex="-1" data-tab="cycles">Cycle detector</button>' +
          '<button class="collatz-tab" id="' + id + 'tab-records" type="button" role="tab" aria-selected="false" aria-controls="' + id + 'panel-records" tabindex="-1" data-tab="records">Record hunters</button>' +
          '<button class="collatz-tab" id="' + id + 'tab-tree" type="button" role="tab" aria-selected="false" aria-controls="' + id + 'panel-tree" tabindex="-1" data-tab="tree">Reverse tree</button>' +
        '</div></div>' +
        '<section class="collatz-tab-panel" id="' + id + 'panel-graph" role="tabpanel" aria-labelledby="' + id + 'tab-graph">' +
          '<div class="collatz-panel-heading"><div><p class="collatz-kicker">THE ICONIC PICTURE</p><h3>Hailstone graph</h3><p>Each line is one start. The vertical axis is logarithmic, so huge leaps still fit.</p></div><span class="collatz-log-badge">Y = LOG SCALE</span></div>' +
          '<div class="collatz-graph-frame"><svg class="collatz-main-graph" viewBox="0 0 900 420" role="img" aria-label="Add a number trail to draw a hailstone graph."></svg></div><div class="collatz-graph-legend"></div>' +
        '</section>' +
        '<section class="collatz-tab-panel" id="' + id + 'panel-trace" role="tabpanel" aria-labelledby="' + id + 'tab-trace" hidden>' +
          '<div class="collatz-panel-heading"><div><p class="collatz-kicker">FOLLOW EVERY MOVE</p><h3>Arithmetic trace</h3><p>Hover or focus a step to light it up on the graph. Choose a trail in the overlay above.</p></div><span class="collatz-log-badge">OPERATION → RESULT</span></div>' +
          '<div class="collatz-trace-layout"><div class="collatz-trace-graph-frame"><svg class="collatz-trace-graph" viewBox="0 0 900 420" role="img" aria-label="Graph preview for the selected number trail."></svg><p class="collatz-trace-hint">A highlighted dot matches the step you are reading.</p></div><div class="collatz-trace-side"><div class="collatz-trace-summary"></div><ol class="collatz-trace-list" role="list"></ol></div></div>' +
        '</section>' +
        '<section class="collatz-tab-panel" id="' + id + 'panel-cycles" role="tabpanel" aria-labelledby="' + id + 'tab-cycles" hidden>' +
          '<div class="collatz-panel-heading"><div><p class="collatz-kicker">DOES IT COME BACK?</p><h3>Cycle detector</h3><p>If a value shows up twice, the rule has looped. The loop gets its own color on the graph.</p></div><span class="collatz-cycle-stamp" aria-hidden="true">↻</span></div>' +
          '<div class="collatz-cycle-list"></div>' +
        '</section>' +
        '<section class="collatz-tab-panel" id="' + id + 'panel-records" role="tabpanel" aria-labelledby="' + id + 'tab-records" hidden>' +
          '<div class="collatz-panel-heading"><div><p class="collatz-kicker">HUNT THE OUTLIERS</p><h3>Record hunters</h3><p>Scan 1…N above, then compare how long trails last and how high they climb.</p></div><span class="collatz-log-badge">PEAK USES LOG SCALE</span></div>' +
          '<div class="collatz-record-summary"></div>' +
          '<div class="collatz-record-charts"><section class="collatz-record-chart"><div><h4>Stopping time</h4><p>Steps until 1, a loop, or a stop.</p></div><svg class="collatz-stop-chart" viewBox="0 0 900 320" role="img" aria-label="Run a range scan to see stopping times."></svg></section><section class="collatz-record-chart"><div><h4>Peak value</h4><p>Highest value in each trail (including hidden shortcut steps). Bar height = log₁₀(peak).</p></div><svg class="collatz-peak-chart" viewBox="0 0 900 320" role="img" aria-label="Run a range scan to see peak values."></svg></section></div>' +
          '<div class="collatz-record-table-wrap"><h4>Big explorers</h4><div class="collatz-record-table"></div></div>' +
          '<details class="collatz-record-data" hidden><summary class="collatz-record-data-summary">View every result as a table</summary><div class="collatz-record-data-scroll" role="region" tabindex="0" aria-label="All scanned starting numbers and exact results"><table><caption class="sr-only">Exact scan results for every starting number.</caption><thead><tr><th scope="col">Start n</th><th scope="col">Steps</th><th scope="col">Peak value · exact</th><th scope="col">Result</th></tr></thead><tbody class="collatz-record-data-body"></tbody></table></div></details>' +
        '</section>' +
        '<section class="collatz-tab-panel" id="' + id + 'panel-tree" role="tabpanel" aria-labelledby="' + id + 'tab-tree" hidden>' +
          '<div class="collatz-panel-heading"><div><p class="collatz-kicker">WALK BACKWARDS</p><h3>Reverse tree</h3><p>Start at 1 and grow numbers that can lead back to it under your current rule.</p></div><span class="collatz-tree-stamp" aria-hidden="true">1 ← ?</span></div>' +
          '<div class="collatz-tree-controls"><label for="' + id + 'tree-depth"><strong>Grow depth</strong><output class="collatz-tree-depth-output" for="' + id + 'tree-depth">5 layers</output></label><input class="collatz-tree-depth" id="' + id + 'tree-depth" type="range" min="1" max="7" step="1" value="5"><div class="collatz-tree-key"><span><i class="collatz-tree-key-even"></i>even predecessor × d</span><span><i class="collatz-tree-key-odd"></i>odd predecessor (n − b) ÷ a</span></div></div>' +
          '<p class="collatz-tree-status" role="status" aria-live="polite"></p><div class="collatz-tree-frame"><svg class="collatz-tree-graph" viewBox="0 0 900 420" role="img" aria-label="Reverse tree from 1."></svg></div><p class="collatz-tree-footnote">Only unique positive whole-number predecessors are shown. If a branch points to a number already on the tree, it is skipped to keep the picture tidy.</p>' +
        '</section>' +
      '</section>';

    var root = container.querySelector('.collatz-root');
    function find(selector) { return root.querySelector(selector); }
    function findAll(selector) { return Array.prototype.slice.call(root.querySelectorAll(selector)); }

    var presetInput = find('.collatz-preset');
    var shortcutInput = find('.collatz-shortcut-check');
    var shortcutHelp = find('.collatz-shortcut-help');
    var ruleStatus = find('.collatz-rule-status');
    var startInput = find('.collatz-start-number');
    var runStatus = find('.collatz-run-status');
    var speedInput = find('#' + id + 'speed');
    var speedOutput = find('.collatz-speed-output');
    var maxStepsInput = find('.collatz-max-steps');
    var limitError = find('.collatz-limit-error');
    var bigintInput = find('.collatz-bigint-check');
    var scanNInput = find('.collatz-scan-n');
    var scanButton = find('.collatz-scan-button');
    var scanError = find('.collatz-scan-error');
    var progress = find('.collatz-progress');
    var progressLabel = find('.collatz-scan-progress-label');
    var cancelScanButton = find('.collatz-cancel-scan');
    var trailList = find('.collatz-trail-list');
    var stepButton = find('.collatz-step');
    var playButton = find('.collatz-play');
    var pauseButton = find('.collatz-pause');
    var clearButton = find('.collatz-clear');
    var tabButtons = findAll('[role="tab"]');
    var tabs = {};
    tabButtons.forEach(function (button) { tabs[button.getAttribute('data-tab')] = button; });

    var activeRule = { a: 3, b: 1, d: 2 };
    var shortcut = false;
    var maxSteps = 500;
    var bigIntEnabled = true;
    var speed = Number(speedInput.value);
    var trails = [];
    var selectedId = null;
    var nextTrailId = 1;
    var activeTab = 'graph';
    var highlightedStep = null;
    var running = false;
    var frameId = null;
    var lastFrame = null;
    var stepCredit = 0;
    var scanGeneration = 0;
    var scanTimer = null;
    var scanJob = null;
    var scanResult = null;
    var destroyed = false;
    var resizeObserver = null;

    function setRunStatus(message) { runStatus.textContent = message; }
    function setFieldError(input, messageElement, message) {
      input.setAttribute('aria-invalid', message ? 'true' : 'false');
      messageElement.textContent = message;
    }
    function selectedTrail() {
      for (var i = 0; i < trails.length; i += 1) if (trails[i].id === selectedId) return trails[i];
      return trails.length ? trails[trails.length - 1] : null;
    }
    function ruleMatches(a, b, d) {
      for (var i = 0; i < PRESETS.length; i += 1) {
        if (PRESETS[i].a === a && PRESETS[i].b === b && PRESETS[i].d === d) return PRESETS[i].id;
      }
      return 'custom';
    }

    function updateDraftFromPreset() {
      var choice = presetInput.value;
      var preset = PRESETS.find(function (item) { return item.id === choice; });
      if (!preset) {
        ruleStatus.textContent = 'Custom rule selected. Set a, b, and d, then apply it to your trails.';
        return;
      }
      find('[data-knob-number="a"]').value = String(preset.a);
      find('[data-knob-number="b"]').value = String(preset.b);
      find('[data-knob-number="d"]').value = String(preset.d);
      syncKnobsFromNumbers();
      ruleStatus.textContent = 'Previewing ' + preset.label + '. Apply the rule to start fresh trails.';
    }

    function syncKnobsFromNumbers() {
      ['a', 'b', 'd'].forEach(function (name) {
        var number = find('[data-knob-number="' + name + '"]');
        var range = find('[data-knob-range="' + name + '"]');
        var output = number.parentNode.parentNode.querySelector('.collatz-knob-output');
        var value = wholeNumber(number.value);
        if (value !== null) {
          output.textContent = String(value);
          if (value >= Number(range.min) && value <= Number(range.max)) range.value = String(value);
        }
      });
      var a = wholeNumber(find('[data-knob-number="a"]').value);
      var b = wholeNumber(find('[data-knob-number="b"]').value);
      var d = wholeNumber(find('[data-knob-number="d"]').value);
      presetInput.value = a !== null && b !== null && d !== null ? ruleMatches(a, b, d) : 'custom';
      if (presetInput.value === 'custom') ruleStatus.textContent = 'Custom rule draft. Apply it to begin new trails.';
    }

    function pause(announce) {
      if (!running && frameId === null) return;
      running = false;
      if (frameId !== null) window.cancelAnimationFrame(frameId);
      frameId = null;
      lastFrame = null;
      stepCredit = 0;
      if (announce) setRunStatus('Paused. Your number trails are ready when you are.');
      updateControls();
    }

    function clearScan(message) {
      scanGeneration += 1;
      if (scanTimer !== null) window.clearTimeout(scanTimer);
      scanTimer = null;
      scanJob = null;
      scanResult = null;
      updateScanProgress(message || 'Ready when you are.');
      if (activeTab === 'records') renderTab();
    }

    function clearTrails(message) {
      pause(false);
      trails = [];
      selectedId = null;
      highlightedStep = null;
      updateControls();
      renderTab();
      if (message) setRunStatus(message);
    }

    function updateControls() {
      var activeCount = trails.filter(function (trail) { return trail.status === 'active'; }).length;
      stepButton.disabled = activeCount === 0 || !!scanJob;
      playButton.disabled = activeCount === 0 || running || !!scanJob;
      pauseButton.disabled = !running;
      clearButton.disabled = trails.length === 0;
      renderTrailList();
    }

    function addTrail(start) {
      var existing = trails.find(function (trail) { return trail.start === start; });
      if (existing) {
        selectedId = existing.id;
        setRunStatus('That start is already in the overlay. It is selected so you can follow it.');
        updateControls();
        renderTab();
        return;
      }
      if (trails.length >= MAX_TRAILS) {
        setRunStatus('The overlay is full. Remove a trail before adding another start.');
        return;
      }
      var trail = {
        id: String(nextTrailId++),
        start: start,
        values: [start],
        operations: [],
        seen: new Map([[start.toString(), 0]]),
        peak: start,
        cycleStart: null,
        cycleLength: 0,
        status: isClassicRule(activeRule) && start === 1n ? 'goal' : 'active',
        rule: { a: activeRule.a, b: activeRule.b, d: activeRule.d },
        shortcut: shortcut,
        color: COLORS[(nextTrailId - 2) % COLORS.length]
      };
      trails.push(trail);
      selectedId = trail.id;
      highlightedStep = { trailId: trail.id, index: 0 };
      startInput.value = start.toString();
      startInput.setAttribute('aria-invalid', 'false');
      setRunStatus('Trail from ' + formatBig(start) + ' added. Press Step once or Play to watch it move.');
      updateControls();
      renderTab();
    }

    function advanceTrail(trail) {
      if (trail.status !== 'active') return false;
      var currentIndex = trail.values.length - 1;
      if (currentIndex >= maxSteps) {
        trail.status = 'limit';
        return false;
      }
      var current = trail.values[currentIndex];
      if (!bigIntEnabled && current > SAFE_INTEGER) {
        trail.status = 'overflow';
        return false;
      }
      var move = transition(current, trail.rule, trail.shortcut);
      if (move.error) {
        trail.status = move.error;
        trail.stopFormula = move.formula;
        return false;
      }
      if (move.value <= 0n) {
        trail.status = 'nonpositive';
        trail.stopFormula = move.formula;
        return false;
      }
      if (!bigIntEnabled && ((move.intermediate && move.intermediate > SAFE_INTEGER) || move.value > SAFE_INTEGER)) {
        trail.status = 'overflow';
        trail.stopFormula = move.formula;
        return false;
      }
      trail.values.push(move.value);
      trail.operations.push({ formula: move.formula, kind: move.kind, exact: current.toString() + ' → ' + move.value.toString() });
      if (move.intermediate && move.intermediate > trail.peak) trail.peak = move.intermediate;
      if (move.value > trail.peak) trail.peak = move.value;
      var key = move.value.toString();
      if (isClassicRule(trail.rule) && move.value === 1n) {
        trail.status = 'goal';
        return true;
      }
      if (trail.seen.has(key)) {
        trail.cycleStart = trail.seen.get(key);
        trail.cycleLength = trail.values.length - 1 - trail.cycleStart;
        trail.status = 'cycle';
        return true;
      }
      trail.seen.set(key, trail.values.length - 1);
      if (trail.values.length - 1 >= maxSteps) trail.status = 'limit';
      return true;
    }

    function stepAll() {
      var didMove = false;
      trails.forEach(function (trail) { if (advanceTrail(trail)) didMove = true; });
      if (!trails.some(function (trail) { return trail.status === 'active'; })) pause(false);
      updateControls();
      renderTab();
      return didMove;
    }

    function animationFrame(timestamp) {
      frameId = null;
      if (!running || destroyed) return;
      if (lastFrame === null) lastFrame = timestamp;
      var elapsed = Math.min(100, Math.max(0, timestamp - lastFrame));
      lastFrame = timestamp;
      stepCredit += elapsed * speed / 1000;
      var ticks = Math.min(30, Math.floor(stepCredit));
      if (ticks > 0) stepCredit -= ticks;
      var changed = false;
      for (var tick = 0; tick < ticks; tick += 1) {
        if (!trails.some(function (trail) { return trail.status === 'active'; })) break;
        trails.forEach(function (trail) {
          if (trail.status !== 'active') return;
          var previousLength = trail.values.length;
          var previousStatus = trail.status;
          advanceTrail(trail);
          if (trail.values.length !== previousLength || trail.status !== previousStatus) changed = true;
        });
      }
      if (changed) {
        updateControls();
        renderTab();
      }
      if (!trails.some(function (trail) { return trail.status === 'active'; })) {
        pause(false);
        setRunStatus('Every trail is paused or finished. Add a start, raise the step limit, or change the rule.');
        updateControls();
        renderTab();
      }
      if (running) frameId = window.requestAnimationFrame(animationFrame);
    }

    function createTrailItem() {
      var item = document.createElement('div');
      item.className = 'collatz-trail-item';
      var choose = document.createElement('button');
      choose.type = 'button';
      choose.className = 'collatz-trail-chip';
      var dot = document.createElement('i');
      dot.className = 'collatz-trail-dot';
      dot.setAttribute('aria-hidden', 'true');
      var text = document.createElement('span');
      text.className = 'collatz-trail-chip-copy';
      var start = document.createElement('strong');
      var current = document.createElement('small');
      text.appendChild(start);
      text.appendChild(current);
      choose.appendChild(dot);
      choose.appendChild(text);
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'collatz-remove-trail';
      remove.textContent = '×';
      item.appendChild(choose);
      item.appendChild(remove);
      return item;
    }

    function renderTrailList() {
      var existing = new Map();
      Array.prototype.slice.call(trailList.children).forEach(function (item) {
        var choose = item.querySelector('.collatz-trail-chip');
        if (choose) existing.set(choose.getAttribute('data-trail-id'), item);
      });
      if (!trails.length) {
        if (!trailList.querySelector('.collatz-empty-trails')) {
          trailList.textContent = '';
          var empty = document.createElement('p');
          empty.className = 'collatz-empty-trails';
          empty.textContent = 'No trails yet. Add a number above to draw the first one.';
          trailList.appendChild(empty);
        }
        return;
      }
      var emptyMessage = trailList.querySelector('.collatz-empty-trails');
      if (emptyMessage) emptyMessage.remove();
      var retained = new Set();
      trails.forEach(function (trail) {
        var item = existing.get(trail.id);
        if (!item) {
          item = createTrailItem();
          trailList.appendChild(item);
        }
        retained.add(trail.id);
        item.className = 'collatz-trail-item' + (trail.id === selectedId ? ' is-selected' : '');
        item.style.setProperty('--trail-color', trail.color);
        var choose = item.querySelector('.collatz-trail-chip');
        choose.setAttribute('data-trail-id', trail.id);
        choose.setAttribute('aria-pressed', String(trail.id === selectedId));
        choose.setAttribute('aria-label', 'Select start ' + trail.start.toString() + ', now at ' + trail.values[trail.values.length - 1].toString() + '. ' + statusText(trail));
        choose.querySelector('strong').textContent = 'Start ' + formatBig(trail.start);
        choose.querySelector('small').textContent = 'now ' + formatBig(trail.values[trail.values.length - 1]) + ' · ' + (trail.values.length - 1) + ' steps · ' + statusText(trail);
        var remove = item.querySelector('.collatz-remove-trail');
        remove.setAttribute('data-remove-trail', trail.id);
        remove.setAttribute('aria-label', 'Remove start ' + trail.start.toString());
      });
      existing.forEach(function (item, trailId) {
        if (!retained.has(trailId)) item.remove();
      });
    }

    function drawTrajectoryGraph(svg, isTraceGraph) {
      svg.textContent = '';
      svg.setAttribute('viewBox', '0 0 900 420');
      var width = 900;
      var height = 420;
      var left = 66;
      var right = 25;
      var top = 25;
      var bottom = 52;
      var plotWidth = width - left - right;
      var plotHeight = height - top - bottom;
      var allValues = [];
      trails.forEach(function (trail) { allValues = allValues.concat(trail.values); });
      if (!allValues.length) {
        svg.appendChild(svgElement('rect', { x: 0, y: 0, width: width, height: height, class: 'collatz-plot-background' }));
        addSvgText(svg, width / 2, height / 2 - 8, 'Add a start number to draw your first trail.', 'collatz-empty-plot', 'middle');
        addSvgText(svg, width / 2, height / 2 + 18, 'Try 27 with the classic 3n + 1 rule.', 'collatz-empty-plot-sub', 'middle');
        svg.setAttribute('aria-label', 'Empty hailstone graph. Add a start number, such as 27, to draw a trail.');
        return;
      }
      var maxX = Math.max.apply(null, trails.map(function (trail) { return trail.values.length - 1; }));
      maxX = Math.max(1, maxX);
      var maxLog = Math.max.apply(null, allValues.map(log10BigInt));
      var yMax = Math.max(1, Math.ceil(maxLog));
      function xPixel(index) { return left + index / maxX * plotWidth; }
      function yPixel(value) { return top + (yMax - log10BigInt(value)) / yMax * plotHeight; }

      svg.appendChild(svgElement('rect', { x: 0, y: 0, width: width, height: height, class: 'collatz-plot-background' }));
      svg.appendChild(svgElement('rect', { x: left, y: top, width: plotWidth, height: plotHeight, class: 'collatz-plot-area' }));
      var yTickStep = Math.max(1, Math.ceil(yMax / 8));
      for (var exponent = 0; exponent <= yMax; exponent += yTickStep) {
        var y = top + (yMax - exponent) / yMax * plotHeight;
        svg.appendChild(svgElement('line', { x1: left, y1: y, x2: left + plotWidth, y2: y, class: exponent === 0 ? 'collatz-axis-line' : 'collatz-grid-line' }));
        addSvgText(svg, left - 9, y + 4, exponent === 0 ? '1' : '10^' + exponent, 'collatz-axis-tick', 'end');
      }
      var xTickStep = Math.max(1, Math.ceil(maxX / 8));
      for (var iteration = 0; iteration <= maxX; iteration += xTickStep) {
        var x = xPixel(iteration);
        svg.appendChild(svgElement('line', { x1: x, y1: top, x2: x, y2: top + plotHeight, class: 'collatz-grid-line collatz-grid-vertical' }));
        addSvgText(svg, x, top + plotHeight + 19, String(iteration), 'collatz-axis-tick', 'middle');
      }
      svg.appendChild(svgElement('line', { x1: left, y1: top + plotHeight, x2: left + plotWidth, y2: top + plotHeight, class: 'collatz-axis-line' }));
      addSvgText(svg, left + plotWidth / 2, height - 8, 'ITERATION', 'collatz-axis-label', 'middle');
      addSvgText(svg, 17, top + plotHeight / 2, 'VALUE', 'collatz-axis-label', 'middle', 'rotate(-90 17 ' + (top + plotHeight / 2) + ')');

      trails.forEach(function (trail) {
        var isSelected = trail.id === selectedId;
        var values = trail.values;
        function makePoints(startIndex, endIndex) {
          var points = [];
          for (var index = startIndex; index <= endIndex; index += 1) points.push(xPixel(index) + ',' + yPixel(values[index]));
          return points.join(' ');
        }
        if (trail.cycleStart !== null) {
          if (trail.cycleStart > 0) {
            svg.appendChild(svgElement('polyline', { points: makePoints(0, trail.cycleStart), class: 'collatz-path', stroke: trail.color, 'stroke-width': isSelected ? 3.6 : 2.7, opacity: isSelected ? 1 : .67 }));
          }
          svg.appendChild(svgElement('polyline', { points: makePoints(trail.cycleStart, values.length - 1), class: 'collatz-path collatz-cycle-path', stroke: '#d85042', 'stroke-width': isSelected ? 4.3 : 3.3, opacity: isSelected ? 1 : .8 }));
        } else {
          svg.appendChild(svgElement('polyline', { points: makePoints(0, values.length - 1), class: 'collatz-path', stroke: trail.color, 'stroke-width': isSelected ? 3.6 : 2.7, opacity: isSelected ? 1 : .67 }));
        }
        var startCircle = svgElement('circle', { cx: xPixel(0), cy: yPixel(values[0]), r: 5, fill: trail.color, class: 'collatz-start-point' });
        addTitle(startCircle, 'Start ' + trail.start.toString());
        svg.appendChild(startCircle);
        var endIndex = values.length - 1;
        var endColor = trail.status === 'cycle' ? '#d85042' : (trail.status === 'goal' ? '#70a52a' : trail.color);
        var currentCircle = svgElement('circle', { cx: xPixel(endIndex), cy: yPixel(values[endIndex]), r: isSelected ? 6.4 : 5.2, fill: endColor, class: 'collatz-current-point', stroke: '#fffefa', 'stroke-width': 2 });
        addTitle(currentCircle, 'Start ' + trail.start.toString() + ', step ' + endIndex + ': ' + values[endIndex].toString() + '. ' + statusText(trail));
        svg.appendChild(currentCircle);
        if (highlightedStep && highlightedStep.trailId === trail.id && highlightedStep.index < values.length) {
          var highlight = svgElement('circle', { cx: xPixel(highlightedStep.index), cy: yPixel(values[highlightedStep.index]), r: 10, class: 'collatz-highlight-point' });
          addTitle(highlight, 'Highlighted step ' + highlightedStep.index + ': ' + values[highlightedStep.index].toString());
          svg.appendChild(highlight);
          addSvgText(svg, xPixel(highlightedStep.index), Math.max(top + 12, yPixel(values[highlightedStep.index]) - 13), 'STEP ' + highlightedStep.index, 'collatz-highlight-label', 'middle');
        }
      });
      var description = trails.map(function (trail) {
        return 'Start ' + trail.start.toString() + ', ' + trail.values.length + ' values, ending at ' + trail.values[trail.values.length - 1].toString() + ', ' + statusText(trail);
      }).join('. ');
      svg.setAttribute('aria-label', 'Hailstone graph with iteration on the horizontal axis and value on a logarithmic vertical axis. ' + description);
    }

    function renderGraphLegend() {
      var legend = find('.collatz-graph-legend');
      legend.textContent = '';
      if (!trails.length) {
        var note = document.createElement('span');
        note.className = 'collatz-legend-note';
        note.textContent = 'Add a trail to build the overlay.';
        legend.appendChild(note);
        return;
      }
      trails.forEach(function (trail) {
        var item = document.createElement('span');
        item.className = 'collatz-legend-item';
        var dot = document.createElement('i');
        dot.style.backgroundColor = trail.status === 'cycle' ? '#d85042' : trail.color;
        var label = document.createElement('strong');
        label.textContent = formatBig(trail.start) + ' → ' + formatBig(trail.values[trail.values.length - 1]);
        var state = document.createElement('small');
        state.textContent = (trail.values.length - 1) + ' steps · ' + statusText(trail);
        item.appendChild(dot);
        item.appendChild(label);
        item.appendChild(state);
        legend.appendChild(item);
      });
      var key = document.createElement('span');
      key.className = 'collatz-cycle-key';
      key.innerHTML = '<i aria-hidden="true"></i> loop';
      legend.appendChild(key);
    }

    function buildTraceRows(list, trail) {
      list.textContent = '';
      if (!trail) {
        var empty = document.createElement('li');
        empty.className = 'collatz-trace-empty';
        empty.textContent = 'Add a start number to see its arithmetic story.';
        list.appendChild(empty);
        return;
      }
      var length = trail.values.length;
      var indices = [];
      if (length <= MAX_TRACE_ROWS) {
        for (var i = 0; i < length; i += 1) indices.push(i);
      } else {
        for (var first = 0; first < 12; first += 1) indices.push(first);
        for (var last = length - (MAX_TRACE_ROWS - 12); last < length; last += 1) indices.push(last);
      }
      var previousIndex = -2;
      indices.forEach(function (index) {
        if (index > previousIndex + 1) {
          var skipped = document.createElement('li');
          skipped.className = 'collatz-trace-skipped';
          skipped.textContent = '… earlier steps hidden to keep this list snappy …';
          list.appendChild(skipped);
        }
        var item = document.createElement('li');
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'collatz-trace-step' + (highlightedStep && highlightedStep.trailId === trail.id && highlightedStep.index === index ? ' is-highlighted' : '');
        button.setAttribute('data-step-index', String(index));
        button.setAttribute('data-trail-id', trail.id);
        button.setAttribute('aria-label', index === 0 ? 'Step 0, start at ' + trail.values[0].toString() : 'Step ' + index + ', ' + trail.operations[index - 1].exact + ', operation ' + trail.operations[index - 1].formula);
        var stepNumber = document.createElement('span');
        stepNumber.className = 'collatz-trace-number';
        stepNumber.textContent = String(index).padStart(2, '0');
        var expression = document.createElement('span');
        expression.className = 'collatz-trace-expression';
        if (index === 0) {
          expression.textContent = 'Start at ' + formatBig(trail.values[0]);
        } else {
          expression.textContent = trail.operations[index - 1].formula + ' = ' + formatBig(trail.values[index]);
          button.title = trail.operations[index - 1].exact + ' (' + trail.operations[index - 1].formula + ')';
        }
        button.appendChild(stepNumber);
        button.appendChild(expression);
        item.appendChild(button);
        list.appendChild(item);
        previousIndex = index;
      });
    }

    function renderTrace() {
      var trail = selectedTrail();
      var summary = find('.collatz-trace-summary');
      var list = find('.collatz-trace-list');
      if (!trail) {
        summary.textContent = 'Choose a trail above to read the step-by-step story.';
      } else {
        summary.textContent = 'Start ' + formatBig(trail.start) + ' · now ' + formatBig(trail.values[trail.values.length - 1]) + ' · ' + (trail.values.length - 1) + ' steps · ' + statusText(trail);
      }
      buildTraceRows(list, trail);
      drawTrajectoryGraph(find('.collatz-trace-graph'), true);
    }

    function renderCycles() {
      var list = find('.collatz-cycle-list');
      list.textContent = '';
      if (!trails.length) {
        var empty = document.createElement('p');
        empty.className = 'collatz-panel-empty';
        empty.textContent = 'Add a trail, then step or play. This panel will call out any repeating loop.';
        list.appendChild(empty);
        return;
      }
      trails.forEach(function (trail) {
        var card = document.createElement('article');
        card.className = 'collatz-cycle-card' + (trail.status === 'cycle' ? ' has-cycle' : '');
        card.style.setProperty('--trail-color', trail.color);
        var heading = document.createElement('div');
        heading.className = 'collatz-cycle-card-heading';
        var title = document.createElement('strong');
        title.textContent = 'Start ' + formatBig(trail.start);
        var state = document.createElement('span');
        state.textContent = statusText(trail);
        heading.appendChild(title);
        heading.appendChild(state);
        card.appendChild(heading);
        if (trail.status === 'cycle') {
          var note = document.createElement('p');
          note.className = 'collatz-cycle-detail';
          note.textContent = 'Loop begins at step ' + trail.cycleStart + ' and repeats every ' + trail.cycleLength + ' steps.';
          card.appendChild(note);
          var values = document.createElement('div');
          values.className = 'collatz-cycle-values';
          for (var index = trail.cycleStart; index < trail.values.length; index += 1) {
            var chip = document.createElement('span');
            chip.textContent = formatBig(trail.values[index]);
            chip.title = trail.values[index].toString();
            values.appendChild(chip);
            if (index < trail.values.length - 1) {
              var arrow = document.createElement('b');
              arrow.textContent = '→';
              values.appendChild(arrow);
            }
          }
          card.appendChild(values);
        } else {
          var info = document.createElement('p');
          info.className = 'collatz-cycle-detail';
          if (trail.status === 'goal') info.textContent = 'The classic 3n + 1 trail reached 1, its usual stopping point.';
          else if (trail.status === 'active') info.textContent = 'No repeat yet. Keep stepping — this trail is still exploring.';
          else if (trail.status === 'limit') info.textContent = 'No repeat found before the max-step limit. Raise it to keep looking.';
          else if (trail.status === 'blocked') info.textContent = formatBig(trail.values[trail.values.length - 1]) + ' is even, but d = ' + trail.rule.d + ' does not divide it evenly.';
          else if (trail.status === 'overflow') info.textContent = 'Turn on BigInt mode to keep exploring beyond the safe-number limit.';
          else if (trail.status === 'nonpositive') info.textContent = 'The next move would leave the positive whole numbers.';
          else info.textContent = 'This trail has paused.';
          card.appendChild(info);
        }
        list.appendChild(card);
      });
    }

    function drawBarChart(svg, rows, metric) {
      svg.textContent = '';
      var width = 900;
      var height = 320;
      var left = 48;
      var right = 20;
      var top = 18;
      var bottom = 44;
      var plotWidth = width - left - right;
      var plotHeight = height - top - bottom;
      svg.appendChild(svgElement('rect', { x: 0, y: 0, width: width, height: height, class: 'collatz-plot-background' }));
      if (!rows || !rows.length) {
        addSvgText(svg, width / 2, height / 2, 'Run a scan to fill this chart.', 'collatz-empty-plot', 'middle');
        svg.setAttribute('aria-label', 'Empty record chart. Run a scan to see the results.');
        return;
      }
      var values = rows.map(function (row) { return metric === 'peak' ? log10BigInt(row.peak) : row.steps; });
      var maxValue = Math.max(1, Math.max.apply(null, values));
      var yStep = Math.max(1, Math.ceil(maxValue / 5));
      for (var tick = 0; tick <= maxValue; tick += yStep) {
        var y = top + plotHeight - tick / maxValue * plotHeight;
        svg.appendChild(svgElement('line', { x1: left, y1: y, x2: left + plotWidth, y2: y, class: tick === 0 ? 'collatz-axis-line' : 'collatz-grid-line' }));
        var label = metric === 'peak' ? (tick === 0 ? '1' : '10^' + tick) : String(tick);
        addSvgText(svg, left - 8, y + 4, label, 'collatz-axis-tick', 'end');
      }
      var slot = plotWidth / rows.length;
      var gap = Math.min(2, slot * .18);
      var barWidth = Math.max(.5, slot - gap);
      rows.forEach(function (row, index) {
        var value = values[index];
        var barHeight = value === 0 ? 1 : value / maxValue * plotHeight;
        var x = left + index * slot + gap / 2;
        var y = top + plotHeight - barHeight;
        var fill = value === maxValue ? '#cdf568' : (row.start === 27 ? '#ff927a' : '#9276dc');
        var rect = svgElement('rect', { x: x, y: y, width: barWidth, height: barHeight, rx: Math.min(2, barWidth / 3), fill: fill, class: 'collatz-bar' });
        var valueText = metric === 'peak' ? row.peak.toString() : String(row.steps);
        addTitle(rect, 'Start ' + row.start + ': ' + valueText + (metric === 'peak' ? ' peak value' : ' steps') + '; ' + row.status + '.');
        svg.appendChild(rect);
      });
      svg.appendChild(svgElement('line', { x1: left, y1: top + plotHeight, x2: left + plotWidth, y2: top + plotHeight, class: 'collatz-axis-line' }));
      addSvgText(svg, left + plotWidth / 2, height - 8, 'START NUMBER n (1…' + rows.length + ')', 'collatz-axis-label', 'middle');
      svg.setAttribute('aria-label', metric === 'peak' ? 'Bar chart of peak values for starts 1 through ' + rows.length + '. For exact values, open the full results table below.' : 'Bar chart of stopping times for starts 1 through ' + rows.length + '. For all step counts and outcomes, open the full results table below.');
    }

    function renderRecordHolders() {
      var summary = find('.collatz-record-summary');
      var stopChart = find('.collatz-stop-chart');
      var peakChart = find('.collatz-peak-chart');
      var table = find('.collatz-record-table');
      var dataDetails = find('.collatz-record-data');
      var dataSummary = find('.collatz-record-data-summary');
      var dataBody = find('.collatz-record-data-body');
      table.textContent = '';
      dataBody.textContent = '';
      dataDetails.hidden = true;
      if (!scanResult || !scanResult.rows.length) {
        summary.textContent = scanJob ? 'Scanning 1…' + scanJob.limit + ' with ' + ruleName(scanJob.rule) + '…' : 'No scan yet. Choose N and press “Scan 1…N” to make the charts.';
        drawBarChart(stopChart, null, 'steps');
        drawBarChart(peakChart, null, 'peak');
        return;
      }
      var rows = scanResult.rows;
      dataDetails.hidden = false;
      dataSummary.textContent = 'View all ' + rows.length + ' results in an exact-value table';
      rows.forEach(function (row) {
        var tableRow = document.createElement('tr');
        [String(row.start), String(row.steps), row.peak.toString(), row.status].forEach(function (value) {
          var cell = document.createElement('td');
          cell.textContent = value;
          tableRow.appendChild(cell);
        });
        dataBody.appendChild(tableRow);
      });
      var timeLeaders = rows.slice().sort(function (leftRow, rightRow) { return rightRow.steps - leftRow.steps || leftRow.start - rightRow.start; }).slice(0, 5);
      var peakLeaders = rows.slice().sort(function (leftRow, rightRow) { return leftRow.peak === rightRow.peak ? leftRow.start - rightRow.start : (leftRow.peak > rightRow.peak ? -1 : 1); }).slice(0, 5);
      summary.textContent = 'Scanned 1…' + scanResult.limit + ' · rule ' + ruleName(scanResult.rule) + (scanResult.shortcut ? ' · shortcut on' : '') + ' · ' + scanResult.maxSteps + ' max steps per start.';
      drawBarChart(stopChart, rows, 'steps');
      drawBarChart(peakChart, rows, 'peak');
      var heading = document.createElement('div');
      heading.className = 'collatz-record-leader-heading';
      var timeTitle = document.createElement('strong');
      timeTitle.textContent = 'Longest trails';
      var peakTitle = document.createElement('strong');
      peakTitle.textContent = 'Highest peaks';
      heading.appendChild(timeTitle);
      heading.appendChild(peakTitle);
      table.appendChild(heading);
      var columns = document.createElement('div');
      columns.className = 'collatz-record-columns';
      [timeLeaders, peakLeaders].forEach(function (leaders, columnIndex) {
        var list = document.createElement('ol');
        leaders.forEach(function (row) {
          var item = document.createElement('li');
          var start = document.createElement('strong');
          start.textContent = 'n = ' + row.start;
          var metric = document.createElement('span');
          metric.textContent = columnIndex === 0 ? row.steps + ' steps' : formatBig(row.peak) + ' peak';
          var status = document.createElement('small');
          status.textContent = row.status;
          item.appendChild(start);
          item.appendChild(metric);
          item.appendChild(status);
          list.appendChild(item);
        });
        columns.appendChild(list);
      });
      table.appendChild(columns);
    }

    function buildReverseTree(depthLimit, rule, bigIntEnabled) {
      var levels = [[{ value: 1n, parentIndex: -1, kind: 'root' }]];
      var seen = new Set(['1']);
      for (var depth = 1; depth <= depthLimit; depth += 1) {
        var previous = levels[depth - 1];
        var next = [];
        previous.forEach(function (parent, parentIndex) {
          var candidates = [
            { value: parent.value * BigInt(rule.d), kind: 'even' },
            { value: null, kind: 'odd' }
          ];
          var numerator = parent.value - BigInt(rule.b);
          var divisor = BigInt(rule.a);
          if (numerator > 0n && numerator % divisor === 0n) candidates[1].value = numerator / divisor;
          candidates.forEach(function (candidate) {
            var value = candidate.value;
            if (value === null || value <= 0n) return;
            if (candidate.kind === 'even' && value % 2n !== 0n) return;
            if (candidate.kind === 'odd' && value % 2n !== 1n) return;
            if (!bigIntEnabled && value > SAFE_INTEGER) return;
            var key = value.toString();
            if (seen.has(key)) return;
            seen.add(key);
            next.push({ value: value, parentIndex: parentIndex, kind: candidate.kind });
          });
        });
        if (!next.length) break;
        levels.push(next);
      }
      return levels;
    }

    function drawReverseTree() {
      var svg = find('.collatz-tree-graph');
      var depthInput = find('.collatz-tree-depth');
      var depthOutput = find('.collatz-tree-depth-output');
      var status = find('.collatz-tree-status');
      var requestedDepth = Number(depthInput.value);
      depthOutput.textContent = requestedDepth + (requestedDepth === 1 ? ' layer' : ' layers');
      var levels = buildReverseTree(requestedDepth, activeRule, bigIntEnabled);
      var height = Math.max(250, 58 + (levels.length - 1) * 80 + 38);
      var width = 900;
      var left = 28;
      var plotWidth = width - left * 2;
      svg.textContent = '';
      svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
      svg.appendChild(svgElement('rect', { x: 0, y: 0, width: width, height: height, class: 'collatz-plot-background' }));
      function nodePosition(depth, index) {
        var level = levels[depth];
        return { x: left + (index + .5) * plotWidth / Math.max(1, level.length), y: 33 + depth * 80 };
      }
      for (var depth = 1; depth < levels.length; depth += 1) {
        levels[depth].forEach(function (node, index) {
          var from = nodePosition(depth - 1, node.parentIndex);
          var to = nodePosition(depth, index);
          svg.appendChild(svgElement('line', { x1: from.x, y1: from.y + 13, x2: to.x, y2: to.y - 13, class: 'collatz-tree-edge ' + (node.kind === 'odd' ? 'is-odd' : 'is-even') }));
        });
      }
      levels.forEach(function (level, depth) {
        level.forEach(function (node, index) {
          var position = nodePosition(depth, index);
          var count = level.length;
          var radius = count > 55 ? 4.5 : (count > 25 ? 7 : 11);
          var circle = svgElement('circle', { cx: position.x, cy: position.y, r: radius, class: 'collatz-tree-node ' + (node.kind === 'root' ? 'is-root' : (node.kind === 'odd' ? 'is-odd' : 'is-even')) });
          addTitle(circle, node.value.toString() + (node.kind === 'root' ? ' — root 1' : (node.kind === 'odd' ? ' — odd predecessor' : ' — even predecessor')));
          svg.appendChild(circle);
          if (count <= 24 || node.kind === 'root') {
            addSvgText(svg, position.x, position.y + radius + 14, formatBig(node.value, 13), 'collatz-tree-label', 'middle');
          }
        });
      });
      var count = levels.reduce(function (sum, level) { return sum + level.length; }, 0);
      status.textContent = count + ' unique number' + (count === 1 ? '' : 's') + ' · ' + Math.max(0, levels.length - 1) + ' of ' + requestedDepth + ' requested layers · rule ' + ruleName(activeRule) + (bigIntEnabled ? '' : ' · safe-number mode');
      svg.setAttribute('aria-label', 'Reverse tree rooted at 1, showing ' + count + ' unique positive predecessors using ' + ruleName(activeRule) + '.');
    }

    function renderTab() {
      if (activeTab === 'graph') {
        drawTrajectoryGraph(find('.collatz-main-graph'), false);
        renderGraphLegend();
      } else if (activeTab === 'trace') {
        renderTrace();
      } else if (activeTab === 'cycles') {
        renderCycles();
      } else if (activeTab === 'records') {
        renderRecordHolders();
      } else if (activeTab === 'tree') {
        drawReverseTree();
      }
    }

    function activateTab(name, focus) {
      activeTab = name;
      tabButtons.forEach(function (button) {
        var selected = button.getAttribute('data-tab') === name;
        button.classList.toggle('is-active', selected);
        button.setAttribute('aria-selected', String(selected));
        button.tabIndex = selected ? 0 : -1;
        var panel = root.querySelector('#' + button.getAttribute('aria-controls'));
        panel.hidden = !selected;
        if (selected && focus) button.focus();
      });
      renderTab();
    }

    function updateScanProgress(message) {
      if (scanJob) {
        var done = scanJob.next - 1;
        var percent = Math.round(done / scanJob.limit * 100);
        progress.value = percent;
        progressLabel.textContent = 'Scanning ' + done + ' / ' + scanJob.limit + '…';
        cancelScanButton.hidden = false;
        scanButton.disabled = true;
      } else {
        progress.value = scanResult ? 100 : 0;
        progressLabel.textContent = message || (scanResult ? 'Scan complete · open Record hunters.' : 'Ready when you are.');
        cancelScanButton.hidden = true;
        scanButton.disabled = false;
      }
    }

    function cancelScan() {
      if (!scanJob) return;
      scanGeneration += 1;
      if (scanTimer !== null) window.clearTimeout(scanTimer);
      scanTimer = null;
      scanJob = null;
      updateScanProgress('Scan cancelled. You can try a smaller range or max-step limit.');
      updateControls();
      if (activeTab === 'records') renderTab();
    }

    function startScan() {
      var limit = wholeNumber(scanNInput.value);
      setFieldError(scanNInput, scanError, '');
      if (limit === null || limit < 1 || limit > MAX_SCAN_N) {
        setFieldError(scanNInput, scanError, 'Enter a whole number from 1 to ' + MAX_SCAN_N + '.');
        return;
      }
      if (scanJob) cancelScan();
      pause(false);
      scanResult = null;
      scanJob = {
        generation: ++scanGeneration,
        limit: limit,
        next: 1,
        rows: [],
        rule: { a: activeRule.a, b: activeRule.b, d: activeRule.d },
        shortcut: shortcut,
        maxSteps: maxSteps,
        bigIntEnabled: bigIntEnabled
      };
      updateScanProgress();
      setRunStatus('Range scan started. Your trails are paused while the number hunters work.');
      if (activeTab === 'records') renderTab();
      updateControls();
      function batch() {
        scanTimer = null;
        var job = scanJob;
        if (destroyed || !job || job.generation !== scanGeneration) return;
        var startedAt = performance.now();
        var count = 0;
        while (job.next <= job.limit && count < 8 && (count === 0 || performance.now() - startedAt < 9)) {
          var stats = computeStats(BigInt(job.next), job.rule, job.shortcut, job.maxSteps, job.bigIntEnabled);
          job.rows.push({ start: job.next, steps: stats.steps, peak: stats.peak, status: stats.status });
          job.next += 1;
          count += 1;
        }
        updateScanProgress();
        if (job.next <= job.limit) {
          if (activeTab === 'records') renderTab();
          scanTimer = window.setTimeout(batch, 0);
          return;
        }
        scanResult = job;
        scanJob = null;
        updateScanProgress('Scan complete · open Record hunters.');
        setRunStatus('Scan complete for 1…' + job.limit + '. Open Record hunters to compare steps and peaks.');
        updateControls();
        if (activeTab === 'records') renderTab();
      }
      scanTimer = window.setTimeout(batch, 0);
    }

    function applyMaxSteps() {
      var value = wholeNumber(maxStepsInput.value);
      setFieldError(maxStepsInput, limitError, '');
      if (value === null || value < 1 || value > MAX_STEPS) {
        setFieldError(maxStepsInput, limitError, 'Choose a whole-number limit from 1 to ' + MAX_STEPS + '.');
        return;
      }
      maxSteps = value;
      maxStepsInput.value = String(value);
      trails.forEach(function (trail) {
        var steps = trail.values.length - 1;
        var current = trail.values[trail.values.length - 1];
        var unsafe = !bigIntEnabled && current > SAFE_INTEGER;
        if (unsafe && (trail.status === 'active' || trail.status === 'limit')) trail.status = 'overflow';
        else if (trail.status === 'limit' && steps < maxSteps) trail.status = 'active';
        else if (trail.status === 'active' && steps >= maxSteps) trail.status = 'limit';
      });
      clearScan('Max steps changed. Run a fresh scan for new record charts.');
      setRunStatus('Max steps set to ' + maxSteps + ' per trail.');
      updateControls();
      renderTab();
    }

    function applyRule() {
      var aInput = find('[data-knob-number="a"]');
      var bInput = find('[data-knob-number="b"]');
      var dInput = find('[data-knob-number="d"]');
      var a = wholeNumber(aInput.value);
      var b = wholeNumber(bInput.value);
      var d = wholeNumber(dInput.value);
      var valid = true;
      function validate(input, value, min, max, name) {
        var message = value === null || value < min || value > max ? name + ' must be a whole number from ' + min + ' to ' + max + '.' : '';
        input.setAttribute('aria-invalid', message ? 'true' : 'false');
        if (message) valid = false;
      }
      validate(aInput, a, 1, 9, 'a');
      validate(bInput, b, -10, 10, 'b');
      validate(dInput, d, 2, 12, 'd');
      if (!valid) {
        ruleStatus.textContent = 'Check the highlighted knobs, then apply the rule again.';
        return;
      }
      activeRule = { a: a, b: b, d: d };
      if (!isClassicRule(activeRule) && shortcut) {
        shortcut = false;
        shortcutInput.checked = false;
      }
      shortcutInput.disabled = !isClassicRule(activeRule);
      shortcutHelp.textContent = isClassicRule(activeRule) ? 'This shortcut is available for the classic 3n + 1 rule with d = 2.' : 'Shortcut only works for classic 3n + 1 with d = 2. Your active rule is ' + ruleName(activeRule) + '.';
      ruleStatus.textContent = 'Active rule: ' + ruleName(activeRule) + '. The trails have been reset.';
      clearScan('Rule changed. Run a fresh scan to find new records.');
      clearTrails('Rule applied: ' + ruleName(activeRule) + '. Add a start to explore.');
      if (activeTab === 'tree') drawReverseTree();
    }

    function handleAddStart() {
      var raw = startInput.value.trim();
      if (!/^\d{1,120}$/.test(raw) || BigInt(raw) < 1n) {
        startInput.setAttribute('aria-invalid', 'true');
        setRunStatus('Check the start number. It must be a positive whole number made from digits only.');
        return;
      }
      var start = BigInt(raw);
      if (!bigIntEnabled && start > SAFE_INTEGER) {
        startInput.setAttribute('aria-invalid', 'true');
        setRunStatus('That start is larger than safe-number mode can hold. Turn on BigInt mode or use a smaller start.');
        return;
      }
      startInput.setAttribute('aria-invalid', 'false');
      addTrail(start);
    }

    function handleTrailSelection(event) {
      var choose = event.target.closest('[data-trail-id]');
      if (choose && root.contains(choose)) {
        selectedId = choose.getAttribute('data-trail-id');
        highlightedStep = null;
        updateControls();
        renderTab();
        return;
      }
      var remove = event.target.closest('[data-remove-trail]');
      if (remove && root.contains(remove)) {
        var removeId = remove.getAttribute('data-remove-trail');
        var removed = trails.find(function (trail) { return trail.id === removeId; });
        trails = trails.filter(function (trail) { return trail.id !== removeId; });
        if (selectedId === removeId) selectedId = trails.length ? trails[trails.length - 1].id : null;
        if (highlightedStep && highlightedStep.trailId === removeId) highlightedStep = null;
        setRunStatus(removed ? 'Removed the trail that started at ' + formatBig(removed.start) + '.' : 'Trail removed.');
        if (!trails.some(function (trail) { return trail.status === 'active'; })) pause(false);
        updateControls();
        renderTab();
        if (event.detail === 0) {
          var focusTarget = selectedId ? trailList.querySelector('[data-trail-id="' + selectedId + '"]') : find('.collatz-add');
          if (focusTarget) focusTarget.focus({ preventScroll: true });
        }
      }
    }

    function activateFromKeyboard(event) {
      var button = event.target.closest('[role="tab"]');
      if (!button || !root.contains(button)) return;
      var index = tabButtons.indexOf(button);
      var nextIndex = index;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabButtons.length;
      else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabButtons.length) % tabButtons.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = tabButtons.length - 1;
      else return;
      event.preventDefault();
      activateTab(tabButtons[nextIndex].getAttribute('data-tab'), true);
    }

    find('.collatz-apply-rule').addEventListener('click', applyRule);
    find('.collatz-preset').addEventListener('change', updateDraftFromPreset);
    find('.collatz-knobs').addEventListener('input', function (event) {
      var name = event.target.getAttribute('data-knob-range');
      if (name) find('[data-knob-number="' + name + '"]').value = event.target.value;
      syncKnobsFromNumbers();
    });
    find('.collatz-knobs').addEventListener('change', function (event) {
      if (event.target.hasAttribute('data-knob-number')) syncKnobsFromNumbers();
    });
    shortcutInput.addEventListener('change', function () {
      if (!isClassicRule(activeRule)) {
        shortcutInput.checked = false;
        return;
      }
      var newShortcut = shortcutInput.checked;
      if (newShortcut === shortcut) return;
      shortcut = newShortcut;
      clearScan('Shortcut mode changed. Run a fresh scan to match the new step count.');
      clearTrails(shortcut ? 'Shortcut on. Each odd 3n + 1 move is compressed into one step.' : 'Full-step mode on. Every classic move gets its own dot.');
    });
    find('.collatz-add').addEventListener('click', handleAddStart);
    startInput.addEventListener('keydown', function (event) { if (event.key === 'Enter') handleAddStart(); });
    stepButton.addEventListener('click', function () {
      if (scanJob) return;
      pause(false);
      var moved = stepAll();
      setRunStatus(moved ? 'One step forward for every trail that is still moving.' : 'No trail could move. Check the even divisor, BigInt setting, or step limit.');
    });
    playButton.addEventListener('click', function () {
      if (scanJob || running || !trails.some(function (trail) { return trail.status === 'active'; })) return;
      running = true;
      lastFrame = null;
      stepCredit = 0;
      setRunStatus('Playing at ' + speed + ' steps per second. Press Pause whenever you like.');
      updateControls();
      frameId = window.requestAnimationFrame(animationFrame);
    });
    pauseButton.addEventListener('click', function () { pause(true); });
    clearButton.addEventListener('click', function (event) {
      clearTrails('All trails cleared. Add a new start whenever you are ready.');
      if (event.detail === 0) find('.collatz-add').focus({ preventScroll: true });
    });
    trailList.addEventListener('click', handleTrailSelection);
    trailList.addEventListener('click', function (event) {
      if (event.target.closest('[data-trail-id]')) setRunStatus('Trail selected. Its line, trace, and cycle status are highlighted.');
    });
    speedInput.addEventListener('input', function () {
      speed = Number(speedInput.value);
      speedOutput.textContent = speed + ' steps/sec';
    });
    find('.collatz-apply-limit').addEventListener('click', applyMaxSteps);
    maxStepsInput.addEventListener('keydown', function (event) { if (event.key === 'Enter') applyMaxSteps(); });
    bigintInput.addEventListener('change', function () {
      bigIntEnabled = bigintInput.checked;
      clearScan('BigInt setting changed. Run a fresh scan to match this number mode.');
      if (!bigIntEnabled) {
        trails.forEach(function (trail) {
          var current = trail.values[trail.values.length - 1];
          if ((trail.status === 'active' || trail.status === 'limit') && current > SAFE_INTEGER) trail.status = 'overflow';
        });
      } else {
        trails.forEach(function (trail) {
          if (trail.status === 'overflow') trail.status = trail.values.length - 1 >= maxSteps ? 'limit' : 'active';
        });
      }
      setRunStatus(bigIntEnabled ? 'BigInt mode on. Very large whole numbers stay exact.' : 'Safe-number mode on. Trails stop before values pass 9,007,199,254,740,991.');
      updateControls();
      renderTab();
    });
    scanButton.addEventListener('click', startScan);
    cancelScanButton.addEventListener('click', cancelScan);
    scanNInput.addEventListener('input', function () { setFieldError(scanNInput, scanError, ''); });
    tabButtons.forEach(function (button) {
      button.addEventListener('click', function () { activateTab(button.getAttribute('data-tab'), false); });
      button.addEventListener('keydown', activateFromKeyboard);
    });
    var traceList = find('.collatz-trace-list');
    function highlightTraceStep(event) {
      var row = event.target.closest('[data-step-index]');
      if (!row || !root.contains(row)) return;
      highlightedStep = { trailId: row.getAttribute('data-trail-id'), index: Number(row.getAttribute('data-step-index')) };
      findAll('.collatz-trace-step').forEach(function (stepButton) {
        var matches = stepButton.getAttribute('data-trail-id') === highlightedStep.trailId && Number(stepButton.getAttribute('data-step-index')) === highlightedStep.index;
        stepButton.classList.toggle('is-highlighted', matches);
      });
      drawTrajectoryGraph(find('.collatz-trace-graph'), true);
    }
    traceList.addEventListener('pointerover', highlightTraceStep);
    traceList.addEventListener('focusin', highlightTraceStep);
    traceList.addEventListener('pointerleave', function () {
      if (traceList.contains(document.activeElement)) return;
      highlightedStep = null;
      if (activeTab === 'trace') renderTrace();
    });
    traceList.addEventListener('focusout', function (event) {
      if (event.relatedTarget && traceList.contains(event.relatedTarget)) return;
      window.setTimeout(function () {
        if (!traceList.contains(document.activeElement) && activeTab === 'trace') {
          highlightedStep = null;
          renderTrace();
        }
      }, 0);
    });
    find('.collatz-tree-depth').addEventListener('input', drawReverseTree);

    function handleResize() {
      if (activeTab === 'graph') drawTrajectoryGraph(find('.collatz-main-graph'), false);
      else if (activeTab === 'trace') drawTrajectoryGraph(find('.collatz-trace-graph'), true);
    }
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(find('.collatz-graph-frame'));
    } else {
      window.addEventListener('resize', handleResize);
    }
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      pause(false);
      if (scanTimer !== null) window.clearTimeout(scanTimer);
      scanTimer = null;
      scanJob = null;
      scanGeneration += 1;
      if (resizeObserver) resizeObserver.disconnect();
      else window.removeEventListener('resize', handleResize);
      if (container._collatzGameDestroy === destroy) delete container._collatzGameDestroy;
    }
    container._collatzGameDestroy = destroy;

    shortcutInput.disabled = false;
    shortcutHelp.textContent = 'This shortcut is available for the classic 3n + 1 rule with d = 2.';
    speedOutput.textContent = speed + ' steps/sec';
    updateControls();
    renderTab();
    return { destroy: destroy };
  };
}());
