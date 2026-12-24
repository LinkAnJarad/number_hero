/* Langton's Ant — standalone, dependency-free mini-game. */
(function () {
  'use strict';

  var instanceCount = 0;
  var HARD_LIMIT = 2000000;
  var MAX_RULE_LENGTH = 12;
  var MIN_VISIBLE_CELLS = 9;
  var MAX_VISIBLE_CELLS = 101;
  var DIRECTIONS = ['up', 'right', 'down', 'left'];
  var ARROWS = ['↑', '→', '↓', '←'];
  var DX = [0, 1, 0, -1];
  var DY = [-1, 0, 1, 0];
  var TURNS = { R: 1, L: 3, U: 2, N: 0 };
  var TURN_NAMES = { R: 'turn right', L: 'turn left', U: 'make a U-turn', N: 'go straight' };
  var PALETTES = {
    classic: ['#ffffff', '#000000', '#d4c3f6', '#ffba9e', '#cdf568', '#ffdf76', '#7ecdd2', '#f18db4', '#9876d9', '#87b851', '#ea796a', '#7597d5'],
    playground: ['#fff8e9', '#7357d9', '#ff927a', '#cdf568', '#ffdf76', '#7ecdd2', '#ef9fc4', '#9476d5', '#8dbb78', '#efb973', '#86a6df', '#d3a1e2'],
    sunset: ['#fff6e9', '#ee715e', '#ffb46e', '#ffe391', '#c77cb7', '#7454a5', '#85bdba', '#d8e699', '#f493a2', '#bf8775', '#90a2d4', '#ebca92']
  };

  window.initAntGame = function (container) {
    if (!container || typeof container.querySelector !== 'function') {
      throw new TypeError('initAntGame requires a container element.');
    }
    if (typeof container._antGameDestroy === 'function') container._antGameDestroy();
    instanceCount += 1;
    var id = 'ant-' + instanceCount + '-';
    container.innerHTML =
      '<section class="ant-root" aria-labelledby="' + id + 'title">' +
        '<header class="ant-header"><div>' +
          '<p class="ant-eyebrow"><span aria-hidden="true">✳</span> SMALL RULES, BIG SURPRISES</p>' +
          '<h2 id="' + id + 'title">Meet <span>Langton’s ant.</span></h2>' +
          '<p class="ant-intro">One little ant. A few simple rules. What kind of world will it make?</p>' +
        '</div><div class="ant-badge"><span aria-hidden="true">↗</span> A TINY<br>EXPERIMENT</div></header>' +
        '<div class="ant-layout">' +
          '<section class="ant-board" aria-label="Ant simulation">' +
            '<div class="ant-board-top"><strong><i aria-hidden="true"></i> LIVE ANT FARM</strong><span>1 SQUARE = 1 TILE</span></div>' +
            '<canvas class="ant-canvas" role="img" aria-label="Ant grid, iteration 0, ant at 0, 0 facing up.">Your browser does not support canvas.</canvas>' +
            '<div class="ant-board-bottom"><span><b aria-hidden="true">▲</b> Arrow shows the ant’s direction</span><span>View follows the ant</span></div>' +
            '<div class="ant-stats"><div><small>ITERATION</small><strong class="ant-count">0</strong></div><div><small>POSITION</small><strong class="ant-position">(0, 0)</strong></div><div><small>FACING</small><strong class="ant-direction">↑ Up</strong></div></div>' +
            '<p class="ant-status" role="status" aria-live="polite" aria-atomic="true">Ready to explore.</p>' +
            '<div class="ant-progress" hidden><div><span>SKIPPING</span><strong class="ant-progress-text"></strong></div><progress class="ant-progress-bar" max="1" value="0" aria-label="Skip progress"></progress><button type="button" class="ant-cancel">Cancel skip</button></div>' +
          '</section>' +
          '<section class="ant-controls" aria-label="Ant controls">' +
            '<div class="ant-card-heading"><span>YOUR EXPERIMENT</span><span class="ant-active-rule">ACTIVE: RL</span></div>' +
            '<div class="ant-actions"><button class="ant-play ant-primary" type="button">▶ Play</button><button class="ant-step" type="button">Step once</button><button class="ant-reset" type="button">↺ Reset</button></div>' +
            '<div class="ant-speed"><label for="' + id + 'speed"><strong>Speed</strong><output class="ant-speed-value" for="' + id + 'speed">60 steps/sec</output></label><input id="' + id + 'speed" type="range" min="1" max="2000" value="60" step="1"><div><span>Slow</span><span>Fast</span></div></div>' +
            '<div class="ant-grid-size"><label for="' + id + 'grid-range"><strong>Visible grid size</strong><span>cells per side</span></label><div class="ant-grid-controls"><input id="' + id + 'grid-range" class="ant-grid-range" type="range" min="9" max="101" step="1" value="31" aria-describedby="' + id + 'grid-help"><input id="' + id + 'grid-number" class="ant-grid-number" type="number" inputmode="numeric" min="9" max="101" step="1" value="31" aria-label="Visible grid size in cells per side" aria-describedby="' + id + 'grid-help ' + id + 'grid-error"></div><p id="' + id + 'grid-help">Choose 9–101 cells per side. This zooms the view; the world stays infinite and the ant keeps its place.</p><p id="' + id + 'grid-error" class="ant-grid-error" aria-live="polite"></p></div>' +
            '<div class="ant-rule-card"><label for="' + id + 'rule">TURN RULES</label><div class="ant-rule-row"><input id="' + id + 'rule" class="ant-rule-input" type="text" value="RL" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="' + id + 'rule-help"><button class="ant-apply-rule" type="button">Apply &amp; reset</button></div><p id="' + id + 'rule-help" class="ant-rule-help">One letter per state, in order. Applying a rule resets the ant.</p><p class="ant-rule-message" aria-live="polite"></p></div>' +
            '<p class="ant-explain"><b>R</b> right · <b>L</b> left · <b>U</b> U-turn · <b>N</b> no turn. On each tile, the ant turns, changes that tile to the <b>next state</b> (wrapping around), then moves forward. In classic white/black, RL means right on white and left on black.</p>' +
            '<div class="ant-palette-heading"><label for="' + id + 'palette">STATE COLORS &amp; RULES</label><select id="' + id + 'palette" class="ant-palette"><option value="classic">Classic</option><option value="playground">Playground</option><option value="sunset">Sunset</option><option value="custom">Custom</option></select></div>' +
            '<p class="ant-palette-help">Choose a preset or edit each color. Colors change instantly; the ant keeps its place.</p><div class="ant-legend"></div>' +
            '<div class="ant-jump-card"><label for="' + id + 'jump">JUMP TO ITERATION</label><div class="ant-field-row"><input id="' + id + 'jump" class="ant-jump-input" type="number" inputmode="numeric" min="0" max="100000" step="1" value="1000" aria-describedby="' + id + 'jump-help"><button class="ant-jump" type="button">Jump</button></div><p id="' + id + 'jump-help">Going backward resets and replays. You can cancel a skip.</p><p class="ant-jump-error" aria-live="polite"></p></div>' +
            '<div class="ant-limit-card"><label for="' + id + 'limit">MAXIMUM ITERATIONS</label><div class="ant-field-row"><input id="' + id + 'limit" class="ant-limit-input" type="number" inputmode="numeric" min="1" max="2000000" step="1" value="100000" aria-describedby="' + id + 'limit-help"><button class="ant-apply-limit" type="button">Set max</button></div><p id="' + id + 'limit-help">Choose 1–2,000,000. The ant stops at this limit; very large runs may use more memory.</p><p class="ant-limit-error" aria-live="polite"></p></div>' +
          '</section>' +
        '</div>' +
      '</section>';

    var root = container.querySelector('.ant-root');
    function find(selector) { return root.querySelector(selector); }
    var canvas = find('.ant-canvas');
    var context = canvas.getContext('2d');
    var countEl = find('.ant-count');
    var positionEl = find('.ant-position');
    var directionEl = find('.ant-direction');
    var statusEl = find('.ant-status');
    var progress = find('.ant-progress');
    var progressText = find('.ant-progress-text');
    var progressBar = find('.ant-progress-bar');
    var playButton = find('.ant-play');
    var stepButton = find('.ant-step');
    var resetButton = find('.ant-reset');
    var cancelButton = find('.ant-cancel');
    var speedInput = find('#' + id + 'speed');
    var speedValue = find('.ant-speed-value');
    var gridRange = find('.ant-grid-range');
    var gridNumber = find('.ant-grid-number');
    var gridError = find('.ant-grid-error');
    var ruleInput = find('.ant-rule-input');
    var ruleMessage = find('.ant-rule-message');
    var applyRule = find('.ant-apply-rule');
    var activeRule = find('.ant-active-rule');
    var paletteSelect = find('.ant-palette');
    var legend = find('.ant-legend');
    var jumpInput = find('.ant-jump-input');
    var jumpButton = find('.ant-jump');
    var jumpError = find('.ant-jump-error');
    var limitInput = find('.ant-limit-input');
    var limitButton = find('.ant-apply-limit');
    var limitError = find('.ant-limit-error');
    var rules = 'RL';
    var boardCells = 31;
    var colors = PALETTES.classic.slice();
    var customColors = colors.slice();
    var maximum = 100000;
    var tiles = new Map();
    var x = 0, y = 0, direction = 0, iteration = 0;
    var viewX = 0, viewY = 0;
    var running = false, skipping = false, destroyed = false;
    var frameId = null, batchId = null, skipGeneration = 0;
    var lastFrame = null, stepCredit = 0;
    var resizeObserver = null;

    function format(number) { return number.toLocaleString('en-US'); }
    function setStatus(message) { statusEl.textContent = message; }
    function setError(input, element, message) {
      input.setAttribute('aria-invalid', message ? 'true' : 'false');
      element.textContent = message;
    }
    function wholeNumber(value) {
      if (!/^\d+$/.test(value)) return null;
      var number = Number(value);
      return Number.isSafeInteger(number) ? number : null;
    }
    function clearWorld() {
      tiles.clear();
      x = 0; y = 0; direction = 0; iteration = 0;
      viewX = 0; viewY = 0;
      stepCredit = 0;
    }
    // Coordinates can never exceed HARD_LIMIT in magnitude. Packing them into
    // a safe integer keeps the sparse map much smaller than string keys.
    function cellKey(cellX, cellY) {
      return (cellX + HARD_LIMIT) * (2 * HARD_LIMIT + 1) + cellY + HARD_LIMIT;
    }
    function takeStep() {
      var key = cellKey(x, y);
      var state = tiles.get(key) || 0;
      direction = (direction + TURNS[rules.charAt(state)]) % 4;
      var next = (state + 1) % rules.length;
      if (next === 0) tiles.delete(key);
      else tiles.set(key, next);
      x += DX[direction];
      y += DY[direction];
      iteration += 1;
    }
    function followAnt() {
      var edge = Math.floor(boardCells / 2) - 3;
      if (x > viewX + edge) viewX = x - edge;
      if (x < viewX - edge) viewX = x + edge;
      if (y > viewY + edge) viewY = y - edge;
      if (y < viewY - edge) viewY = y + edge;
    }
    function draw() {
      if (!context) return;
      followAnt();
      var width = canvas.getBoundingClientRect().width || 480;
      var ratio = Math.min(window.devicePixelRatio || 1, 2);
      var pixels = Math.max(1, Math.round(width * ratio));
      if (canvas.width !== pixels || canvas.height !== pixels) {
        canvas.width = pixels; canvas.height = pixels;
      }
      context.setTransform(pixels / width, 0, 0, pixels / width, 0, 0);
      var cell = width / boardCells;
      var left = viewX - Math.floor(boardCells / 2);
      var top = viewY - Math.floor(boardCells / 2);
      context.fillStyle = colors[0];
      context.fillRect(0, 0, width, width);
      for (var row = 0; row < boardCells; row += 1) {
        for (var col = 0; col < boardCells; col += 1) {
          var gridX = left + col, gridY = top + row;
          if (Math.abs(gridX) > HARD_LIMIT || Math.abs(gridY) > HARD_LIMIT) continue;
          var state = tiles.get(cellKey(gridX, gridY));
          if (state) {
            context.fillStyle = colors[state];
            context.fillRect(col * cell, row * cell, cell + 0.5, cell + 0.5);
          }
        }
      }
      context.strokeStyle = 'rgba(128, 128, 128, .48)';
      context.lineWidth = Math.min(0.7, cell * 0.12);
      context.beginPath();
      for (var i = 1; i < boardCells; i += 1) {
        context.moveTo(i * cell, 0); context.lineTo(i * cell, width);
        context.moveTo(0, i * cell); context.lineTo(width, i * cell);
      }
      context.stroke();
      context.save();
      context.translate((x - left + 0.5) * cell, (y - top + 0.5) * cell);
      context.rotate(direction * Math.PI / 2);
      context.beginPath();
      context.moveTo(0, -cell * 0.39);
      context.lineTo(cell * 0.34, cell * 0.29);
      context.lineTo(0, cell * 0.16);
      context.lineTo(-cell * 0.34, cell * 0.29);
      context.closePath();
      context.lineJoin = 'round';
      context.strokeStyle = '#ffffff'; context.lineWidth = Math.max(2, cell * 0.16); context.stroke();
      context.strokeStyle = '#211f25'; context.lineWidth = Math.max(1, cell * 0.08); context.stroke();
      context.fillStyle = '#ff795f'; context.fill();
      context.restore();
    }
    function render() {
      countEl.textContent = format(iteration);
      positionEl.textContent = '(' + format(x) + ', ' + format(y) + ')';
      directionEl.textContent = ARROWS[direction] + ' ' + DIRECTIONS[direction].charAt(0).toUpperCase() + DIRECTIONS[direction].slice(1);
      canvas.setAttribute('aria-label', 'Ant grid, iteration ' + format(iteration) + ', ant at ' + x + ', ' + y + ', facing ' + DIRECTIONS[direction] + '. The view shows ' + boardCells + ' by ' + boardCells + ' tiles and follows the ant.');
      playButton.disabled = skipping || iteration >= maximum;
      stepButton.disabled = skipping || iteration >= maximum;
      jumpButton.disabled = skipping;
      jumpInput.disabled = skipping;
      applyRule.disabled = skipping;
      limitButton.disabled = skipping;
      playButton.textContent = running ? '❚❚ Pause' : '▶ Play';
      progress.hidden = !skipping;
      draw();
    }
    function pause() {
      running = false;
      if (frameId !== null) window.cancelAnimationFrame(frameId);
      frameId = null;
      lastFrame = null;
      stepCredit = 0;
    }
    function atMaximum() {
      pause();
      setStatus('Stopped at the maximum of ' + format(maximum) + ' iterations. Reset, jump back, or raise the maximum to continue.');
    }
    function frame(timestamp) {
      frameId = null;
      if (!running || destroyed) return;
      if (lastFrame === null) lastFrame = timestamp;
      var elapsed = Math.min(100, Math.max(0, timestamp - lastFrame));
      lastFrame = timestamp;
      stepCredit += elapsed * Number(speedInput.value) / 1000;
      var steps = Math.min(Math.floor(stepCredit), maximum - iteration);
      stepCredit -= steps;
      for (var i = 0; i < steps; i += 1) takeStep();
      if (iteration >= maximum) atMaximum();
      render();
      if (running) frameId = window.requestAnimationFrame(frame);
    }
    function cancelSkip(announce) {
      if (!skipping) return;
      skipGeneration += 1;
      if (batchId !== null) window.clearTimeout(batchId);
      batchId = null;
      skipping = false;
      if (announce) setStatus('Skip cancelled at iteration ' + format(iteration) + '. The ant is paused.');
    }
    function updateProgress(target, start) {
      progressText.textContent = format(iteration) + ' / ' + format(target);
      progressBar.max = Math.max(1, target - start);
      progressBar.value = Math.max(0, iteration - start);
    }
    function rebuildLegend() {
      legend.innerHTML = '';
      for (var i = 0; i < rules.length; i += 1) {
        var row = document.createElement('div');
        row.className = 'ant-legend-row';
        var label = document.createElement('label');
        label.className = 'ant-color-label';
        label.setAttribute('for', id + 'color-' + i);
        label.textContent = 'State ' + (i + 1);
        var color = document.createElement('input');
        color.type = 'color'; color.id = id + 'color-' + i; color.value = colors[i];
        color.setAttribute('aria-label', 'Color for state ' + (i + 1) + ', ' + rules.charAt(i) + ': ' + TURN_NAMES[rules.charAt(i)]);
        color.setAttribute('data-state', String(i));
        var detail = document.createElement('span');
        detail.className = 'ant-legend-detail';
        detail.textContent = rules.charAt(i) + ' — ' + TURN_NAMES[rules.charAt(i)] + ' → state ' + ((i + 1) % rules.length + 1);
        var hex = document.createElement('span');
        hex.className = 'ant-hex'; hex.textContent = colors[i].toUpperCase();
        label.appendChild(color); row.appendChild(label); row.appendChild(detail); row.appendChild(hex);
        legend.appendChild(row);
      }
    }
    function refreshColors() {
      var inputs = legend.querySelectorAll('input[type="color"]');
      var hexes = legend.querySelectorAll('.ant-hex');
      for (var i = 0; i < inputs.length; i += 1) {
        inputs[i].value = colors[i];
        hexes[i].textContent = colors[i].toUpperCase();
      }
      draw();
    }
    function resetGame(message) {
      pause(); cancelSkip(false); clearWorld();
      setStatus(message || 'Reset to iteration 0. The ant is facing up.');
      render();
    }

    playButton.addEventListener('click', function () {
      if (running) {
        pause(); setStatus('Paused at iteration ' + format(iteration) + '.'); render();
      } else if (!skipping && iteration < maximum) {
        running = true; lastFrame = null; stepCredit = 0;
        setStatus('Playing. The ant stops at ' + format(maximum) + ' iterations.');
        render(); frameId = window.requestAnimationFrame(frame);
      }
    });
    stepButton.addEventListener('click', function () {
      if (skipping || iteration >= maximum) return;
      pause(); takeStep();
      if (iteration >= maximum) atMaximum();
      else setStatus('Stepped to iteration ' + format(iteration) + '.');
      render();
    });
    resetButton.addEventListener('click', function () { resetGame(); });
    speedInput.addEventListener('input', function () { speedValue.textContent = format(Number(speedInput.value)) + ' steps/sec'; });
    function updateGridSize() {
      var value = wholeNumber(gridNumber.value);
      if (value === null || value < MIN_VISIBLE_CELLS || value > MAX_VISIBLE_CELLS) {
        setError(gridNumber, gridError, 'Enter a whole number from 9 to 101. The current view is ' + boardCells + ' × ' + boardCells + '.');
        return;
      }
      setError(gridNumber, gridError, '');
      boardCells = value;
      gridRange.value = String(value);
      render();
    }
    gridNumber.addEventListener('input', updateGridSize);
    gridRange.addEventListener('input', function () {
      gridNumber.value = gridRange.value;
      updateGridSize();
    });
    ruleInput.addEventListener('input', function () {
      var draft = ruleInput.value.trim().toUpperCase();
      setError(ruleInput, ruleMessage, '');
      if (draft !== rules) ruleMessage.textContent = 'Not applied. The active rule is ' + rules + '.';
    });
    applyRule.addEventListener('click', function () {
      var draft = ruleInput.value.trim().toUpperCase();
      if (!draft || draft.length > MAX_RULE_LENGTH || !/^[RLUN]+$/.test(draft)) {
        setError(ruleInput, ruleMessage, 'Use 1–12 letters: R, L, U, or N. The active rule is still ' + rules + '.');
        return;
      }
      rules = draft;
      ruleInput.value = rules;
      setError(ruleInput, ruleMessage, '');
      activeRule.textContent = 'ACTIVE: ' + rules;
      rebuildLegend();
      resetGame('Rule ' + rules + ' applied. The ant has been reset.');
    });
    paletteSelect.addEventListener('change', function () {
      if (paletteSelect.value === 'custom') colors = customColors.slice();
      else if (PALETTES[paletteSelect.value]) colors = PALETTES[paletteSelect.value].slice();
      refreshColors();
    });
    legend.addEventListener('input', function (event) {
      if (event.target.type !== 'color') return;
      var index = Number(event.target.getAttribute('data-state'));
      colors[index] = event.target.value;
      customColors = colors.slice();
      paletteSelect.value = 'custom';
      var hex = event.target.parentNode.parentNode.querySelector('.ant-hex');
      hex.textContent = colors[index].toUpperCase();
      draw();
    });
    limitButton.addEventListener('click', function () {
      var value = wholeNumber(limitInput.value);
      if (value === null || value < 1 || value > HARD_LIMIT) {
        setError(limitInput, limitError, 'Enter a whole number from 1 to 2,000,000.'); return;
      }
      if (value < iteration) {
        setError(limitInput, limitError, 'Maximum cannot be below the current iteration. Reset or jump back first.'); return;
      }
      setError(limitInput, limitError, '');
      maximum = value;
      limitInput.value = String(value);
      jumpInput.max = String(value);
      if (iteration >= maximum) atMaximum();
      else setStatus('Maximum set to ' + format(maximum) + ' iterations.' + (running ? ' The ant is playing.' : ''));
      render();
    });
    jumpButton.addEventListener('click', function () {
      var target = wholeNumber(jumpInput.value);
      if (target === null || target < 0 || target > maximum) {
        setError(jumpInput, jumpError, 'Enter a whole number from 0 to ' + format(maximum) + '.'); return;
      }
      setError(jumpInput, jumpError, '');
      pause();
      if (target === iteration) {
        setStatus('Already at iteration ' + format(target) + '. The ant is paused.'); render(); return;
      }
      var backwards = target < iteration;
      if (backwards) clearWorld();
      var start = iteration;
      skipping = true;
      var token = ++skipGeneration;
      setStatus((backwards ? 'Replaying from the start' : 'Skipping forward') + ' to iteration ' + format(target) + '. You can cancel the skip.');
      updateProgress(target, start);
      render();
      function batch() {
        batchId = null;
        if (destroyed || !skipping || token !== skipGeneration) return;
        var started = performance.now();
        var steps = 0;
        while (iteration < target && steps < 3000) {
          takeStep(); steps += 1;
          if (steps % 128 === 0 && performance.now() - started >= 8) break;
        }
        updateProgress(target, start);
        if (iteration === target) {
          skipping = false;
          if (iteration >= maximum) atMaximum();
          else setStatus('Reached iteration ' + format(target) + '. The ant is paused.');
        }
        render();
        if (skipping) batchId = window.setTimeout(batch, 0);
      }
      batchId = window.setTimeout(batch, 0);
    });
    cancelButton.addEventListener('click', function () { cancelSkip(true); render(); });

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(function () { if (!destroyed) draw(); });
      resizeObserver.observe(canvas);
    } else {
      window.addEventListener('resize', draw);
    }
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      pause(); cancelSkip(false);
      if (resizeObserver) resizeObserver.disconnect();
      else window.removeEventListener('resize', draw);
      if (container._antGameDestroy === destroy) delete container._antGameDestroy;
    }
    container._antGameDestroy = destroy;
    rebuildLegend();
    render();
    return { destroy: destroy };
  };
}());