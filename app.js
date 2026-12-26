(() => {
  'use strict';

  const storageKey = 'number-hero-solved-v1';
  const solved = new Set();
  function mergeProgress(raw) {
    try {
      const saved = JSON.parse(raw || '[]');
      if (Array.isArray(saved)) saved.forEach(value => { if (typeof value === 'string') solved.add(value); });
    } catch (_) { /* Ignore malformed saved progress. */ }
  }
  try { mergeProgress(localStorage.getItem(storageKey)); } catch (_) { /* Storage is optional. */ }

  const score = document.getElementById('total-score');
  function updateScore() {
    if (!score) return;
    score.textContent = String(solved.size).padStart(2, '0');
    score.parentElement.parentElement.setAttribute('aria-label', `${solved.size} challenges solved`);
  }
  function recordWin(game, level) {
    // Merge first so a game opened in another tab does not overwrite its progress.
    try { mergeProgress(localStorage.getItem(storageKey)); } catch (_) { /* Storage is optional. */ }
    solved.add(`${game}:${level}`);
    updateScore();
    try { localStorage.setItem(storageKey, JSON.stringify([...solved])); } catch (_) { /* Optional progress saving. */ }
  }
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('storage', event => {
      if (event.key === storageKey) { mergeProgress(event.newValue); updateScore(); }
    });
  }
  updateScore();

  function initFactory(container, onWin) {
    const machines = [
      { id: 'add', label: '+5', name: 'ADD FIVE', description: 'Add 5', run: n => n + 5 },
      { id: 'double', label: '×2', name: 'DOUBLE', description: 'Multiply by 2', run: n => n * 2 },
      { id: 'square', label: 'x²', name: 'SQUARE', description: 'Square the number', run: n => n * n },
      { id: 'divide', label: '÷3', name: 'DIVIDE', description: 'Divide by 3', run: n => n / 3 },
      { id: 'modulo', label: '%4', name: 'REMAINDER', description: 'Find the remainder after dividing by 4', run: n => n % 4 },
      { id: 'split', label: 'IF', name: 'EVEN?', description: 'If even, double; otherwise, add 5', run: n => n % 2 === 0 ? n * 2 : n + 5 }
    ];
    const randomItem = items => items[Math.floor(Math.random() * items.length)];
    const randomStart = () => 2 + Math.floor(Math.random() * 14);

    // Generate a solution first, so every challenge is solvable with its available machines.
    function generateLevel(previous) {
      for (let attempt = 0; attempt < 128; attempt += 1) {
        const start = randomStart();
        const slots = Math.random() < 0.5 ? 2 : 3;
        const mustUse = Math.random() < 0.25 ? 'split' : null;
        const available = machines.filter(machine => machine.id !== 'split' || mustUse);
        const solution = [];
        let value = start;
        for (let step = 0; step < slots; step += 1) {
          const needsSplitter = mustUse && step === slots - 1 && !solution.some(machine => machine.id === 'split');
          const choices = available.filter(machine => {
            if (needsSplitter && machine.id !== 'split') return false;
            if (machine.id === 'divide' && value % 3 !== 0) return false;
            const next = machine.run(value);
            return Number.isInteger(next) && next >= 0 && next <= 144 && next !== value;
          });
          if (!choices.length) break;
          const machine = randomItem(choices);
          solution.push(machine);
          value = machine.run(value);
        }
        const oneMove = available.some(machine => (!mustUse || machine.id === mustUse) && machine.run(start) === value);
        const repeated = previous && previous.start === start && previous.target === value && previous.slots === slots && previous.mustUse === mustUse;
        if (solution.length === slots && value > 0 && value !== start && !oneMove && !repeated) {
          return { start, target: value, slots, mustUse, solution };
        }
      }
      // A bounded fallback still produces a fresh, two-machine puzzle.
      let start = randomStart();
      if (previous && previous.start === start && previous.target === (start + 5) * 2 && previous.slots === 2 && !previous.mustUse) {
        start = start === 15 ? 2 : start + 1;
      }
      return { start, target: (start + 5) * 2, slots: 2, mustUse: null, solution: [machines[0], machines[1]] };
    }

    const sessionId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    let levelIndex = 0;
    let level = generateLevel(null);
    let belt = [];
    let reported = false;
    const format = number => {
      const rounded = Math.round(number * 1000) / 1000;
      return `${Math.abs(number - rounded) > 1e-9 ? '≈' : ''}${Object.is(rounded, -0) ? 0 : rounded}`;
    };

    function renderLevel() {
      belt = [];
      reported = false;
      container.innerHTML = `
        <div class="game-top">
          <div><p class="eyebrow">01 / THE NUMBER LAB</p><h2 class="game-title">Number Factory<span class="lime-dot">.</span></h2><p class="game-description">A fresh number puzzle every time. Build a machine and see where it takes you.</p></div>
          <span class="game-tag">MATH IN MOTION ✳</span>
        </div>
        <div class="play-layout">
          <div class="play-area">
            <div class="board-heading"><div><h3>Build your number machine</h3><p>Tap machines to add them to the conveyor.</p></div><span class="level-pill">CHALLENGE ${String(levelIndex + 1).padStart(2, '0')}</span></div>
            <div class="factory-conveyor" aria-label="Number machine conveyor">
              <div class="conveyor-labels"><span>YOUR CONVEYOR BELT</span><span>LEFT TO RIGHT →</span></div>
              <div class="conveyor-line">
                <div class="conveyor-start"><small>START</small><strong>${level.start}</strong></div>
                <span class="conveyor-arrow" aria-hidden="true">→</span>
                <div class="factory-slots" aria-label="Machine slots"></div>
                <span class="conveyor-arrow last-arrow" aria-hidden="true">→</span>
                <div class="conveyor-output"><small>OUTPUT</small><strong class="factory-result">${level.start}</strong></div>
              </div>
              <p class="factory-help">Each machine changes the result of the one before it. Tap a machine on the belt to remove it.</p>
            </div>
            <p class="machine-heading">PICK YOUR MACHINES <span aria-hidden="true">↙</span></p>
            <div class="machine-rack${level.mustUse ? ' has-splitter' : ''}">${machines.filter(machine => machine.id !== 'split' || level.mustUse).map(machine => `<button class="machine-button" type="button" data-machine="${machine.id}" aria-label="${machine.description}">${machine.label}<small>${machine.name}</small></button>`).join('')}</div>
            ${level.mustUse ? '<p class="factory-branch" aria-live="polite">IF EVEN: double the number. Otherwise: add 5.</p>' : ''}
            <div class="tip-box gate-tip"><strong>HOW THE BELT WORKS ✳</strong>Machines run in the order you place them, from left to right. A rounded decimal is marked with ≈.</div>
          </div>
          <aside class="mission-side">
            <div class="mission-side-inner">
              <div>
                <p class="side-label">YOUR MISSION / A FRESH PUZZLE</p>
                <div class="target-box"><small>MAKE THIS NUMBER</small><strong class="target-number">${level.target}</strong><span class="target-binary">YOU'VE GOT THIS! ✳</span></div>
                <p class="side-copy">Turn <strong>${level.start}</strong> into <strong>${level.target}</strong> using up to ${level.slots} machines. ${level.mustUse ? 'Use the IF machine at least once!' : 'Experiment as much as you like!'}</p>
              </div>
              <div>
                <div class="readout"><span>Current output</span><strong class="factory-readout">${level.start}</strong></div>
                <div class="readout"><span>Machines used</span><strong class="factory-used">0 / ${level.slots}</strong></div>
                <div class="game-feedback" role="status" aria-live="polite"></div>
                <div class="side-actions"><button class="action-btn factory-next" type="button">TRY ANOTHER ↗</button><button class="secondary-btn factory-reset" type="button">CLEAR BELT ↺</button></div>
                <div class="tip-box gate-tip"><strong>A LITTLE HINT ✳</strong>One possible solution starts with ${level.solution[0].label}. You can use a machine more than once.</div>
              </div>
            </div>
          </aside>
        </div>`;
      update();
    }

    function update() {
      let result = level.start;
      let branchText = '';
      const values = belt.map(machine => {
        if (machine.id === 'split') branchText = `${format(result)} is ${result % 2 === 0 ? 'even → double it' : 'not even → add 5'}.`;
        result = machine.run(result);
        return result;
      });
      const branch = container.querySelector('.factory-branch');
      if (branch) branch.textContent = branchText || 'IF EVEN: double the number. Otherwise: add 5.';
      const slots = container.querySelector('.factory-slots');
      slots.innerHTML = Array.from({ length: level.slots }, (_, index) => {
        const machine = belt[index];
        return machine
          ? `<button class="factory-slot filled" type="button" data-slot="${index}" aria-label="Remove ${machine.description}; result ${format(values[index])}"><span>${machine.label}</span><small>→ ${format(values[index])}</small></button>`
          : `<div class="factory-slot" aria-label="Empty machine slot"><span>+</span><small>SLOT ${index + 1}</small></div>`;
      }).join('');
      container.querySelector('.factory-result').textContent = format(result);
      container.querySelector('.factory-readout').textContent = format(result);
      container.querySelector('.factory-used').textContent = `${belt.length} / ${level.slots}`;
      container.querySelectorAll('[data-machine]').forEach(button => { button.disabled = belt.length >= level.slots; });
      const matches = Math.abs(result - level.target) < 1e-9;
      const success = matches && (!level.mustUse || belt.some(machine => machine.id === level.mustUse));
      const feedback = container.querySelector('.game-feedback');
      feedback.classList.toggle('is-success', success);
      feedback.textContent = success ? `Nice work! You made ${level.target}. ✨` : matches && level.mustUse ? 'The number matches! Now try it with the IF machine.' : belt.length === level.slots ? `Output: ${format(result)}. Tap a machine on the belt to remove it.` : belt.length ? `Output: ${format(result)}. Keep experimenting!` : 'Pick a machine to get started.';
      const next = container.querySelector('.factory-next');
      next.textContent = success ? 'NEXT CHALLENGE →' : 'TRY ANOTHER ↗';
      next.dataset.solved = String(success);
      if (success && !reported) {
        reported = true;
        onWin('factory', `factory-generated-${sessionId}-${levelIndex + 1}`);
      }
    }

    function focusAfterChange(target, keyboard) {
      if (!target) return;
      if (keyboard) target.focus();
      else target.focus({ preventScroll: true });
    }
    container.addEventListener('click', event => {
      const machineButton = event.target.closest('[data-machine]');
      const slotButton = event.target.closest('[data-slot]');
      const nextButton = event.target.closest('.factory-next');
      const keyboard = event.detail === 0;
      const active = document.activeElement;
      const focusInPanel = active && container.contains(active);
      const focusedSlot = focusInPanel && active.closest('[data-slot]');
      const focusedMachine = focusInPanel && active.closest('[data-machine]');
      if (machineButton && belt.length < level.slots) {
        const machine = machines.find(item => item.id === machineButton.dataset.machine);
        if (machine) {
          belt.push(machine);
          update();
          if (focusedSlot) {
            // Every slot is recreated when the belt changes.
            focusAfterChange(container.querySelector('[data-slot]'), keyboard);
          } else if (belt.length === level.slots && (keyboard || focusedMachine)) {
            const next = container.querySelector('.factory-next');
            focusAfterChange(next.dataset.solved === 'true' ? next : container.querySelector('[data-slot]'), keyboard);
          }
        }
      } else if (slotButton) {
        belt.splice(Number(slotButton.dataset.slot), 1);
        update();
        if (keyboard || focusedSlot) focusAfterChange(container.querySelector('[data-machine]'), keyboard);
      } else if (event.target.closest('.factory-reset')) {
        belt = [];
        update();
        if (focusedSlot) focusAfterChange(container.querySelector('[data-machine]'), keyboard);
      } else if (nextButton) {
        levelIndex += 1;
        level = generateLevel(level);
        renderLevel();
        if (keyboard || focusInPanel) focusAfterChange(container.querySelector('[data-machine]'), keyboard);
      }
    });
    renderLevel();
  }

  const factoryPanel = document.getElementById('panel-factory');
  const graphPanel = document.getElementById('panel-graph');
  const antPanel = document.getElementById('panel-ant');
  const collatzPanel = document.getElementById('panel-collatz');
  const pythagoreanPanel = document.getElementById('panel-pythagorean');
  if (factoryPanel) initFactory(factoryPanel, recordWin);
  if (graphPanel && typeof window.initGraphGame === 'function') window.initGraphGame(graphPanel, recordWin);
  if (antPanel && typeof window.initAntGame === 'function') window.initAntGame(antPanel);
  if (collatzPanel && typeof window.initCollatzGame === 'function') window.initCollatzGame(collatzPanel);
  if (pythagoreanPanel && typeof window.initPythagoreanGame === 'function') window.initPythagoreanGame(pythagoreanPanel, recordWin);
})();
