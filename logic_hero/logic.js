/* The simulator's pure logic engine also runs in Node for testing. */
(function (root) {
  'use strict';

  const inputCounts = Object.freeze({
    toggle: 0, input4: 0, input8: 0, not: 1, and: 2, or: 2, nand: 2, xor: 2, nor: 2, xnor: 2,
    display4: 4, display8: 8, bulb: 1
  });

  function inputWidth(kind) {
    return kind === 'input4' ? 4 : kind === 'input8' ? 8 : 0;
  }

  function normalizeInputValue(kind, value) {
    const width = inputWidth(kind);
    if (!width || (typeof value !== 'number' && typeof value !== 'string') ||
        (typeof value === 'string' && value.trim() === '')) return 0;
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.min(2 ** width - 1, Math.max(0, Math.trunc(number)));
  }

  function evaluateGate(kind, values) {
    const a = Boolean(values[0]);
    const b = Boolean(values[1]);
    switch (kind) {
      case 'not': return !a;
      case 'and': return a && b;
      case 'or': return a || b;
      case 'nand': return !(a && b);
      case 'xor': return a !== b;
      case 'nor': return !(a || b);
      case 'xnor': return a === b;
      default: return false;
    }
  }

  function getInputCount(node) {
    if (node.kind === 'custom') return node.definition?.inputs?.length || 0;
    return inputCounts[node.kind] || 0;
  }

  function getOutputCount(node) {
    if (node.kind === 'custom') return node.definition?.outputs?.length || 0;
    const width = inputWidth(node.kind);
    if (width) return width;
    if (node.kind === 'toggle' || (node.kind in inputCounts && node.kind !== 'bulb' && !node.kind.startsWith('display'))) return 1;
    return 0;
  }

  function sourcePin(wire) {
    return wire.from.pin === undefined ? 0 : wire.from.pin;
  }

  // Maps are nested rather than string-concatenated so arbitrary node IDs cannot collide.
  function setPin(map, node, pin, value) {
    if (!map.has(node)) map.set(node, new Map());
    map.get(node).set(pin, value);
  }

  function getPin(map, node, pin) {
    return map.get(node)?.get(pin);
  }

  function evaluateCircuit(nodes, wires) {
    const activeDefinitions = new Set();

    function evaluateGraph(graphNodes, graphWires, toggleOverrides = new Map(), inputOverrides = new Map(), numericOverrides = new Map()) {
      const byId = new Map(graphNodes.map(node => [node.id, node]));
      const incoming = new Map();
      const outputs = new Map();
      const outputPins = new Map();
      const inputs = new Map();
      const visiting = new Set();

      graphWires.forEach(wire => setPin(incoming, wire.to.node, wire.to.pin, {
        node: wire.from.node, pin: sourcePin(wire)
      }));

      function evaluateNode(id) {
        if (outputPins.has(id)) return outputPins.get(id);
        const node = byId.get(id);
        // Retain the legacy low fallback for missing nodes and unsupported feedback.
        if (!node || visiting.has(id)) return [];
        visiting.add(id);
        try {
          const values = Array.from({ length: getInputCount(node) }, (_, pin) => {
            if (inputOverrides.get(id)?.has(pin)) return Boolean(getPin(inputOverrides, id, pin));
            const source = getPin(incoming, id, pin);
            return source === undefined ? false : Boolean(evaluateNode(source.node)[source.pin]);
          });
          inputs.set(id, values);
          let pins = [];
          if (node.kind === 'toggle') {
            pins = [toggleOverrides.has(id) ? Boolean(toggleOverrides.get(id)) : Boolean(node.value)];
          } else if (inputWidth(node.kind)) {
            const width = inputWidth(node.kind);
            const number = normalizeInputValue(node.kind, node.value);
            pins = Array.from({ length: width }, (_, pin) => numericOverrides.get(id)?.has(pin)
              ? Boolean(getPin(numericOverrides, id, pin))
              : Boolean((number >> (width - pin - 1)) & 1));
          } else if (node.kind === 'custom') {
            const definition = node.definition;
            if (!definition) throw new Error('Custom node is missing its definition');
            if (activeDefinitions.has(definition)) throw new Error('Recursive custom component definitions are not supported');
            activeDefinitions.add(definition);
            try {
              const nestedToggles = new Map();
              const nestedInputs = new Map();
              const nestedNumeric = new Map();
              (definition.inputs || []).forEach((port, index) => {
                if (port.toggle !== undefined) nestedToggles.set(port.toggle, values[index]);
                if (port.inputBit) setPin(nestedNumeric, port.inputBit.node, port.inputBit.pin, values[index]);
                (port.targets || []).forEach(target => setPin(nestedInputs, target.node, target.pin, values[index]));
              });
              const nested = evaluateGraph(definition.nodes || [], definition.wires || [], nestedToggles, nestedInputs, nestedNumeric);
              pins = (definition.outputs || []).map(port => {
                if (port.from) return Boolean(nested.outputPins.get(port.from.node)?.[port.from.pin === undefined ? 0 : port.from.pin]);
                if (port.to) return Boolean(nested.inputs.get(port.to.node)?.[port.to.pin]);
                return false;
              });
            } finally {
              activeDefinitions.delete(definition);
            }
          } else if (getOutputCount(node)) {
            pins = [evaluateGate(node.kind, values)];
          }
          outputPins.set(id, pins);
          // Existing consumers expect a single Boolean even for sinks.
          outputs.set(id, Boolean(pins[0]));
          return pins;
        } finally {
          visiting.delete(id);
        }
      }

      graphNodes.forEach(node => evaluateNode(node.id));
      return { outputs, inputs, outputPins };
    }

    return evaluateGraph(nodes, wires);
  }

  function wouldCreateCycle(wires, fromId, toId) {
    if (fromId === toId) return true;
    const next = new Map();
    wires.forEach(wire => {
      if (!next.has(wire.from.node)) next.set(wire.from.node, []);
      next.get(wire.from.node).push(wire.to.node);
    });
    const pending = [toId];
    const visited = new Set();
    while (pending.length) {
      const current = pending.pop();
      if (current === fromId) return true;
      if (visited.has(current)) continue;
      visited.add(current);
      (next.get(current) || []).forEach(id => pending.push(id));
    }
    return false;
  }

  // Circuit data consists of plain objects and arrays; preserve independent snapshots.
  function clone(value, seen = new Map()) {
    if (value === null || typeof value !== 'object') return value;
    if (seen.has(value)) return seen.get(value);
    const result = Array.isArray(value) ? [] : {};
    seen.set(value, result);
    Object.keys(value).forEach(key => { result[key] = clone(value[key], seen); });
    return result;
  }

  function endpointKey(endpoint) {
    return JSON.stringify([endpoint.node, endpoint.pin === undefined ? 0 : endpoint.pin]);
  }

  function createGroup(nodes, wires, selectedIds) {
    const selected = new Set(selectedIds);
    const byId = new Map(nodes.map(node => [node.id, node]));
    const kindNames = {
      toggle: 'Switch', input4: '4-bit input', input8: '8-bit input', not: 'NOT gate', and: 'AND gate', or: 'OR gate', nand: 'NAND gate',
      xor: 'XOR gate', nor: 'NOR gate', xnor: 'XNOR gate', bulb: 'Lightbulb',
      display4: '4-bit display', display8: '8-bit display'
    };
    function nodeName(node) {
      const kind = node.kind === 'custom' ? (node.definition?.name || 'Component') : (kindNames[node.kind] || node.kind);
      const title = node.label && node.label !== kind ? `${node.label} (${kind})` : kind;
      return `${title} [${node.id}]`;
    }
    function inputName(node, pin) {
      if (node.kind === 'custom') return `${nodeName(node)} · input ${node.definition?.inputs?.[pin]?.label || pin + 1}`;
      if (node.kind.startsWith('display')) return `${nodeName(node)} · bit ${getInputCount(node) - pin - 1}`;
      if (node.kind === 'bulb') return `${nodeName(node)} · input`;
      return `${nodeName(node)} · input ${String.fromCharCode(65 + pin)}`;
    }
    function outputName(node, pin) {
      if (node.kind === 'custom') return `${nodeName(node)} · output ${node.definition?.outputs?.[pin]?.label || pin + 1}`;
      if (inputWidth(node.kind)) return `${nodeName(node)} · output bit ${inputWidth(node.kind) - pin - 1}`;
      return `${nodeName(node)} · output`;
    }
    const incoming = new Map();
    const outgoing = new Map();
    wires.forEach(wire => {
      setPin(incoming, wire.to.node, wire.to.pin, wire);
      const key = endpointKey(wire.from);
      if (!outgoing.has(key)) outgoing.set(key, []);
      outgoing.get(key).push(wire);
    });
    const inputs = [];
    const outputs = [];
    const boundaryInputs = new Map();

    nodes.forEach(node => {
      if (!selected.has(node.id)) return;
      if (node.kind === 'toggle') {
        inputs.push({ label: `${nodeName(node)} · switch`, toggle: node.id, selected: true, required: false });
      } else if (inputWidth(node.kind)) {
        for (let pin = 0; pin < inputWidth(node.kind); pin++) {
          inputs.push({
            label: `${nodeName(node)} · bit ${inputWidth(node.kind) - pin - 1}`,
            inputBit: { node: node.id, pin }, selected: true, required: false
          });
        }
      }
      for (let pin = 0; pin < getInputCount(node); pin++) {
        const wire = getPin(incoming, node.id, pin);
        const target = { node: node.id, pin };
        if (wire && !selected.has(wire.from.node)) {
          const source = { node: wire.from.node, pin: sourcePin(wire) };
          const key = endpointKey(source);
          let candidate = boundaryInputs.get(key);
          if (!candidate) {
            const sourceNode = byId.get(source.node);
            const label = sourceNode ? outputName(sourceNode, source.pin) : `Source [${source.node}] · output ${source.pin + 1}`;
            candidate = { label: `From ${label}`, targets: [], source, selected: true, required: true };
            boundaryInputs.set(key, candidate);
            inputs.push(candidate);
          }
          candidate.targets.push(target);
        } else if (!wire) {
          const isSink = node.kind === 'bulb' || node.kind.startsWith('display');
          inputs.push({ label: inputName(node, pin), targets: [target], selected: !isSink, required: false });
        }
      }
      for (let pin = 0; pin < getOutputCount(node); pin++) {
        const from = { node: node.id, pin };
        const uses = outgoing.get(endpointKey(from)) || [];
        const required = uses.some(wire => !selected.has(wire.to.node));
        outputs.push({ label: outputName(node, pin), from, selected: required || uses.length === 0, required });
      }
      if (node.kind === 'bulb' || node.kind.startsWith('display')) {
        for (let pin = 0; pin < getInputCount(node); pin++) {
          outputs.push({
            label: `${inputName(node, pin)} · observed`, to: { node: node.id, pin },
            selected: node.kind === 'bulb' || Boolean(getPin(incoming, node.id, pin)), required: false
          });
        }
      }
    });
    return { inputs, outputs };
  }

  function inputCandidateKey(candidate) {
    if (candidate.toggle !== undefined) return `toggle:${JSON.stringify(candidate.toggle)}`;
    if (candidate.inputBit) return `inputBit:${JSON.stringify([candidate.inputBit.node, candidate.inputBit.pin])}`;
    if (candidate.source) return `source:${endpointKey(candidate.source)}`;
    return `targets:${JSON.stringify((candidate.targets || []).map(target => [target.node, target.pin]))}`;
  }

  function outputCandidateKey(candidate) {
    if (candidate.from) return `from:${endpointKey(candidate.from)}`;
    if (candidate.to) return `to:${endpointKey(candidate.to)}`;
    return '';
  }

  function selectCandidates(candidates, chosen, keyFor, type) {
    const available = new Map(candidates.map(candidate => [keyFor(candidate), candidate]));
    const selected = [];
    const seen = new Set();
    chosen.forEach(choice => {
      const key = keyFor(choice);
      const candidate = available.get(key);
      if (!candidate || seen.has(key)) throw new Error(`Invalid or duplicate ${type} interface`);
      seen.add(key);
      selected.push({ ...candidate, label: choice.label === undefined ? candidate.label : String(choice.label) });
    });
    if (candidates.some(candidate => candidate.required && !seen.has(keyFor(candidate)))) {
      throw new Error(`A required boundary ${type} is missing`);
    }
    return selected;
  }

  function buildGroup(name, nodes, wires, selectedIds, chosenInputs, chosenOutputs, groupNode) {
    const selected = new Set(selectedIds);
    if (!selected.size) throw new Error('Select at least one node to create a component');
    const byId = new Map(nodes.map(node => [node.id, node]));
    if (selected.size !== [...selected].filter(id => byId.has(id)).length) throw new Error('Selection contains an unknown node');
    if (!groupNode || groupNode.id === undefined || groupNode.kind !== 'custom') throw new Error('A custom group node with an ID is required');
    if (byId.has(groupNode.id) && !selected.has(groupNode.id)) throw new Error('The group node ID is already in use');

    const destinations = new Map();
    wires.forEach(wire => {
      if (getPin(destinations, wire.to.node, wire.to.pin)) throw new Error('An input has more than one wire');
      setPin(destinations, wire.to.node, wire.to.pin, wire);
    });
    const candidates = createGroup(nodes, wires, selected);
    const inputPorts = selectCandidates(candidates.inputs, chosenInputs, inputCandidateKey, 'input');
    const outputPorts = selectCandidates(candidates.outputs, chosenOutputs, outputCandidateKey, 'output');
    if (!outputPorts.length) throw new Error('A component needs at least one output');

    const definition = {
      name: String(name),
      nodes: clone(nodes.filter(node => selected.has(node.id))),
      wires: clone(wires.filter(wire => selected.has(wire.from.node) && selected.has(wire.to.node))),
      inputs: inputPorts.map(port => port.toggle !== undefined
        ? { label: port.label, toggle: port.toggle }
        : port.inputBit
          ? { label: port.label, inputBit: clone(port.inputBit) }
          : { label: port.label, targets: clone(port.targets) }),
      outputs: outputPorts.map(port => port.from
        ? { label: port.label, from: clone(port.from) }
        : { label: port.label, to: clone(port.to) })
    };
    const sourceToInput = new Map();
    inputPorts.forEach((port, pin) => { if (port.source) sourceToInput.set(endpointKey(port.source), pin); });
    const sourceToOutput = new Map();
    outputPorts.forEach((port, pin) => { if (port.from) sourceToOutput.set(endpointKey(port.from), pin); });
    const connectedInputs = new Set();
    const resultWires = [];
    wires.forEach(wire => {
      const fromSelected = selected.has(wire.from.node);
      const toSelected = selected.has(wire.to.node);
      if (fromSelected && toSelected) return;
      const copy = clone(wire);
      if (!fromSelected && toSelected) {
        const pin = sourceToInput.get(endpointKey(wire.from));
        if (pin === undefined) throw new Error('A boundary input is missing');
        if (connectedInputs.has(pin)) return;
        connectedInputs.add(pin);
        copy.to = { node: groupNode.id, pin };
      } else if (fromSelected && !toSelected) {
        const pin = sourceToOutput.get(endpointKey(wire.from));
        if (pin === undefined) throw new Error('A boundary output is missing');
        copy.from = { node: groupNode.id, pin };
      }
      resultWires.push(copy);
    });
    // Collapsing a nonconvex selection can introduce a dependency cycle.
    if (resultWires.some(wire => wire.from.node === groupNode.id && wouldCreateCycle(resultWires, wire.from.node, wire.to.node))) {
      throw new Error('Grouping this selection would create a cycle');
    }
    const resultNodes = [];
    let inserted = false;
    nodes.forEach(node => {
      if (selected.has(node.id)) {
        if (!inserted) {
          resultNodes.push({ ...clone(groupNode), definition });
          inserted = true;
        }
      } else resultNodes.push(clone(node));
    });
    return { definition, nodes: resultNodes, wires: resultWires };
  }

  const api = { inputCounts, normalizeInputValue, evaluateGate, evaluateCircuit, wouldCreateCycle, getInputCount, getOutputCount, createGroup, buildGroup };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LogicEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
