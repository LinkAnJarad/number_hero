/* Pythagorean Pour — a touch-friendly right-triangle puzzle and area demo. */
(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var VIEW_WIDTH = 720;
  var VIEW_HEIGHT = 520;
  var VIEW_PADDING = 58;
  var MIN_LEG = 1.5;
  var MAX_LEG = 10;
  var SCORE_KEY = 'number-hero-pythagorean-score-v1';
  var instanceCount = 0;

  function svgElement(name, attributes) {
    var element = document.createElementNS(SVG_NS, name);
    Object.keys(attributes || {}).forEach(function (key) {
      element.setAttribute(key, String(attributes[key]));
    });
    return element;
  }

  function addTitle(element, text) {
    var title = svgElement('title');
    title.textContent = text;
    element.appendChild(title);
  }

  function addSvgText(parent, x, y, text, className, fontSize) {
    var element = svgElement('text', {
      x: x,
      y: y,
      class: className || '',
      'text-anchor': 'middle',
      'dominant-baseline': 'middle'
    });
    if (fontSize) element.setAttribute('font-size', String(fontSize));
    element.textContent = text;
    parent.appendChild(element);
    return element;
  }

  function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
  }

  function roundTenth(value) {
    return Math.round(value * 10) / 10;
  }

  function formatLength(value) {
    var rounded = Number(value.toFixed(2));
    return String(rounded);
  }

  function formatArea(value) {
    return (Math.abs(value) < 0.005 ? 0 : value).toFixed(2);
  }

  function randomTenth() {
    return (25 + Math.floor(Math.random() * 70)) / 10;
  }

  function toleranceFor(answer) {
    var onePercent = Math.ceil(Math.abs(answer)) / 100;
    return Math.max(0.05, onePercent);
  }

  function makeProblem(previous) {
    var sides = ['a', 'b', 'c'];
    for (var attempt = 0; attempt < 160; attempt += 1) {
      var missingSide = sides[Math.floor(Math.random() * sides.length)];
      var firstLeg = randomTenth();
      var secondLeg = randomTenth();
      var a;
      var b;
      var c;

      if (missingSide === 'c') {
        a = firstLeg;
        b = secondLeg;
        c = Math.sqrt(a * a + b * b);
      } else if (missingSide === 'a') {
        b = secondLeg;
        c = roundTenth(Math.sqrt(firstLeg * firstLeg + b * b));
        if (c <= b + 0.5) continue;
        a = Math.sqrt(c * c - b * b);
      } else {
        a = firstLeg;
        c = roundTenth(Math.sqrt(a * a + secondLeg * secondLeg));
        if (c <= a + 0.5) continue;
        b = Math.sqrt(c * c - a * a);
      }

      if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c) ||
          a < MIN_LEG || b < MIN_LEG || a > MAX_LEG || b > MAX_LEG || c <= Math.max(a, b)) continue;

      var key = missingSide + ':' + formatLength(a) + ':' + formatLength(b) + ':' + formatLength(c);
      if (previous && key === previous.key) continue;
      return {
        missingSide: missingSide,
        a: a,
        b: b,
        c: c,
        angle: Math.floor(Math.random() * 72) * 5 - 180,
        key: key
      };
    }

    // Bounded fallback: still a valid, fresh 3–4–5 triangle.
    return { missingSide: 'c', a: 3, b: 4, c: 5, angle: 0, key: 'c:3:4:5' };
  }

  function readSavedScore() {
    var score = { solved: 0, streak: 0, bestStreak: 0 };
    try {
      var saved = JSON.parse(window.localStorage.getItem(SCORE_KEY) || '{}');
      if (saved && typeof saved === 'object') {
        if (Number.isSafeInteger(saved.solved) && saved.solved >= 0) score.solved = saved.solved;
        if (Number.isSafeInteger(saved.streak) && saved.streak >= 0) score.streak = saved.streak;
        if (Number.isSafeInteger(saved.bestStreak) && saved.bestStreak >= 0) score.bestStreak = saved.bestStreak;
      }
    } catch (_) { /* Local storage is optional. */ }
    score.bestStreak = Math.max(score.bestStreak, score.streak);
    return score;
  }

  window.initPythagoreanGame = function (container, onWin) {
    if (!container || typeof container.querySelector !== 'function') {
      throw new TypeError('initPythagoreanGame requires a container element.');
    }
    if (typeof container._pythagoreanGameDestroy === 'function') container._pythagoreanGameDestroy();

    instanceCount += 1;
    var id = 'pyth-' + instanceCount + '-';
    var sessionId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);

    container.innerHTML =
      '<section class="pyth-root" aria-labelledby="' + id + 'title">' +
        '<header class="pyth-header"><div>' +
          '<p class="pyth-eyebrow"><span aria-hidden="true">✳</span> THE SQUARE-SIDE ADVENTURE</p>' +
          '<h2 id="' + id + 'title">Pythagorean <span>pour lab.</span></h2>' +
          '<p class="pyth-intro">Find the missing side of a right triangle, then watch its three squares tell the story.</p>' +
        '</div><div class="pyth-header-badge"><span aria-hidden="true">a²+b²</span><b>= c²</b></div></header>' +
        '<div class="pyth-layout">' +
          '<section class="pyth-board" aria-label="Interactive right triangle and side squares">' +
            '<div class="pyth-board-top"><strong><i aria-hidden="true"></i> LIVE TRIANGLE</strong><span>DRAG A HANDLE TO RESIZE</span></div>' +
            '<div class="pyth-svg-frame"><svg class="pyth-svg" viewBox="0 0 720 520" role="group" aria-label="Right triangle with a square on each side. Drag either circular handle to resize a leg."></svg></div>' +
            '<div class="pyth-square-legend" aria-label="Square colors"><span><i class="pyth-legend-a" aria-hidden="true"></i> a²</span><span><i class="pyth-legend-b" aria-hidden="true"></i> b²</span><span><i class="pyth-legend-c" aria-hidden="true"></i> c²</span></div>' +
            '<div class="pyth-leg-controls" aria-label="Resize triangle legs with sliders">' +
              '<label class="pyth-leg-control" for="' + id + 'leg-a"><span><b>Leg a</b><output class="pyth-leg-output-a" for="' + id + 'leg-a"></output></span><input id="' + id + 'leg-a" class="pyth-leg-slider" data-leg-slider="a" type="range" min="1.5" max="10" step="0.1" value="5" aria-label="Resize leg a; the triangle and its squares update live"></label>' +
              '<label class="pyth-leg-control" for="' + id + 'leg-b"><span><b>Leg b</b><output class="pyth-leg-output-b" for="' + id + 'leg-b"></output></span><input id="' + id + 'leg-b" class="pyth-leg-slider" data-leg-slider="b" type="range" min="1.5" max="10" step="0.1" value="4" aria-label="Resize leg b; the triangle and its squares update live"></label>' +
            '</div>' +
            '<div class="pyth-rotate-row"><span class="pyth-rotate-label">TURN THE TRIANGLE</span><button class="pyth-rotate-step" type="button" data-rotate="-45" aria-label="Rotate triangle 45 degrees counterclockwise">↺ 45°</button><input class="pyth-rotate-slider" type="range" min="-180" max="175" step="5" value="0" aria-label="Rotate the triangle to any angle"><output class="pyth-rotation-output"></output><button class="pyth-rotate-step" type="button" data-rotate="45" aria-label="Rotate triangle 45 degrees clockwise">45° ↻</button></div>' +
            '<p class="pyth-board-hint">The corner stays square. The side lengths and all three square areas change together.</p>' +
          '</section>' +
          '<aside class="pyth-quiz" aria-label="Solve the missing side">' +
            '<div class="pyth-round-top"><div><p class="pyth-kicker">YOUR NEXT CHALLENGE</p><h3>Find the missing side</h3></div><span class="pyth-round-count"></span></div>' +
            '<div class="pyth-scoreboard" aria-label="Pythagorean game score">' +
              '<div><strong class="pyth-score-solved">0</strong><small>SOLVED</small></div>' +
              '<div><strong class="pyth-score-streak">0</strong><small>STREAK</small></div>' +
              '<div><strong class="pyth-score-best">0</strong><small>BEST STREAK</small></div>' +
            '</div>' +
            '<div class="pyth-question-card">' +
              '<div class="pyth-missing-banner"><span>FIND SIDE</span><strong class="pyth-missing-letter">c</strong><span>✳</span></div>' +
              '<p class="pyth-question-copy">Use the two side clues and the right angle.</p>' +
              '<div class="pyth-side-values">' +
                '<div class="pyth-side-tile" data-side="a"><span>a · LEG</span><strong class="pyth-side-a"></strong></div>' +
                '<div class="pyth-side-tile" data-side="b"><span>b · LEG</span><strong class="pyth-side-b"></strong></div>' +
                '<div class="pyth-side-tile" data-side="c"><span>c · HYPOTENUSE</span><strong class="pyth-side-c"></strong></div>' +
              '</div>' +
              '<p class="pyth-number-equation"></p>' +
              '<p class="pyth-formula-hint"><b>a² + b² = c²</b> <span>· the longest side is c</span></p>' +
            '</div>' +
            '<form class="pyth-answer-form" novalidate>' +
              '<label for="' + id + 'answer">YOUR ANSWER <span>(UNITS)</span></label>' +
              '<div class="pyth-answer-row"><input id="' + id + 'answer" class="pyth-answer-input" type="text" inputmode="decimal" maxlength="24" autocomplete="off" placeholder="Type a number" aria-describedby="' + id + 'tolerance ' + id + 'feedback"><button class="pyth-check-button" type="submit">CHECK IT <span aria-hidden="true">↗</span></button></div>' +
              '<small id="' + id + 'tolerance" class="pyth-tolerance"></small>' +
            '</form>' +
            '<div id="' + id + 'feedback" class="pyth-feedback" role="status" aria-live="polite" aria-atomic="true"></div>' +
            '<button class="pyth-skip-button" type="button">NEW TRIANGLE <span aria-hidden="true">↗</span></button>' +
          '</aside>' +
        '</div>' +
        '<section class="pyth-flow-meter" hidden aria-label="Area conservation during the pour" aria-live="off">' +
          '<div class="pyth-flow-heading"><div><p class="pyth-kicker">THE PAYOFF / AREA ACCOUNTING</p><h3>Nothing disappears — it just moves.</h3></div><span class="pyth-flow-badge">TOTAL STAYS THE SAME ✳</span></div>' +
          '<p class="pyth-flow-equation">a² + b² = c² <span>· the two small-square areas fill the big square</span></p>' +
          '<div class="pyth-flow-stats"><div><span>a² LEFT</span><strong class="pyth-area-a"></strong></div><div><span>b² LEFT</span><strong class="pyth-area-b"></strong></div><div><span>c² FILLED</span><strong class="pyth-area-c"></strong></div><div class="pyth-area-total"><span>TOTAL AREA</span><strong class="pyth-area-sum"></strong></div></div>' +
        '</section>' +
      '</section>';

    var root = container.querySelector('.pyth-root');
    function find(selector) { return root.querySelector(selector); }
    var svg = find('.pyth-svg');
    var answerForm = find('.pyth-answer-form');
    var answerInput = find('.pyth-answer-input');
    var checkButton = find('.pyth-check-button');
    var feedback = find('.pyth-feedback');
    var toleranceHelp = find('.pyth-tolerance');
    var skipButton = find('.pyth-skip-button');
    var flowMeter = find('.pyth-flow-meter');
    var areaAOutput = find('.pyth-area-a');
    var areaBOutput = find('.pyth-area-b');
    var areaCOutput = find('.pyth-area-c');
    var areaSumOutput = find('.pyth-area-sum');
    var rotationSlider = find('.pyth-rotate-slider');
    var rotationOutput = find('.pyth-rotation-output');
    var sliderA = find('[data-leg-slider="a"]');
    var sliderB = find('[data-leg-slider="b"]');
    var score = readSavedScore();
    var problem = makeProblem(null);
    var roundIndex = 1;
    var angle = problem.angle;
    var pourProgress = null;
    var pouring = false;
    var animationFrame = null;
    var nextTimer = null;
    var animationStart = null;
    var dragPointer = null;
    var lastTransform = null;
    var destroyed = false;
    var resizeObserver = null;
    var resizeHandler = null;

    function saveScore() {
      try { window.localStorage.setItem(SCORE_KEY, JSON.stringify(score)); } catch (_) { /* Saving is optional. */ }
    }

    function renderScore() {
      find('.pyth-score-solved').textContent = String(score.solved);
      find('.pyth-score-streak').textContent = String(score.streak);
      find('.pyth-score-best').textContent = String(score.bestStreak);
    }

    function setFeedback(message, kind) {
      feedback.textContent = message;
      feedback.classList.remove('is-success', 'is-error', 'is-info');
      if (kind) feedback.classList.add('is-' + kind);
    }

    function sideValue(side) {
      return side === problem.missingSide ? '?' : formatLength(problem[side]);
    }

    function renderQuestion() {
      find('.pyth-round-count').textContent = 'TRIANGLE ' + String(roundIndex).padStart(2, '0');
      find('.pyth-missing-letter').textContent = problem.missingSide;
      find('.pyth-question-copy').textContent = 'Solve for ' + problem.missingSide + '. Drag a leg to explore—your clues follow the shape.';
      find('.pyth-side-a').textContent = sideValue('a');
      find('.pyth-side-b').textContent = sideValue('b');
      find('.pyth-side-c').textContent = sideValue('c');
      root.querySelectorAll('.pyth-side-tile').forEach(function (tile) {
        tile.classList.toggle('is-missing', tile.getAttribute('data-side') === problem.missingSide);
      });
      find('.pyth-number-equation').textContent = sideValue('a') + '² + ' + sideValue('b') + '² = ' + sideValue('c') + '²';
      var tolerance = toleranceFor(problem[problem.missingSide]);
      toleranceHelp.textContent = 'Decimals are welcome — within ±' + formatLength(tolerance) + ' counts.';
      sliderA.value = String(problem.a);
      sliderB.value = String(problem.b);
      sliderA.closest('.pyth-leg-control').classList.toggle('is-hidden', problem.missingSide === 'a');
      sliderB.closest('.pyth-leg-control').classList.toggle('is-hidden', problem.missingSide === 'b');
      find('.pyth-leg-output-a').textContent = problem.missingSide === 'a' ? 'hidden' : formatLength(problem.a);
      find('.pyth-leg-output-b').textContent = problem.missingSide === 'b' ? 'hidden' : formatLength(problem.b);
      rotationSlider.value = String(clamp(angle, -180, 175));
      rotationOutput.textContent = Math.round(angle) + '°';
    }

    function dot(left, right) {
      return left.x * right.x + left.y * right.y;
    }

    function add(left, right) {
      return { x: left.x + right.x, y: left.y + right.y };
    }

    function scalePoint(point, amount) {
      return { x: point.x * amount, y: point.y * amount };
    }

    function distance(left, right) {
      var dx = right.x - left.x;
      var dy = right.y - left.y;
      return Math.sqrt(dx * dx + dy * dy);
    }

    function makeGeometry() {
      var radians = angle * Math.PI / 180;
      var axisA = { x: Math.cos(radians), y: Math.sin(radians) };
      var axisB = { x: -Math.sin(radians), y: Math.cos(radians) };
      var origin = { x: 0, y: 0 };
      var vertexA = scalePoint(axisA, problem.a);
      var vertexB = scalePoint(axisB, problem.b);
      var signedArea = vertexA.x * vertexB.y - vertexA.y * vertexB.x;
      var orientation = signedArea >= 0 ? 1 : -1;
      var segments = [
        { name: 'a', start: origin, end: vertexA, length: problem.a },
        { name: 'b', start: vertexB, end: origin, length: problem.b },
        { name: 'c', start: vertexA, end: vertexB, length: problem.c }
      ];
      var allPoints = [origin, vertexA, vertexB];
      var squares = segments.map(function (segment) {
        var dx = segment.end.x - segment.start.x;
        var dy = segment.end.y - segment.start.y;
        var length = Math.sqrt(dx * dx + dy * dy) || segment.length;
        var normal = orientation > 0
          ? { x: dy / length, y: -dx / length }
          : { x: -dy / length, y: dx / length };
        var outward = scalePoint(normal, segment.length);
        var points = [
          segment.start,
          segment.end,
          add(segment.end, outward),
          add(segment.start, outward)
        ];
        points.forEach(function (point) { allPoints.push(point); });
        return {
          name: segment.name,
          sideLength: segment.length,
          points: points,
          normal: normal,
          center: {
            x: (points[0].x + points[1].x + points[2].x + points[3].x) / 4,
            y: (points[0].y + points[1].y + points[2].y + points[3].y) / 4
          }
        };
      });

      var minX = Math.min.apply(null, allPoints.map(function (point) { return point.x; }));
      var maxX = Math.max.apply(null, allPoints.map(function (point) { return point.x; }));
      var minY = Math.min.apply(null, allPoints.map(function (point) { return point.y; }));
      var maxY = Math.max.apply(null, allPoints.map(function (point) { return point.y; }));
      var boundsWidth = Math.max(1, maxX - minX);
      var boundsHeight = Math.max(1, maxY - minY);
      var drawingWidth = VIEW_WIDTH - VIEW_PADDING * 2;
      var drawingHeight = VIEW_HEIGHT - VIEW_PADDING * 2;
      var mapScale = Math.min(drawingWidth / boundsWidth, drawingHeight / boundsHeight);
      var offsetX = (VIEW_WIDTH - boundsWidth * mapScale) / 2;
      var offsetY = (VIEW_HEIGHT - boundsHeight * mapScale) / 2;

      function mapPoint(point) {
        return {
          x: (point.x - minX) * mapScale + offsetX,
          y: (point.y - minY) * mapScale + offsetY
        };
      }

      return {
        origin: origin,
        vertexA: vertexA,
        vertexB: vertexB,
        axisA: axisA,
        axisB: axisB,
        squares: squares,
        mapScale: mapScale,
        minX: minX,
        minY: minY,
        offsetX: offsetX,
        offsetY: offsetY,
        mapPoint: mapPoint
      };
    }

    function pointsAttribute(points, geometry) {
      return points.map(function (point) {
        var mapped = geometry.mapPoint(point);
        return mapped.x.toFixed(2) + ',' + mapped.y.toFixed(2);
      }).join(' ');
    }

    function fluidPoints(square, fraction, isReceiver) {
      var amount = clamp(fraction, 0, 1);
      var start = square.points[0];
      var end = square.points[1];
      var baseLength = distance(start, end);
      if (amount <= 0.0001) return [];
      if (amount >= 0.9999) return square.points;
      if (isReceiver) {
        var fillDistance = baseLength * amount;
        var front = scalePoint(square.normal, fillDistance);
        return [start, end, add(end, front), add(start, front)];
      }
      var drainedDistance = baseLength * (1 - amount);
      var drainOffset = scalePoint(square.normal, drainedDistance);
      var outsideOffset = scalePoint(square.normal, baseLength);
      return [
        add(start, drainOffset),
        add(end, drainOffset),
        add(end, outsideOffset),
        add(start, outsideOffset)
      ];
    }

    function addHandle(geometry, side, point, value) {
      var mapped = geometry.mapPoint(point);
      var cssScale = (svg.getBoundingClientRect().width || VIEW_WIDTH) / VIEW_WIDTH;
      var hitRadius = 22 / Math.max(cssScale, 0.1);
      var ringRadius = 12 / Math.max(cssScale, 0.1);
      var dotRadius = 4.5 / Math.max(cssScale, 0.1);
      var lengthLabel = side === problem.missingSide ? 'missing length' : formatLength(value) + ' units';
      var handle = svgElement('g', {
        class: 'pyth-handle',
        'data-handle': side,
        role: 'button',
        tabindex: '0',
        'aria-label': 'Leg ' + side + ', ' + lengthLabel + '. Drag or use arrow keys to resize.'
      });
      handle.appendChild(svgElement('circle', { cx: mapped.x, cy: mapped.y, r: hitRadius, class: 'pyth-handle-hit' }));
      handle.appendChild(svgElement('circle', { cx: mapped.x, cy: mapped.y, r: ringRadius, class: 'pyth-handle-ring' }));
      handle.appendChild(svgElement('circle', { cx: mapped.x, cy: mapped.y, r: dotRadius, class: 'pyth-handle-dot' }));
      addTitle(handle, 'Drag to resize leg ' + side + '.');
      svg.appendChild(handle);
    }

    function renderScene(progress) {
      if (destroyed) return;
      var focusedHandle = null;
      var active = document.activeElement;
      if (active && svg.contains(active) && active.getAttribute('data-handle')) {
        focusedHandle = active.getAttribute('data-handle');
      }
      svg.textContent = '';
      var geometry = makeGeometry();
      lastTransform = geometry;
      var isPouring = progress !== null && progress !== undefined;
      geometry.squares.forEach(function (square) {
        var base = svgElement('polygon', {
          points: pointsAttribute(square.points, geometry),
          class: 'pyth-square pyth-square-' + square.name + (isPouring ? ' is-flowing' : '')
        });
        addTitle(base, 'Square on side ' + square.name + '. Its area changes with the side length.');
        svg.appendChild(base);

        if (isPouring) {
          var fraction = square.name === 'c' ? progress : 1 - progress;
          var waterPoints = fluidPoints(square, fraction, square.name === 'c');
          if (waterPoints.length) {
            svg.appendChild(svgElement('polygon', {
              points: pointsAttribute(waterPoints, geometry),
              class: 'pyth-water pyth-water-' + square.name
            }));
          }
        }
      });

      var trianglePoints = [geometry.origin, geometry.vertexA, geometry.vertexB];
      var triangle = svgElement('polygon', {
        points: pointsAttribute(trianglePoints, geometry),
        class: 'pyth-triangle'
      });
      addTitle(triangle, 'Right triangle. Side a is ' + sideValue('a') + ', side b is ' + sideValue('b') + ', and hypotenuse c is ' + sideValue('c') + '.');
      svg.appendChild(triangle);

      var mappedOrigin = geometry.mapPoint(geometry.origin);
      var markerPixels = Math.max(11, Math.min(19, Math.min(problem.a, problem.b) * geometry.mapScale * 0.22));
      var markerLength = markerPixels / geometry.mapScale;
      var markerPoints = [
        geometry.origin,
        add(geometry.origin, scalePoint(geometry.axisA, markerLength)),
        add(add(geometry.origin, scalePoint(geometry.axisA, markerLength)), scalePoint(geometry.axisB, markerLength)),
        add(geometry.origin, scalePoint(geometry.axisB, markerLength))
      ];
      svg.appendChild(svgElement('polyline', {
        points: pointsAttribute(markerPoints, geometry),
        class: 'pyth-right-angle'
      }));
      var angleLabelPoint = add(
        add(geometry.origin, scalePoint(geometry.axisA, markerLength * 1.65)),
        scalePoint(geometry.axisB, markerLength * 1.65)
      );
      var mappedAngleLabel = geometry.mapPoint(angleLabelPoint);
      if (!isPouring) addSvgText(svg, mappedAngleLabel.x, mappedAngleLabel.y, '90°', 'pyth-angle-label', 11);

      if (!isPouring) {
        geometry.squares.forEach(function (square) {
          var center = geometry.mapPoint(square.center);
          var labelSize = clamp(square.sideLength * geometry.mapScale * 0.2, 11, 18);
          addSvgText(svg, center.x, center.y, square.name + '²', 'pyth-square-label pyth-square-label-' + square.name, labelSize);
        });
      }

      addHandle(geometry, 'a', geometry.vertexA, problem.a);
      addHandle(geometry, 'b', geometry.vertexB, problem.b);
      svg.setAttribute('aria-label', 'Right triangle at ' + Math.round(angle) + ' degrees. Side a is ' + sideValue('a') + ', side b is ' + sideValue('b') + ', and side c is ' + sideValue('c') + '. Each side has a square. Drag either handle or use the leg sliders to resize.');
      root.classList.toggle('is-pouring', isPouring);
      if (focusedHandle) {
        var nextHandle = svg.querySelector('[data-handle="' + focusedHandle + '"]');
        if (nextHandle) nextHandle.focus({ preventScroll: true });
      }
      if (!isPouring && mappedOrigin) {
        svg.dataset.rightAngle = '90';
      }
    }

    function setLeg(side, value, announce) {
      if (pouring || !Number.isFinite(value)) return;
      var next = roundTenth(clamp(value, MIN_LEG, MAX_LEG));
      if (Math.abs(problem[side] - next) < 0.0001) return;
      problem[side] = next;
      problem.c = Math.sqrt(problem.a * problem.a + problem.b * problem.b);
      problem.key = problem.missingSide + ':' + formatLength(problem.a) + ':' + formatLength(problem.b) + ':' + formatLength(problem.c);
      answerInput.value = '';
      answerInput.setAttribute('aria-invalid', 'false');
      renderQuestion();
      renderScene(null);
      if (announce) setFeedback('Triangle resized. The side clues changed with it—solve the new shape.', 'info');
    }

    function updateAreaMeter(progress) {
      var areaA = problem.a * problem.a;
      var areaB = problem.b * problem.b;
      var areaC = problem.c * problem.c;
      var smallA = areaA * (1 - progress);
      var smallB = areaB * (1 - progress);
      var bigC = areaC * progress;
      areaAOutput.textContent = formatArea(smallA);
      areaBOutput.textContent = formatArea(smallB);
      areaCOutput.textContent = formatArea(bigC);
      areaSumOutput.textContent = formatArea(smallA + smallB + bigC) + ' square units';
    }

    function nextProblem(message) {
      if (nextTimer !== null) window.clearTimeout(nextTimer);
      nextTimer = null;
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame);
      animationFrame = null;
      pouring = false;
      pourProgress = null;
      animationStart = null;
      root.classList.remove('is-pouring');
      flowMeter.hidden = true;
      problem = makeProblem(problem);
      angle = problem.angle;
      roundIndex += 1;
      answerInput.disabled = false;
      checkButton.disabled = false;
      skipButton.disabled = false;
      answerInput.value = '';
      answerInput.setAttribute('aria-invalid', 'false');
      sliderA.disabled = false;
      sliderB.disabled = false;
      renderQuestion();
      renderScore();
      renderScene(null);
      setFeedback(message || 'Fresh triangle! Use the side clues to get started.', 'info');
    }

    function animatePour(timestamp) {
      animationFrame = null;
      if (!pouring || destroyed) return;
      if (animationStart === null) animationStart = timestamp;
      var duration = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 420 : 2500;
      var rawProgress = clamp((timestamp - animationStart) / duration, 0, 1);
      var easedProgress = rawProgress * rawProgress * (3 - 2 * rawProgress);
      pourProgress = easedProgress;
      renderScene(pourProgress);
      updateAreaMeter(pourProgress);
      if (rawProgress < 1) {
        animationFrame = window.requestAnimationFrame(animatePour);
        return;
      }

      pourProgress = 1;
      renderScene(1);
      updateAreaMeter(1);
      setFeedback('Pour complete! The two leg-square areas now fill the hypotenuse square—same total area.', 'success');
      nextTimer = window.setTimeout(function () {
        nextTimer = null;
        nextProblem('New triangle! Solve the next missing side.');
      }, 900);
    }

    function startPour() {
      if (pouring) return;
      pouring = true;
      pourProgress = 0;
      animationStart = null;
      answerInput.disabled = true;
      checkButton.disabled = true;
      skipButton.disabled = true;
      sliderA.disabled = true;
      sliderB.disabled = true;
      flowMeter.hidden = false;
      updateAreaMeter(0);
      setFeedback('Correct! Watch the two smaller squares drain into the big one.', 'success');
      renderScene(0);
      animationFrame = window.requestAnimationFrame(animatePour);
    }

    function parseAnswer(value) {
      var raw = value.trim();
      if (!raw || raw.length > 24 || !/^\+?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(raw)) return null;
      var parsed = Number(raw.replace(',', '.'));
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    }

    answerInput.addEventListener('input', function () {
      answerInput.setAttribute('aria-invalid', 'false');
    });

    answerForm.addEventListener('submit', function (event) {
      event.preventDefault();
      if (pouring) return;
      var answer = parseAnswer(answerInput.value);
      if (answer === null) {
        answerInput.setAttribute('aria-invalid', 'true');
        setFeedback('Type a positive number, like 5.4, then check it again.', 'error');
        answerInput.focus();
        return;
      }
      var correctAnswer = problem[problem.missingSide];
      var tolerance = toleranceFor(correctAnswer);
      if (Math.abs(answer - correctAnswer) <= tolerance) {
        answerInput.setAttribute('aria-invalid', 'false');
        score.solved += 1;
        score.streak += 1;
        score.bestStreak = Math.max(score.bestStreak, score.streak);
        saveScore();
        renderScore();
        if (typeof onWin === 'function') onWin('pythagorean', 'pythagorean-' + sessionId + '-' + roundIndex);
        startPour();
        return;
      }

      score.streak = 0;
      saveScore();
      renderScore();
      answerInput.setAttribute('aria-invalid', 'true');
      var direction = answer < correctAnswer ? 'a little too small' : 'a little too big';
      var closeness = Math.abs(answer - correctAnswer) <= tolerance * 3
        ? ' You are close—try one more decimal place.'
        : ' Check the squares of the two known sides.';
      setFeedback('Not quite—your answer is ' + direction + '.' + closeness, 'error');
      answerInput.focus();
      answerInput.select();
    });

    [sliderA, sliderB].forEach(function (slider) {
      slider.addEventListener('input', function () {
        setLeg(slider.getAttribute('data-leg-slider'), Number(slider.value), true);
      });
    });

    rotationSlider.addEventListener('input', function () {
      if (pouring) {
        angle = Number(rotationSlider.value);
        rotationOutput.textContent = Math.round(angle) + '°';
        renderScene(pourProgress);
        return;
      }
      angle = Number(rotationSlider.value);
      rotationOutput.textContent = Math.round(angle) + '°';
      renderScene(null);
    });

    root.addEventListener('click', function (event) {
      var rotateButton = event.target.closest('[data-rotate]');
      if (rotateButton && !rotateButton.disabled) {
        angle += Number(rotateButton.getAttribute('data-rotate'));
        if (angle > 175) angle -= 360;
        if (angle < -180) angle += 360;
        angle = Math.round(angle / 5) * 5;
        rotationSlider.value = String(angle);
        rotationOutput.textContent = Math.round(angle) + '°';
        renderScene(pouring ? pourProgress : null);
        return;
      }
      if (event.target.closest('.pyth-skip-button') && !pouring) {
        nextProblem('New triangle! Solve the next missing side.');
      }
    });

    svg.addEventListener('pointerdown', function (event) {
      var handle = event.target.closest('[data-handle]');
      if (!handle || pouring) return;
      var side = handle.getAttribute('data-handle');
      dragPointer = { side: side, pointerId: event.pointerId };
      if (typeof svg.setPointerCapture === 'function') svg.setPointerCapture(event.pointerId);
      event.preventDefault();
    });

    svg.addEventListener('pointermove', function (event) {
      if (!dragPointer || dragPointer.pointerId !== event.pointerId || pouring) return;
      var transform = lastTransform;
      var matrix = svg.getScreenCTM && svg.getScreenCTM();
      if (!transform || !matrix || typeof svg.createSVGPoint !== 'function') return;
      var point = svg.createSVGPoint();
      point.x = event.clientX;
      point.y = event.clientY;
      var viewPoint = point.matrixTransform(matrix.inverse());
      var world = {
        x: (viewPoint.x - transform.offsetX) / transform.mapScale + transform.minX,
        y: (viewPoint.y - transform.offsetY) / transform.mapScale + transform.minY
      };
      var axis = dragPointer.side === 'a' ? transform.axisA : transform.axisB;
      setLeg(dragPointer.side, dot(world, axis), false);
    });

    function endDrag(event) {
      if (!dragPointer || (event && dragPointer.pointerId !== event.pointerId)) return;
      if (event && typeof svg.releasePointerCapture === 'function' && svg.hasPointerCapture && svg.hasPointerCapture(event.pointerId)) {
        svg.releasePointerCapture(event.pointerId);
      }
      dragPointer = null;
    }
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);
    svg.addEventListener('lostpointercapture', function () { dragPointer = null; });

    svg.addEventListener('keydown', function (event) {
      var handle = event.target.closest('[data-handle]');
      if (!handle || pouring) return;
      var delta = (event.key === 'ArrowRight' || event.key === 'ArrowUp') ? 0.1 :
        ((event.key === 'ArrowLeft' || event.key === 'ArrowDown') ? -0.1 : 0);
      if (!delta) return;
      event.preventDefault();
      var side = handle.getAttribute('data-handle');
      setLeg(side, problem[side] + delta, true);
    });

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(function () {
        if (!destroyed) renderScene(pouring ? pourProgress : null);
      });
      resizeObserver.observe(svg);
    } else {
      resizeHandler = function () {
        if (!destroyed) renderScene(pouring ? pourProgress : null);
      };
      window.addEventListener('resize', resizeHandler);
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame);
      if (nextTimer !== null) window.clearTimeout(nextTimer);
      if (resizeObserver) resizeObserver.disconnect();
      else if (resizeHandler) window.removeEventListener('resize', resizeHandler);
      if (container._pythagoreanGameDestroy === destroy) delete container._pythagoreanGameDestroy;
    }

    container._pythagoreanGameDestroy = destroy;
    renderScore();
    renderQuestion();
    renderScene(null);
    setFeedback('Look at the side clues, then solve for ' + problem.missingSide + '.', 'info');
    return { destroy: destroy };
  };
}());
