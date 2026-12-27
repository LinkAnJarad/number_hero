(() => {
  'use strict';

  const { inputCounts, getInputCount, getOutputCount, normalizeInputValue, evaluateCircuit, wouldCreateCycle, createGroup, buildGroup } = window.LogicEngine;
  const board = document.getElementById('board');
  const scroller = document.getElementById('boardScroller');
  const nodesLayer = document.getElementById('nodes');
  const wiresLayer = document.getElementById('wires');
  const sampleCaption = document.getElementById('sampleCaption');
  const emptyState = document.getElementById('emptyState');
  const circuitLabel = document.getElementById('circuitLabel');
  const connectionHint = document.getElementById('connectionHint');
  const cancelButton = document.getElementById('cancelConnection');
  const deleteWireButton = document.getElementById('deleteWire');
  const toast = document.getElementById('toast');
  const startGroupButton = document.getElementById('startGroup');
  const selectAllGroupButton = document.getElementById('selectAllGroup');
  const configureGroupButton = document.getElementById('configureGroup');
  const cancelGroupButton = document.getElementById('cancelGroup');
  const groupDialog = document.getElementById('groupDialog');
  const groupForm = document.getElementById('groupForm');
  const componentName = document.getElementById('componentName');
  const groupInputs = document.getElementById('groupInputs');
  const groupOutputs = document.getElementById('groupOutputs');
  const groupError = document.getElementById('groupError');
  const customLibrary = document.getElementById('customLibrary');
  const customEmpty = document.getElementById('customEmpty');

  const gates = {
    not: { title: 'NOT gate', symbol: 'NOT', expression: '¬ A' },
    and: { title: 'AND gate', symbol: 'AND', expression: 'A · B' },
    or: { title: 'OR gate', symbol: 'OR', expression: 'A + B' },
    nand: { title: 'NAND gate', symbol: 'NAND', expression: '¬ (A · B)' },
    xor: { title: 'XOR gate', symbol: 'XOR', expression: 'A ⊕ B' },
    nor: { title: 'NOR gate', symbol: 'NOR', expression: '¬ (A + B)' },
    xnor: { title: 'XNOR gate', symbol: 'XNOR', expression: '¬ (A ⊕ B)' }
  };
  let nodes = [];
  let wires = [];
  let nextNodeId = 1;
  let nextWireId = 1;
  let pendingFrom = null;
  let selectedWire = null;
  let isExample = true;
  let simulation = { outputs: new Map(), outputPins: new Map(), inputs: new Map() };
  let toastTimer;
  let drag = null;
  let grouping = false;
  let selectedNodes = new Set();
  let groupCandidates = null;
  const storageKey = 'logiclab.custom-components.v1';
  let customComponents = loadCustomComponents();

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  }

  function loadCustomComponents() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || '[]');
      return Array.isArray(saved) ? saved.filter(item => item && typeof item.id === 'string' && typeof item.name === 'string' && Array.isArray(item.nodes) && Array.isArray(item.wires) && Array.isArray(item.inputs) && Array.isArray(item.outputs)) : [];
    } catch (_) {
      return [];
    }
  }

  function saveCustomComponents() {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(customComponents));
      return true;
    } catch (_) {
      return false;
    }
  }

  function renderCustomLibrary() {
    customEmpty.hidden = customComponents.length > 0;
    customLibrary.innerHTML = customComponents.map(component => `<div class="custom-library-row"><button class="library-item custom-library-add" type="button" data-custom-id="${escapeHtml(component.id)}" title="Add ${escapeHtml(component.name)}"><span class="mini-custom" aria-hidden="true">◇</span><span class="item-name">${escapeHtml(component.name)}</span><span class="item-plus" aria-hidden="true">+</span></button><button class="custom-library-remove" type="button" data-remove-custom="${escapeHtml(component.id)}" aria-label="Remove ${escapeHtml(component.name)} from library" title="Remove from library">×</button></div>`).join('');
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 3000);
  }

  function newNode(kind, x, y, extra = {}) {
    return { id: `n${nextNodeId++}`, kind, x, y, ...extra };
  }

  function newWire(from, to, pin, fromPin = 0) {
    return { id: `w${nextWireId++}`, from: { node: from, pin: fromPin }, to: { node: to, pin } };
  }

  function loadExample() {
    stopGrouping();
    nextNodeId = 1;
    nextWireId = 1;
    const a = newNode('toggle', 58, 156, { value: true, label: 'Input A' });
    const b = newNode('toggle', 58, 316, { value: true, label: 'Input B' });
    const sum = newNode('xor', 302, 146);
    const carry = newNode('and', 302, 306);
    const display = newNode('display4', 570, 145);
    const bulb = newNode('bulb', 570, 378);
    nodes = [a, b, sum, carry, display, bulb];
    wires = [
      newWire(a.id, sum.id, 0), newWire(b.id, sum.id, 1),
      newWire(a.id, carry.id, 0), newWire(b.id, carry.id, 1),
      newWire(sum.id, display.id, 3), newWire(carry.id, display.id, 2),
      newWire(carry.id, bulb.id, 0)
    ];
    pendingFrom = null;
    selectedWire = null;
    isExample = true;
    scroller.scrollLeft = 0;
    scroller.scrollTop = 0;
    render();
  }

  function nodeHeader(title, showOutput = false) {
    const safeTitle = escapeHtml(title);
    return `<div class="node-header" tabindex="0" role="group" aria-label="Move ${safeTitle} with arrow keys"><span class="node-title" title="${safeTitle}">${safeTitle}</span>${showOutput ? '<span class="node-output-state" aria-label="Output low">0</span>' : ''}<button class="node-remove" type="button" data-action="remove-node" aria-label="Remove ${safeTitle}" title="Remove block">×</button></div>`;
  }

  function inputPin(index, extraClass, label) {
    return `<button class="pin pin-input pin-${index} ${extraClass}" type="button" data-port="input" data-pin-index="${index}" data-port-label="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"></button>`;
  }

  function outputPin(label, index = 0) {
    return `<button class="pin pin-output" type="button" data-port="output" data-pin-index="${index}" data-port-label="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"></button>`;
  }

  function nodeMarkup(node) {
    let content;
    let className;
    if (node.kind === 'toggle') {
      className = 'toggle-node';
      content = `${nodeHeader(node.label || 'Switch')}
        <div class="toggle-body"><div class="switch-row"><button class="switch" type="button" role="switch" aria-label="${escapeHtml(node.label || 'Input switch')}" aria-checked="${Boolean(node.value)}" data-action="toggle"></button><span class="switch-state">${node.value ? 'On' : 'Off'}</span></div>${outputPin('Switch output')}</div>`;
    } else if (node.kind === 'input4' || node.kind === 'input8') {
      const count = getOutputCount(node);
      const maximum = 2 ** count - 1;
      const value = normalizeInputValue(node.kind, node.value);
      className = 'number-input-node';
      const pins = Array.from({ length: count }, (_, index) => {
        const bit = count - index - 1;
        return `<div class="number-output-pin" style="top:${index * 44}px">${outputPin(`${count}-bit input bit ${bit}`, index)}<span class="pin-label">${bit}</span></div>`;
      }).join('');
      content = `${nodeHeader(`${count}-bit input`)}<div class="number-input-body" style="--pin-count:${count}">${pins}<div class="digit-screen number-screen"><label class="display-dec" for="number-${escapeHtml(node.id)}">DEC · 0–${maximum}</label><input class="number-value" id="number-${escapeHtml(node.id)}" type="number" inputmode="numeric" min="0" max="${maximum}" step="1" value="${value}" data-action="set-number" aria-label="${count}-bit input decimal value"><span class="number-binary">${value.toString(2).padStart(count, '0')}</span></div></div>`;
    } else if (gates[node.kind]) {
      const gate = gates[node.kind];
      const single = inputCounts[node.kind] === 1;
      className = 'gate-node';
      const inputs = Array.from({ length: inputCounts[node.kind] }, (_, index) => {
        const label = index === 0 ? 'A' : 'B';
        return `${inputPin(index, single ? 'only-pin' : '', `${gate.symbol} input ${label}`)}<span class="pin-label in-label label-${index} ${single ? 'only-label' : ''}">${label}</span>`;
      }).join('');
      content = `${nodeHeader(gate.title, true)}<div class="gate-body">${inputs}<span class="gate-expression">${gate.expression}</span>${outputPin(`${gate.symbol} output`)}</div>`;
    } else if (node.kind === 'custom') {
      const definition = node.definition;
      className = 'custom-node';
      const inputPorts = definition.inputs.map((pin, index) => `<div class="custom-port custom-port-input" style="top:${index * 44}px">${inputPin(index, '', `${pin.label} input`)}<span class="pin-label" title="${escapeHtml(pin.label)}">${escapeHtml(pin.label)}</span></div>`).join('');
      const outputPorts = definition.outputs.map((pin, index) => `<div class="custom-port custom-port-output" style="top:${index * 44}px">${outputPin(`${pin.label} output`, index)}<span class="pin-label" title="${escapeHtml(pin.label)}">${escapeHtml(pin.label)}</span></div>`).join('');
      content = `${nodeHeader(definition.name)}<div class="custom-body" style="--port-rows:${Math.max(1, definition.inputs.length, definition.outputs.length)}">${inputPorts}${outputPorts}</div>`;
    } else if (node.kind === 'bulb') {
      className = 'bulb-node';
      content = `${nodeHeader('Lightbulb')}<div class="bulb-body">${inputPin(0, '', 'Lightbulb input')}<span class="bulb-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M9 18h6m-5 3h4M8.2 14.1a6 6 0 1 1 7.6 0c-.7.6-1 1.2-1.1 2H9.3c-.1-.8-.4-1.4-1.1-2Z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="bulb-state" aria-live="polite">Off</span></div>`;
    } else {
      const count = inputCounts[node.kind];
      className = 'display-node';
      const pins = Array.from({ length: count }, (_, index) => {
        const bit = count - index - 1;
        return `<div class="display-pin" style="top:${index * 44}px">${inputPin(index, '', `Display bit ${bit} input`)}<span class="pin-label">${bit}</span></div>`;
      }).join('');
      content = `${nodeHeader(`${count}-bit display`)}<div class="display-body" style="--pin-count:${count}">${pins}<div class="digit-screen"><span class="display-dec">DEC</span><span class="display-value">${count === 4 ? '00' : '000'}</span><span class="display-binary">${'0'.repeat(count)}</span></div></div>`;
    }
    const selection = grouping ? `<button class="group-select" type="button" data-action="select-group" aria-label="Select ${escapeHtml(node.kind === 'custom' ? node.definition.name : node.label || gates[node.kind]?.title || node.kind)} (${escapeHtml(node.id)}) for component" aria-pressed="${selectedNodes.has(node.id)}"><span>${selectedNodes.has(node.id) ? '✓ Selected' : '+ Select'}</span></button>` : '';
    return `<article class="node ${className}${selectedNodes.has(node.id) && grouping ? ' is-group-selected' : ''}" data-node-id="${escapeHtml(node.id)}" style="left:${node.x}px;top:${node.y}px"><div class="node-content"${grouping ? ' inert' : ''}>${content}</div>${selection}</article>`;
  }

  function render() {
    stopDrag();
    resizeBoard();
    nodesLayer.innerHTML = nodes.map(nodeMarkup).join('');
    updateSimulation();
    requestAnimationFrame(drawWires);
  }

  function updateSimulation() {
    simulation = evaluateCircuit(nodes, wires);
    nodes.forEach(node => {
      const element = nodesLayer.querySelector(`[data-node-id="${node.id}"]`);
      if (!element) return;
      const output = Boolean(simulation.outputs.get(node.id));
      const values = simulation.inputs.get(node.id) || [];
      const outputValues = simulation.outputPins.get(node.id) || [];
      element.querySelectorAll('.pin-output').forEach(pin => {
        const value = Boolean(outputValues[Number(pin.dataset.pinIndex)]);
        pin.classList.toggle('is-high', value);
        pin.setAttribute('aria-label', `${pin.dataset.portLabel}, ${value ? 'high' : 'low'}`);
      });
      values.forEach((value, index) => {
        const pin = element.querySelector(`.pin-input[data-pin-index="${index}"]`);
        if (pin) {
          pin.classList.toggle('is-high', value);
          pin.setAttribute('aria-label', `${pin.dataset.portLabel}, ${value ? 'high' : 'low'}`);
        }
      });
      const signal = element.querySelector('.node-output-state');
      if (signal) {
        signal.textContent = output ? '1' : '0';
        signal.setAttribute('aria-label', `Output ${output ? 'high' : 'low'}`);
        signal.classList.toggle('high', output);
      }
      if (node.kind === 'bulb') {
        const lit = Boolean(values[0]);
        element.classList.toggle('is-lit', lit);
        element.querySelector('.bulb-state').textContent = lit ? 'On' : 'Off';
      }
      if (node.kind === 'toggle') {
        const toggle = element.querySelector('.switch');
        toggle.setAttribute('aria-checked', String(Boolean(node.value)));
        element.querySelector('.switch-state').textContent = node.value ? 'On' : 'Off';
      }
      if (node.kind === 'input4' || node.kind === 'input8') {
        const field = element.querySelector('.number-value');
        if (document.activeElement !== field) field.value = String(normalizeInputValue(node.kind, node.value));
        element.querySelector('.number-binary').textContent = outputValues.map(Number).join('');
      }
      if (node.kind.startsWith('display')) {
        const decimal = values.reduce((total, value) => total * 2 + Number(value), 0);
        element.querySelector('.display-value').textContent = String(decimal).padStart(node.kind === 'display4' ? 2 : 3, '0');
        element.querySelector('.display-binary').textContent = values.map(Number).join('');
      }
    });
    updateInterface();
    drawWires();
  }

  function updateInterface() {
    sampleCaption.hidden = !isExample || nodes.length === 0;
    emptyState.hidden = nodes.length !== 0;
    circuitLabel.textContent = isExample ? 'Half adder example' : 'Your circuit';
    startGroupButton.hidden = grouping;
    startGroupButton.disabled = nodes.length === 0;
    selectAllGroupButton.hidden = !grouping;
    configureGroupButton.hidden = !grouping;
    configureGroupButton.disabled = selectedNodes.size === 0;
    cancelGroupButton.hidden = !grouping;
    cancelButton.hidden = grouping || !pendingFrom;
    deleteWireButton.hidden = grouping || !selectedWire;
    connectionHint.textContent = grouping ? `Select blocks to group · ${selectedNodes.size} selected` : pendingFrom ? 'Now select an input port' : selectedWire ? 'Wire selected' : 'Select an output, then an input';
    nodesLayer.querySelectorAll('.pin-output').forEach(pin => {
      pin.classList.toggle('is-pending', Boolean(pendingFrom && pin.closest('.node').dataset.nodeId === pendingFrom.node && Number(pin.dataset.pinIndex) === pendingFrom.pin));
    });
    nodesLayer.querySelectorAll('.group-select').forEach(button => {
      const selected = selectedNodes.has(button.closest('.node').dataset.nodeId);
      button.setAttribute('aria-pressed', String(selected));
      button.querySelector('span').textContent = selected ? '✓ Selected' : '+ Select';
      button.closest('.node').classList.toggle('is-group-selected', selected);
    });
    nodesLayer.querySelectorAll('.pin-input').forEach(pin => pin.classList.toggle('is-targetable', Boolean(pendingFrom)));
  }

  function portPosition(nodeId, selector) {
    const port = nodesLayer.querySelector(`[data-node-id="${nodeId}"] ${selector}`);
    if (!port) return null;
    const portRect = port.getBoundingClientRect();
    const boardRect = board.getBoundingClientRect();
    return { x: portRect.left + portRect.width / 2 - boardRect.left, y: portRect.top + portRect.height / 2 - boardRect.top };
  }

  function wireLabel(wire) {
    const describe = id => {
      const node = nodes.find(item => item.id === id);
      if (!node) return id;
      return `${node.kind === 'custom' ? node.definition.name : node.label || gates[node.kind]?.title || node.kind} (${id})`;
    };
    return `Wire from ${describe(wire.from.node)}, output ${(wire.from.pin ?? 0) + 1}, to ${describe(wire.to.node)}, input ${wire.to.pin + 1}`;
  }

  function drawWires() {
    const width = board.clientWidth;
    const height = board.clientHeight;
    if (!width || !height) return;
    const focusedWire = document.activeElement?.closest?.('[data-wire-id]')?.dataset.wireId;
    wiresLayer.setAttribute('viewBox', `0 0 ${width} ${height}`);
    wiresLayer.setAttribute('aria-hidden', String(grouping));
    wiresLayer.innerHTML = wires.map(wire => {
      const start = portPosition(wire.from.node, `.pin-output[data-pin-index="${wire.from.pin ?? 0}"]`);
      const end = portPosition(wire.to.node, `.pin-input[data-pin-index="${wire.to.pin}"]`);
      if (!start || !end) return '';
      const bend = Math.max(55, Math.abs(end.x - start.x) * 0.48);
      const path = `M ${start.x} ${start.y} C ${start.x + bend} ${start.y}, ${end.x - bend} ${end.y}, ${end.x} ${end.y}`;
      const active = simulation.outputPins.get(wire.from.node)?.[wire.from.pin ?? 0] ? 'wire-on' : '';
      const selected = selectedWire === wire.id ? 'wire-selected' : '';
      const label = escapeHtml(wireLabel(wire));
      return `<g class="${active} ${selected}" data-wire-id="${escapeHtml(wire.id)}" role="button" tabindex="${grouping ? '-1' : '0'}" aria-pressed="${selectedWire === wire.id}" aria-label="${label}"><title>${label}</title><path class="wire-line" d="${path}"></path><path class="wire-hit" d="${path}"></path></g>`;
    }).join('');
    if (focusedWire) wiresLayer.querySelector(`[data-wire-id="${focusedWire}"]`)?.focus({ preventScroll: true });
  }

  function nodeSize(node) {
    const { kind } = node;
    if (kind === 'custom') return { width: 190, height: 36 + 44 * Math.max(1, getInputCount(node), getOutputCount(node)) };
    const numberBlock = kind === 'input4' || kind === 'input8';
    return { width: kind.startsWith('display') || numberBlock ? 172 : 148, height: kind === 'display8' || kind === 'input8' ? 390 : kind === 'display4' || kind === 'input4' ? 214 : kind === 'toggle' || kind === 'bulb' ? 86 : 126 };
  }

  function resizeBoard(extraNode = null) {
    const allNodes = [...nodes, ...(extraNode ? [extraNode] : [])];
    const requiredHeight = allNodes.reduce((height, node) => Math.max(height, (node.y || 20) + nodeSize(node).height + 20), 570);
    const requiredWidth = allNodes.reduce((width, node) => Math.max(width, (node.x || 20) + nodeSize(node).width + 20), 820);
    board.style.minHeight = `${requiredHeight}px`;
    board.style.minWidth = `${requiredWidth}px`;
  }

  function findPlacement(node) {
    resizeBoard(node);
    const { width, height } = nodeSize(node);
    const boardMaxX = Math.max(20, board.clientWidth - width - 20);
    const minX = Math.min(boardMaxX, Math.max(20, scroller.scrollLeft + 20));
    const maxX = Math.max(minX, Math.min(boardMaxX, scroller.scrollLeft + scroller.clientWidth - width - 20));
    const maxY = Math.max(20, board.clientHeight - height - 20);
    const centerX = (minX + maxX) / 2;
    const centerY = Math.min(maxY, scroller.scrollTop + 100);
    const xs = [];
    const ys = [];
    for (let x = minX; x < maxX; x += 35) xs.push(x);
    for (let y = 20; y < maxY; y += 35) ys.push(y);
    xs.push(maxX);
    ys.push(maxY);
    let best = { x: minX, y: 20, score: Infinity };
    xs.forEach(x => ys.forEach(y => {
      const overlap = nodes.reduce((total, other) => {
        const size = nodeSize(other);
        const overlapX = Math.max(0, Math.min(x + width + 10, other.x + size.width + 10) - Math.max(x, other.x));
        const overlapY = Math.max(0, Math.min(y + height + 10, other.y + size.height + 10) - Math.max(y, other.y));
        return total + overlapX * overlapY;
      }, 0);
      const score = overlap * 4 + Math.abs(x - centerX) + Math.abs(y - centerY);
      if (score < best.score) best = { x, y, score };
    }));
    return best;
  }

  function addNode(kind, definition = null) {
    if (grouping) {
      showToast('Finish or cancel grouping before adding another block.');
      return;
    }
    if (kind === 'custom' ? !definition : !(kind in inputCounts)) return;
    const initial = kind === 'custom' ? { definition } : kind === 'toggle' ? { value: false } : kind === 'input4' || kind === 'input8' ? { value: 0 } : {};
    const node = newNode(kind, 0, 0, initial);
    const { x, y } = findPlacement(node);
    node.x = x;
    node.y = y;
    nodes.push(node);
    isExample = false;
    pendingFrom = null;
    selectedWire = null;
    render();
    showToast('Block added. Drag it wherever you like.');
    const addedElement = nodesLayer.querySelector(`[data-node-id="${node.id}"]`);
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    addedElement?.scrollIntoView({ behavior, block: 'nearest', inline: 'nearest' });
  }

  function connect(from, to, pin) {
    if (wouldCreateCycle(wires.filter(wire => !(wire.to.node === to && wire.to.pin === pin)), from.node, to)) {
      showToast('Feedback loops aren’t supported. Try a different input.');
      return;
    }
    wires = wires.filter(wire => !(wire.to.node === to && wire.to.pin === pin));
    wires.push(newWire(from.node, to, pin, from.pin));
    pendingFrom = null;
    selectedWire = null;
    isExample = false;
    updateSimulation();
    showToast('Connected! Tap a wire to select and remove it.');
  }

  document.querySelectorAll('[data-add]').forEach(button => {
    button.addEventListener('click', () => addNode(button.dataset.add));
  });

  function stopGrouping() {
    grouping = false;
    selectedNodes.clear();
    groupCandidates = null;
    if (groupDialog.open) groupDialog.close();
  }

  startGroupButton.addEventListener('click', () => {
    if (!nodes.length) return;
    grouping = true;
    selectedNodes.clear();
    pendingFrom = null;
    selectedWire = null;
    render();
    showToast('Select the blocks you want to combine, then choose their pins.');
  });
  selectAllGroupButton.addEventListener('click', () => {
    selectedNodes = new Set(nodes.map(node => node.id));
    updateInterface();
  });
  cancelGroupButton.addEventListener('click', () => {
    stopGrouping();
    render();
  });

  function renderPinChoices(container, candidates, kind) {
    if (!candidates.length) {
      container.innerHTML = '<p class="no-pins">None available.</p>';
      return;
    }
    container.innerHTML = candidates.map((candidate, index) => {
      const label = escapeHtml(candidate.label);
      return `<div class="group-pin-row"><label class="group-pin-choice"><input type="checkbox" data-pin-choice="${index}" ${candidate.selected ? 'checked' : ''} ${candidate.required ? 'disabled' : ''}><span title="${label}">${label}${candidate.required ? ' <small>connected</small>' : ''}</span></label><input class="group-pin-name" type="text" data-pin-name="${index}" value="${label}" maxlength="32" aria-label="${kind} pin name for ${label}"></div>`;
    }).join('');
  }

  configureGroupButton.addEventListener('click', () => {
    if (!selectedNodes.size) return;
    try {
      groupCandidates = createGroup(nodes, wires, [...selectedNodes]);
      renderPinChoices(groupInputs, groupCandidates.inputs, 'Input');
      renderPinChoices(groupOutputs, groupCandidates.outputs, 'Output');
      componentName.value = '';
      groupError.hidden = true;
      groupDialog.showModal();
      componentName.focus();
    } catch (error) {
      showToast(error.message);
    }
  });
  document.getElementById('closeGroupDialog').addEventListener('click', () => groupDialog.close());
  document.getElementById('backToSelection').addEventListener('click', () => groupDialog.close());

  function chosenPins(container, candidates) {
    return candidates.flatMap((candidate, index) => {
      const checked = container.querySelector(`[data-pin-choice="${index}"]`).checked;
      if (!checked) return [];
      const label = container.querySelector(`[data-pin-name="${index}"]`).value.trim();
      if (!label) throw new Error('Give every selected pin a name.');
      return [{ ...candidate, label }];
    });
  }

  groupForm.addEventListener('submit', event => {
    event.preventDefault();
    try {
      const name = componentName.value.trim();
      if (!name) throw new Error('Give your component a name.');
      if (customComponents.some(component => component.name.toLowerCase() === name.toLowerCase())) throw new Error('A component with that name already exists. Choose a different name.');
      const inputs = chosenPins(groupInputs, groupCandidates.inputs);
      const outputs = chosenPins(groupOutputs, groupCandidates.outputs);
      if (!outputs.length) throw new Error('Select at least one output.');
      const selected = nodes.filter(node => selectedNodes.has(node.id));
      const x = Math.max(20, Math.min(board.clientWidth - 190 - 20, ...selected.map(node => node.x)));
      const y = Math.max(20, Math.min(...selected.map(node => node.y)));
      const groupNode = newNode('custom', x, y);
      const result = buildGroup(name, nodes, wires, [...selectedNodes], inputs, outputs, groupNode);
      result.definition.id = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      nodes = result.nodes;
      wires = result.wires;
      customComponents.push(result.definition);
      const saved = saveCustomComponents();
      stopGrouping();
      isExample = false;
      pendingFrom = null;
      selectedWire = null;
      renderCustomLibrary();
      render();
      showToast(saved ? 'Component saved! Add more copies from your library.' : 'Component saved for now; this browser could not save it across refreshes.');
    } catch (error) {
      groupError.textContent = error.message;
      groupError.hidden = false;
    }
  });

  customLibrary.addEventListener('click', event => {
    const remove = event.target.closest('[data-remove-custom]');
    if (remove) {
      customComponents = customComponents.filter(component => component.id !== remove.dataset.removeCustom);
      saveCustomComponents();
      renderCustomLibrary();
      showToast('Removed from the library. Blocks already on the canvas stay in place.');
      return;
    }
    const add = event.target.closest('[data-custom-id]');
    if (!add) return;
    const definition = customComponents.find(component => component.id === add.dataset.customId);
    if (definition) addNode('custom', definition);
  });

  nodesLayer.addEventListener('click', event => {
    const nodeElement = event.target.closest('.node');
    if (!nodeElement) return;
    const node = nodes.find(item => item.id === nodeElement.dataset.nodeId);
    if (!node) return;
    const action = event.target.closest('[data-action]');
    if (action?.dataset.action === 'select-group') {
      if (selectedNodes.has(node.id)) selectedNodes.delete(node.id);
      else selectedNodes.add(node.id);
      updateInterface();
      return;
    }
    if (grouping) return;
    if (action?.dataset.action === 'remove-node') {
      nodes = nodes.filter(item => item.id !== node.id);
      wires = wires.filter(wire => wire.from.node !== node.id && wire.to.node !== node.id);
      pendingFrom = null;
      selectedWire = null;
      isExample = false;
      render();
      return;
    }
    if (action?.dataset.action === 'toggle') {
      node.value = !node.value;
      updateSimulation();
      return;
    }
    const port = event.target.closest('[data-port]');
    if (!port) return;
    if (port.dataset.port === 'output') {
      const outputIndex = Number(port.dataset.pinIndex);
      pendingFrom = pendingFrom?.node === node.id && pendingFrom.pin === outputIndex ? null : { node: node.id, pin: outputIndex };
      selectedWire = null;
      updateInterface();
      drawWires();
      if (pendingFrom) showToast('Now tap an input port to connect.');
    } else if (pendingFrom) {
      connect(pendingFrom, node.id, Number(port.dataset.pinIndex));
    } else {
      showToast('Start by tapping an output port.');
    }
  });

  function updateNumberInput(event) {
    if (grouping || event.target.dataset.action !== 'set-number') return;
    const nodeElement = event.target.closest('.node');
    const node = nodes.find(item => item.id === nodeElement?.dataset.nodeId);
    if (!node || (node.kind !== 'input4' && node.kind !== 'input8')) return;
    const rawValue = event.target.value;
    const parsed = Number(rawValue);
    node.value = normalizeInputValue(node.kind, rawValue);
    if (event.type === 'change' || (rawValue !== '' && (!Number.isFinite(parsed) || parsed !== node.value))) {
      event.target.value = String(node.value);
    }
    updateSimulation();
  }
  nodesLayer.addEventListener('input', updateNumberInput);
  nodesLayer.addEventListener('change', updateNumberInput);

  nodesLayer.addEventListener('keydown', event => {
    if (grouping || !event.target.matches('.node-header')) return;
    const movement = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[event.key];
    if (!movement) return;
    const element = event.target.closest('.node');
    const node = nodes.find(item => item.id === element?.dataset.nodeId);
    if (!node) return;
    event.preventDefault();
    node.x = Math.max(20, Math.min(board.clientWidth - element.offsetWidth - 20, node.x + movement[0]));
    node.y = Math.max(20, Math.min(board.clientHeight - element.offsetHeight - 20, node.y + movement[1]));
    element.style.left = `${node.x}px`;
    element.style.top = `${node.y}px`;
    resizeBoard();
    drawWires();
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  function positionDraggedNode() {
    if (!drag) return;
    const boardRect = board.getBoundingClientRect();
    const x = drag.pointerX - boardRect.left - drag.offsetX;
    const y = drag.pointerY - boardRect.top - drag.offsetY;
    drag.node.x = Math.max(20, Math.min(board.clientWidth - drag.element.offsetWidth - 20, x));
    drag.node.y = Math.max(20, Math.min(board.clientHeight - drag.element.offsetHeight - 20, y));
    drag.element.style.left = `${drag.node.x}px`;
    drag.element.style.top = `${drag.node.y}px`;
    resizeBoard();
    drawWires();
  }

  function scrollWhileDragging() {
    if (!drag) return;
    const edge = scroller.getBoundingClientRect();
    if (drag.pointerX > edge.right - 32) scroller.scrollLeft += 8;
    if (drag.pointerX < edge.left + 32) scroller.scrollLeft -= 8;
    if (drag.pointerY > edge.bottom - 32) scroller.scrollTop += 8;
    if (drag.pointerY < edge.top + 32) scroller.scrollTop -= 8;
    if (drag.pointerY > window.innerHeight - 36) window.scrollBy(0, 8);
    if (drag.pointerY < 36) window.scrollBy(0, -8);
    positionDraggedNode();
    drag.frame = requestAnimationFrame(scrollWhileDragging);
  }

  nodesLayer.addEventListener('pointerdown', event => {
    if (drag || !event.isPrimary || event.button !== 0 || event.target.closest('button, input, label, textarea, select, [contenteditable="true"]')) return;
    const element = event.target.closest('.node');
    if (!element) return;
    const node = nodes.find(item => item.id === element.dataset.nodeId);
    if (!node) return;
    event.preventDefault();
    const boardRect = board.getBoundingClientRect();
    drag = { pointerId: event.pointerId, element, node, pointerX: event.clientX, pointerY: event.clientY, offsetX: event.clientX - boardRect.left - node.x, offsetY: event.clientY - boardRect.top - node.y, frame: null };
    element.setPointerCapture(event.pointerId);
    drag.frame = requestAnimationFrame(scrollWhileDragging);
  });
  nodesLayer.addEventListener('pointermove', event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag.pointerX = event.clientX;
    drag.pointerY = event.clientY;
    positionDraggedNode();
  });
  function stopDrag() {
    if (!drag) return;
    const previous = drag;
    drag = null;
    cancelAnimationFrame(previous.frame);
    if (previous.element.hasPointerCapture(previous.pointerId)) previous.element.releasePointerCapture(previous.pointerId);
  }
  function endDrag(event) {
    if (drag && drag.pointerId === event.pointerId) stopDrag();
  }
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);
  document.addEventListener('lostpointercapture', endDrag);

  function selectWire(event) {
    if (grouping) return;
    const group = event.target.closest('[data-wire-id]');
    if (!group) return;
    selectedWire = selectedWire === group.dataset.wireId ? null : group.dataset.wireId;
    pendingFrom = null;
    updateInterface();
    drawWires();
  }
  wiresLayer.addEventListener('click', selectWire);
  wiresLayer.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      selectWire(event);
    }
  });
  function removeSelectedWire() {
    if (!selectedWire) return;
    wires = wires.filter(wire => wire.id !== selectedWire);
    selectedWire = null;
    isExample = false;
    updateSimulation();
    showToast('Wire removed.');
  }
  deleteWireButton.addEventListener('click', removeSelectedWire);
  cancelButton.addEventListener('click', () => {
    pendingFrom = null;
    updateInterface();
  });
  document.getElementById('clearButton').addEventListener('click', () => {
    stopGrouping();
    nodes = [];
    wires = [];
    pendingFrom = null;
    selectedWire = null;
    isExample = false;
    render();
  });
  document.getElementById('resetButton').addEventListener('click', loadExample);
  board.addEventListener('click', event => {
    if (event.target !== board) return;
    pendingFrom = null;
    selectedWire = null;
    updateInterface();
    drawWires();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (groupDialog.open) return;
      if (grouping) {
        stopGrouping();
        render();
        return;
      }
      pendingFrom = null;
      selectedWire = null;
      updateInterface();
      drawWires();
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedWire && !event.target.closest?.('input, textarea, select, [contenteditable="true"]')) {
      event.preventDefault();
      removeSelectedWire();
    }
  });
  window.addEventListener('resize', () => {
    resizeBoard();
    requestAnimationFrame(drawWires);
  });
  if ('ResizeObserver' in window) new ResizeObserver(() => requestAnimationFrame(drawWires)).observe(board);
  renderCustomLibrary();
  loadExample();
})();
