/* Coordinate Quest: a dependency-free graphing mini-game. */
(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var levels = [
    { id: 'graph-1', x: 2, y: 2 },
    { id: 'graph-2', x: -3, y: 2 },
    { id: 'graph-3', x: 4, y: -2 },
    { id: 'graph-4', x: 0, y: 4 },
    { id: 'graph-5', x: -4, y: -3 },
    { id: 'graph-6', x: 5, y: 3 }
  ];
  // Keep wins for the lifetime of this page, even if the panel is mounted again.
  var reportedWins = new Set();
  var instanceCount = 0;
  var plot = { left: 50, top: 25, size: 440, step: 44 };

  function svgElement(name, attributes) {
    var element = document.createElementNS(SVG_NS, name);
    Object.keys(attributes || {}).forEach(function (key) {
      element.setAttribute(key, String(attributes[key]));
    });
    return element;
  }

  function xPixel(x) { return plot.left + (x + 5) * plot.step; }
  function yPixel(y) { return plot.top + (5 - y) * plot.step; }
  function powerOfTen(n) { return 10n ** BigInt(n); }

  // Store the typed decimal exactly, rather than relying on floating-point
  // equality (for example, 0.1 * 3 + 0.2 should hit y = 0.5).
  function parseDecimal(value) {
    var raw = value.trim();
    if (!raw || raw.length > 120) return null;
    var match = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/.exec(raw);
    if (!match) return null;
    var exponent = Number(match[5] || 0);
    if (!Number.isInteger(exponent) || Math.abs(exponent) > 100 || !Number.isFinite(Number(raw))) return null;
    var fraction = match[3] !== undefined ? match[3] : (match[4] || '');
    var digits = (match[2] || '0') + fraction;
    var coefficient = BigInt(digits);
    if (match[1] === '-') coefficient = -coefficient;
    var scale = fraction.length - exponent;
    if (scale < 0) {
      coefficient *= powerOfTen(-scale);
      scale = 0;
    }
    while (scale > 0 && coefficient % 10n === 0n) {
      coefficient /= 10n;
      scale -= 1;
    }
    return { coefficient: coefficient, scale: scale, number: Number(raw), raw: raw };
  }

  // Accept slope-intercept equations without evaluating arbitrary code. Values
  // are kept as typed decimals so that hit testing remains exact.
  function parseEquation(value) {
    var expression = value.replace(/\s+/g, '').replace(/−/g, '-');
    if (!expression || /^y=?$/i.test(expression)) return { error: 'incomplete' };
    if (/^y/i.test(expression)) {
      if (expression.charAt(1) !== '=') return { error: 'invalid' };
      expression = expression.slice(2);
    } else if (expression.indexOf('=') !== -1) {
      return { error: 'invalid' };
    }

    var slopeText;
    var interceptText;
    var linear = /^([+-]?(?:(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?\*?)?)x(?:([+-])((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?))?$/i.exec(expression);
    var constantFirst = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)([+-])((?:(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?\*?)?)x$/i.exec(expression);
    var constant = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(expression);

    if (linear) {
      slopeText = linear[1].replace(/\*$/, '');
      if (!slopeText || slopeText === '+') slopeText = '1';
      if (slopeText === '-') slopeText = '-1';
      interceptText = linear[2] ? linear[2] + linear[3] : '0';
    } else if (constantFirst) {
      slopeText = constantFirst[2] + (constantFirst[3].replace(/\*$/, '') || '1');
      interceptText = constantFirst[1];
    } else if (constant) {
      slopeText = '0';
      interceptText = expression;
    } else {
      return { error: /[+\-=*]$/.test(expression) ? 'incomplete' : 'invalid' };
    }

    if (!parseDecimal(slopeText) || !parseDecimal(interceptText)) return { error: 'invalid' };
    function inputValue(text) {
      return text.replace(/^\+/, '').replace(/^(-?)\./, function (_, sign) { return sign + '0.'; }).replace(/\.(?=e|$)/i, '');
    }
    return { slope: inputValue(slopeText), intercept: inputValue(interceptText) };
  }

  function compareAtTarget(slope, intercept, target) {
    var scale = Math.max(slope.scale, intercept.scale);
    var actual = slope.coefficient * BigInt(target.x) * powerOfTen(scale - slope.scale) +
      intercept.coefficient * powerOfTen(scale - intercept.scale);
    var expected = BigInt(target.y) * powerOfTen(scale);
    return actual === expected ? 0 : (actual > expected ? 1 : -1);
  }

  function decimalString(coefficient, scale) {
    var negative = coefficient < 0n;
    var digits = (negative ? -coefficient : coefficient).toString();
    if (scale > 0) {
      digits = digits.padStart(scale + 1, '0');
      digits = digits.slice(0, -scale) + '.' + digits.slice(-scale);
      digits = digits.replace(/\.?0+$/, '');
    }
    return (negative ? '-' : '') + digits;
  }

  function displayMagnitude(value) {
    return value.coefficient === 0n ? '0' : value.raw.replace(/^[+-]/, '');
  }

  function signedNumber(value) {
    return String(value).replace('-', '−');
  }

  // Intersect y = mx + b with the square, so even very steep lines remain
  // visible and no giant SVG coordinates are required.
  function visibleLine(m, b) {
    var points = [];
    function add(x, y) {
      var epsilon = 1e-9;
      if (!Number.isFinite(x) || !Number.isFinite(y) ||
          x < -5 - epsilon || x > 5 + epsilon || y < -5 - epsilon || y > 5 + epsilon) return;
      x = Math.max(-5, Math.min(5, x));
      y = Math.max(-5, Math.min(5, y));
      if (!points.some(function (point) { return Math.abs(point.x - x) < epsilon && Math.abs(point.y - y) < epsilon; })) {
        points.push({ x: x, y: y });
      }
    }
    add(-5, m * -5 + b);
    add(5, m * 5 + b);
    if (m !== 0) {
      add((-5 - b) / m, -5);
      add((5 - b) / m, 5);
    }
    if (!points.length) return null;
    return [points[0], points[1] || points[0]];
  }

  function makeGrid(svg, clipId) {
    var defs = svgElement('defs');
    var clip = svgElement('clipPath', { id: clipId });
    clip.appendChild(svgElement('rect', { x: plot.left, y: plot.top, width: plot.size, height: plot.size }));
    defs.appendChild(clip);
    svg.appendChild(defs);
    svg.appendChild(svgElement('rect', { x: plot.left, y: plot.top, width: plot.size, height: plot.size, class: 'graph-plot-bg' }));

    for (var i = -5; i <= 5; i += 1) {
      svg.appendChild(svgElement('line', {
        x1: xPixel(i), y1: plot.top, x2: xPixel(i), y2: plot.top + plot.size,
        class: i === 0 ? 'graph-axis' : 'graph-grid-line'
      }));
      svg.appendChild(svgElement('line', {
        x1: plot.left, y1: yPixel(i), x2: plot.left + plot.size, y2: yPixel(i),
        class: i === 0 ? 'graph-axis' : 'graph-grid-line'
      }));
      var xLabel = svgElement('text', { x: xPixel(i), y: 489, 'text-anchor': 'middle', class: 'graph-tick' });
      xLabel.textContent = signedNumber(i);
      svg.appendChild(xLabel);
      var yLabel = svgElement('text', { x: 35, y: yPixel(i) + 5, 'text-anchor': 'end', class: 'graph-tick' });
      yLabel.textContent = signedNumber(i);
      svg.appendChild(yLabel);
    }
    var xAxisLabel = svgElement('text', { x: 505, y: yPixel(0) - 9, class: 'graph-axis-label' });
    xAxisLabel.textContent = 'x';
    svg.appendChild(xAxisLabel);
    var yAxisLabel = svgElement('text', { x: xPixel(0) + 10, y: 17, class: 'graph-axis-label' });
    yAxisLabel.textContent = 'y';
    svg.appendChild(yAxisLabel);
    svg.appendChild(svgElement('rect', { x: plot.left, y: plot.top, width: plot.size, height: plot.size, class: 'graph-plot-border' }));

    var line = svgElement('line', { class: 'graph-player-line', 'clip-path': 'url(#' + clipId + ')' });
    svg.appendChild(line);
    var beacon = svgElement('g', { class: 'graph-beacon', 'aria-hidden': 'true' });
    beacon.appendChild(svgElement('circle', { r: 16, class: 'graph-beacon-outer' }));
    beacon.appendChild(svgElement('circle', { r: 10, class: 'graph-beacon-inner' }));
    beacon.appendChild(svgElement('path', { d: 'M 0 -7 L 1.9 -2.2 L 7 -2 L 3 1.2 L 4.4 6.2 L 0 3.5 L -4.4 6.2 L -3 1.2 L -7 -2 L -1.9 -2.2 Z', class: 'graph-beacon-star' }));
    svg.appendChild(beacon);
    return { line: line, beacon: beacon };
  }

  window.initGraphGame = function (container, onWin) {
    if (!container || typeof container.querySelector !== 'function') {
      throw new TypeError('initGraphGame requires a container element.');
    }

    instanceCount += 1;
    var clipId = 'graph-clip-' + instanceCount;
    var inputPrefix = 'graph-' + instanceCount + '-';
    container.innerHTML =
      '<section class="graph-root" aria-labelledby="' + inputPrefix + 'title">' +
        '<header class="graph-header">' +
          '<div><p class="graph-eyebrow"><span aria-hidden="true">✳</span> THE GRAPHING SNIPER</p>' +
          '<h2 id="' + inputPrefix + 'title">Find your <span>line.</span></h2>' +
          '<p class="graph-intro">A little aim, a little algebra. Send your line through the star!</p></div>' +
          '<div class="graph-header-badge"><span class="graph-badge-star" aria-hidden="true">✦</span><span>COORDINATE<br>QUEST</span></div>' +
        '</header>' +
        '<div class="graph-layout">' +
          '<div class="graph-board">' +
            '<div class="graph-board-top"><span class="graph-board-title"><span class="graph-live-dot"></span> THE COORDINATE PLANE</span><span class="graph-board-range">−5 to 5</span></div>' +
            '<svg class="graph-svg" viewBox="0 0 520 510" role="img" aria-label="Coordinate plane"></svg>' +
            '<div class="graph-legend"><span><i class="graph-legend-line"></i> Your line</span><span><i class="graph-legend-target">✦</i> Target star</span><span class="graph-legend-hint">Each square = 1 unit</span></div>' +
          '</div>' +
          '<div class="graph-side">' +
            '<div class="graph-level-top"><span class="graph-level-label">YOUR MISSION</span><span class="graph-level-count"></span></div>' +
            '<div class="graph-target-card"><div><span class="graph-target-label">HIT THE POINT</span><strong class="graph-coordinates"></strong></div><span class="graph-target-icon" aria-hidden="true">✳</span></div>' +
            '<div class="graph-explainer"><strong>Meet your equation</strong><p><b>y = mx + b</b> &nbsp;·&nbsp; <b>m</b> is the slope (tilt), and <b>b</b> is the y-intercept (where the line crosses the y-axis).</p></div>' +
            '<div class="graph-equation-card"><label for="' + inputPrefix + 'equation">TYPE YOUR EQUATION</label><input id="' + inputPrefix + 'equation" class="graph-equation" type="text" value="y = 0x + 0" maxlength="245" autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="' + inputPrefix + 'equation-help"><small id="' + inputPrefix + 'equation-help" class="graph-equation-help">Try y = 2x + 1, or adjust m and b below.</small></div>' +
            '<div class="graph-inputs">' +
              '<div class="graph-field"><label for="' + inputPrefix + 'slope"><strong>Slope</strong><span>m</span></label><div class="graph-number-control"><button type="button" class="graph-step" data-input="slope" data-step="-1" aria-label="Decrease slope by 1">−</button><input id="' + inputPrefix + 'slope" class="graph-input" type="number" inputmode="decimal" step="any" value="0" aria-describedby="' + inputPrefix + 'slope-help"><button type="button" class="graph-step" data-input="slope" data-step="1" aria-label="Increase slope by 1">+</button></div><small id="' + inputPrefix + 'slope-help">How steep?</small></div>' +
              '<div class="graph-field"><label for="' + inputPrefix + 'intercept"><strong>Y-intercept</strong><span>b</span></label><div class="graph-number-control"><button type="button" class="graph-step" data-input="intercept" data-step="-1" aria-label="Decrease y-intercept by 1">−</button><input id="' + inputPrefix + 'intercept" class="graph-input" type="number" inputmode="decimal" step="any" value="0" aria-describedby="' + inputPrefix + 'intercept-help"><button type="button" class="graph-step" data-input="intercept" data-step="1" aria-label="Increase y-intercept by 1">+</button></div><small id="' + inputPrefix + 'intercept-help">Where it starts</small></div>' +
            '</div>' +
            '<div class="graph-feedback" role="status" aria-live="polite" aria-atomic="true"><span class="graph-feedback-icon" aria-hidden="true">✦</span><div><strong class="graph-feedback-title"></strong><p class="graph-feedback-detail"></p></div></div>' +
            '<div class="graph-actions"><button type="button" class="graph-reset">↺ <span>Reset line</span></button><button type="button" class="graph-next" disabled>Next level <span aria-hidden="true">→</span></button></div>' +
            '<p class="graph-footnote">TIP: You can type decimals and negative numbers, too.</p>' +
          '</div>' +
        '</div>' +
      '</section>';

    var root = container.querySelector('.graph-root');
    var svg = root.querySelector('.graph-svg');
    var drawing = makeGrid(svg, clipId);
    var slopeInput = root.querySelector('#' + inputPrefix + 'slope');
    var interceptInput = root.querySelector('#' + inputPrefix + 'intercept');
    var equation = root.querySelector('.graph-equation');
    var equationHelp = root.querySelector('.graph-equation-help');
    var equationError = null;
    var coordinates = root.querySelector('.graph-coordinates');
    var levelCount = root.querySelector('.graph-level-count');
    var feedback = root.querySelector('.graph-feedback');
    var feedbackTitle = root.querySelector('.graph-feedback-title');
    var feedbackDetail = root.querySelector('.graph-feedback-detail');
    var nextButton = root.querySelector('.graph-next');
    var levelIndex = 0;

    function render() {
      var level = levels[levelIndex];
      var slope = parseDecimal(slopeInput.value);
      var intercept = parseDecimal(interceptInput.value);
      var alreadyWon = reportedWins.has(level.id);
      var newWin = false;
      var coordinateText = '(' + signedNumber(level.x) + ', ' + signedNumber(level.y) + ')';
      coordinates.textContent = coordinateText;
      levelCount.textContent = 'LEVEL ' + (levelIndex + 1) + ' / ' + levels.length;
      drawing.beacon.setAttribute('transform', 'translate(' + xPixel(level.x) + ' ' + yPixel(level.y) + ')');
      feedback.classList.remove('graph-feedback-win', 'graph-feedback-invalid');
      root.classList.remove('graph-is-hit');

      if (equationError || !slope || !intercept) {
        drawing.line.setAttribute('visibility', 'hidden');
        feedback.classList.add('graph-feedback-invalid');
        equation.setAttribute('aria-invalid', equationError && equationError !== 'numbers' ? 'true' : 'false');
        if (equationError === 'incomplete') {
          feedbackTitle.textContent = 'Finish your equation';
          equationHelp.textContent = 'Finish the equation to draw a line, or adjust m and b below.';
        } else if (equationError === 'invalid') {
          feedbackTitle.textContent = 'Check your equation';
          equationHelp.textContent = 'Use a form like y = -0.5x + 2, or adjust m and b below.';
        } else {
          feedbackTitle.textContent = 'Add your numbers';
          equationHelp.textContent = 'Enter both m and b to show the equation.';
        }
        feedbackDetail.textContent = equationError && equationError !== 'numbers' ?
          'Try y = 2x + 1, y = -x, or y = 3.' :
          'Enter finite numbers (up to 120 characters, exponent −100 to 100) for both m and b.';
        svg.setAttribute('aria-label', 'Coordinate plane from negative 5 to 5. Target at ' + coordinateText + '. Enter a valid equation to draw a line.');
      } else {
        equation.setAttribute('aria-invalid', 'false');
        equationHelp.textContent = 'Try y = 2x + 1, or adjust m and b below.';
        var endpoints = visibleLine(slope.number, intercept.number);
        if (endpoints) {
          drawing.line.setAttribute('x1', xPixel(endpoints[0].x));
          drawing.line.setAttribute('y1', yPixel(endpoints[0].y));
          drawing.line.setAttribute('x2', xPixel(endpoints[1].x));
          drawing.line.setAttribute('y2', yPixel(endpoints[1].y));
          drawing.line.setAttribute('visibility', 'visible');
        } else {
          drawing.line.setAttribute('visibility', 'hidden');
        }
        var comparison = compareAtTarget(slope, intercept, level);
        if (comparison === 0) {
          root.classList.add('graph-is-hit');
          feedback.classList.add('graph-feedback-win');
          feedbackTitle.textContent = 'Star reached!';
          feedbackDetail.textContent = 'Exactly right: when x = ' + signedNumber(level.x) + ', y = ' + signedNumber(level.y) + '.';
          if (!alreadyWon) {
            reportedWins.add(level.id);
            alreadyWon = true;
            newWin = true;
          }
        } else {
          feedbackTitle.textContent = 'Keep adjusting!';
          feedbackDetail.textContent = 'At x = ' + signedNumber(level.x) + ', your line is ' + (comparison > 0 ? 'above' : 'below') + ' the target.';
        }
        svg.setAttribute('aria-label', 'Coordinate plane from negative 5 to 5. Target at ' + coordinateText + '. ' + equation.value + '. ' + feedbackDetail.textContent);
      }
      nextButton.disabled = !alreadyWon;
      nextButton.innerHTML = levelIndex === levels.length - 1 ? 'Play again <span aria-hidden="true">↗</span>' : 'Next level <span aria-hidden="true">→</span>';
      if (newWin && typeof onWin === 'function') onWin('graph', level.id);
    }

    function renderFromNumbers() {
      var slope = parseDecimal(slopeInput.value);
      var intercept = parseDecimal(interceptInput.value);
      if (slope && intercept) {
        equationError = null;
        var slopeText = (slope.coefficient < 0n ? '-' : '') + displayMagnitude(slope);
        var interceptSign = intercept.coefficient < 0n ? ' - ' : ' + ';
        equation.value = 'y = ' + slopeText + 'x' + interceptSign + displayMagnitude(intercept);
      } else {
        equationError = 'numbers';
        equation.value = '';
      }
      render();
    }

    equation.addEventListener('input', function () {
      var parsed = parseEquation(equation.value);
      if (parsed.error) {
        equationError = parsed.error;
      } else {
        slopeInput.value = parsed.slope;
        interceptInput.value = parsed.intercept;
        equationError = parseDecimal(slopeInput.value) && parseDecimal(interceptInput.value) ? null : 'invalid';
      }
      render();
    });
    slopeInput.addEventListener('input', renderFromNumbers);
    interceptInput.addEventListener('input', renderFromNumbers);
    root.querySelectorAll('.graph-step').forEach(function (button) {
      button.addEventListener('click', function () {
        var input = button.getAttribute('data-input') === 'slope' ? slopeInput : interceptInput;
        var value = parseDecimal(input.value) || { coefficient: 0n, scale: 0 };
        var next = value.coefficient + BigInt(button.getAttribute('data-step')) * powerOfTen(value.scale);
        var text = decimalString(next, value.scale);
        // Keep the typed value within the same bounds accepted by the inputs.
        if (text.length <= 120 && Number.isFinite(Number(text))) input.value = text;
        renderFromNumbers();
      });
    });
    root.querySelector('.graph-reset').addEventListener('click', function () {
      slopeInput.value = '0';
      interceptInput.value = '0';
      renderFromNumbers();
    });
    nextButton.addEventListener('click', function () {
      if (nextButton.disabled) return;
      levelIndex = (levelIndex + 1) % levels.length;
      slopeInput.value = '0';
      interceptInput.value = '0';
      renderFromNumbers();
    });

    renderFromNumbers();
  };
}());
