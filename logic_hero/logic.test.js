const test = require('node:test');
const assert = require('node:assert/strict');
const { inputCounts, normalizeInputValue, evaluateGate, evaluateCircuit, wouldCreateCycle, getInputCount, getOutputCount, createGroup, buildGroup } = require('./logic.js');

test('every gate follows its truth table', () => {
  const cases = [
    { input: [false, false], and: false, or: false, nand: true, xor: false, nor: true, xnor: true },
    { input: [false, true], and: false, or: true, nand: true, xor: true, nor: false, xnor: false },
    { input: [true, false], and: false, or: true, nand: true, xor: true, nor: false, xnor: false },
    { input: [true, true], and: true, or: true, nand: false, xor: false, nor: false, xnor: true }
  ];
  for (const row of cases) {
    for (const gate of ['and', 'or', 'nand', 'xor', 'nor', 'xnor']) {
      assert.equal(evaluateGate(gate, row.input), row[gate], `${gate} with ${row.input}`);
    }
  }
  assert.equal(evaluateGate('not', [false]), true);
  assert.equal(evaluateGate('not', [true]), false);
});

test('the example half adder propagates both inputs to the display', () => {
  const nodes = [
    { id: 'a', kind: 'toggle', value: false }, { id: 'b', kind: 'toggle', value: false },
    { id: 'sum', kind: 'xor' }, { id: 'carry', kind: 'and' }, { id: 'display', kind: 'display4' }
  ];
  const wire = (from, to, pin) => ({ from: { node: from }, to: { node: to, pin } });
  const wires = [wire('a', 'sum', 0), wire('b', 'sum', 1), wire('a', 'carry', 0), wire('b', 'carry', 1), wire('sum', 'display', 3), wire('carry', 'display', 2)];
  for (const [a, b, expected] of [[false, false, 0], [false, true, 1], [true, false, 1], [true, true, 2]]) {
    nodes[0].value = a;
    nodes[1].value = b;
    const { inputs } = evaluateCircuit(nodes, wires);
    const decimal = inputs.get('display').reduce((value, bit) => value * 2 + Number(bit), 0);
    assert.equal(decimal, expected);
  }
});

test('displays read high-to-low bits and unconnected inputs as zero', () => {
  for (const count of [4, 8]) {
    const nodes = [{ id: 'on', kind: 'toggle', value: true }, { id: 'display', kind: `display${count}` }];
    const wires = Array.from({ length: count }, (_, pin) => ({ from: { node: 'on' }, to: { node: 'display', pin } }));
    const allHigh = evaluateCircuit(nodes, wires).inputs.get('display');
    assert.equal(allHigh.reduce((value, bit) => value * 2 + Number(bit), 0), 2 ** count - 1);
    const highestOnly = evaluateCircuit(nodes, wires.slice(0, 1)).inputs.get('display');
    assert.equal(highestOnly.reduce((value, bit) => value * 2 + Number(bit), 0), 2 ** (count - 1));
  }
});

test('lightbulbs follow their input and default to off', () => {
  assert.equal(inputCounts.bulb, 1);
  const nodes = [
    { id: 'source', kind: 'toggle', value: false },
    { id: 'inverter', kind: 'not' },
    { id: 'bulb', kind: 'bulb' },
    { id: 'display', kind: 'display4' }
  ];
  const wire = (from, to, pin = 0) => ({ from: { node: from }, to: { node: to, pin } });
  const wires = [wire('source', 'inverter'), wire('inverter', 'bulb'), wire('inverter', 'display', 3)];

  let result = evaluateCircuit(nodes, wires);
  assert.deepEqual(result.inputs.get('bulb'), [true]);
  assert.equal(result.inputs.get('display')[3], true); // One output can feed both sinks.
  assert.equal(result.outputs.get('bulb'), false); // A lightbulb is a sink, not a source.

  nodes[0].value = true;
  result = evaluateCircuit(nodes, wires);
  assert.deepEqual(result.inputs.get('bulb'), [false]);
  assert.equal(result.inputs.get('display')[3], false);

  result = evaluateCircuit(nodes, wires.filter(item => item.to.node !== 'bulb'));
  assert.deepEqual(result.inputs.get('bulb'), [false]);
  result = evaluateCircuit(nodes, [wire('source', 'bulb')]);
  assert.deepEqual(result.inputs.get('bulb'), [true]);
  result = evaluateCircuit(nodes.filter(node => node.id !== 'source'), [wire('source', 'bulb')]);
  assert.deepEqual(result.inputs.get('bulb'), [false]);
});

test('unconnected inputs are low and cascaded gates update', () => {
  const nodes = [{ id: 'source', kind: 'toggle', value: false }, { id: 'not1', kind: 'not' }, { id: 'not2', kind: 'not' }, { id: 'gate', kind: 'nand' }];
  const wire = (from, to, pin = 0) => ({ from: { node: from }, to: { node: to, pin } });
  const wires = [wire('source', 'not1'), wire('not1', 'not2'), wire('not2', 'gate')];
  let result = evaluateCircuit(nodes, wires);
  assert.equal(result.outputs.get('not1'), true);
  assert.equal(result.outputs.get('not2'), false);
  assert.equal(result.outputs.get('gate'), true); // The other NAND input is unconnected.
  nodes[0].value = true;
  result = evaluateCircuit(nodes, wires);
  assert.equal(result.outputs.get('not1'), false);
  assert.equal(result.outputs.get('not2'), true);
  assert.equal(result.outputs.get('gate'), true);
});

test('the page contains every component and referenced control', () => {
  const fs = require('node:fs');
  const html = fs.readFileSync(`${__dirname}/index.html`, 'utf8');
  const app = fs.readFileSync(`${__dirname}/app.js`, 'utf8');
  for (const [, id] of app.matchAll(/document\.getElementById\('([^']+)'\)/g)) {
    assert.ok(html.includes(`id="${id}"`), `Missing control: ${id}`);
  }
  for (const kind of ['toggle', 'input4', 'input8', 'not', 'and', 'or', 'nand', 'xor', 'nor', 'xnor', 'display4', 'display8', 'bulb']) {
    assert.ok(html.includes(`data-add="${kind}"`), `Missing component: ${kind}`);
  }
  assert.ok(html.indexOf('src="logic.js"') < html.indexOf('src="app.js"'));
});

test('connections that introduce feedback are rejected', () => {
  const wire = (from, to) => ({ from: { node: from }, to: { node: to, pin: 0 } });
  const wires = [wire('a', 'b'), wire('b', 'c')];
  assert.equal(wouldCreateCycle(wires, 'a', 'a'), true);
  assert.equal(wouldCreateCycle(wires, 'c', 'a'), true);
  assert.equal(wouldCreateCycle(wires, 'a', 'c'), false);
  assert.equal(wouldCreateCycle(wires, 'c', 'd'), false);
});

const wire = (from, fromPin, to, toPin) => ({ from: { node: from, pin: fromPin }, to: { node: to, pin: toPin } });

function halfAdderDefinition() {
  return {
    id: 'half-adder', name: 'Half adder',
    nodes: [{ id: 'sum', kind: 'xor' }, { id: 'carry', kind: 'and' }], wires: [],
    inputs: [
      { label: 'A', targets: [{ node: 'sum', pin: 0 }, { node: 'carry', pin: 0 }] },
      { label: 'B', targets: [{ node: 'sum', pin: 1 }, { node: 'carry', pin: 1 }] }
    ],
    outputs: [{ label: 'Sum', from: { node: 'sum', pin: 0 } }, { label: 'Carry', from: { node: 'carry', pin: 0 } }]
  };
}

test('multi-output custom components compose into a nested full adder', () => {
  const half = halfAdderDefinition();
  const full = {
    name: 'Full adder',
    nodes: [
      { id: 'first', kind: 'custom', definition: half },
      { id: 'second', kind: 'custom', definition: half },
      { id: 'carry-or', kind: 'or' }
    ],
    wires: [
      wire('first', 0, 'second', 0), wire('first', 1, 'carry-or', 0),
      wire('second', 1, 'carry-or', 1)
    ],
    inputs: [
      { label: 'A', targets: [{ node: 'first', pin: 0 }] },
      { label: 'B', targets: [{ node: 'first', pin: 1 }] },
      { label: 'Cin', targets: [{ node: 'second', pin: 1 }] }
    ],
    outputs: [{ label: 'Sum', from: { node: 'second', pin: 0 } }, { label: 'Cout', from: { node: 'carry-or', pin: 0 } }]
  };
  const nodes = [
    { id: 'a', kind: 'toggle' }, { id: 'b', kind: 'toggle' }, { id: 'c', kind: 'toggle' },
    { id: 'adder', kind: 'custom', definition: full }, { id: 'sum-bulb', kind: 'bulb' }, { id: 'carry-bulb', kind: 'bulb' }
  ];
  const wires = [
    { from: { node: 'a' }, to: { node: 'adder', pin: 0 } }, wire('b', 0, 'adder', 1), wire('c', 0, 'adder', 2),
    wire('adder', 0, 'sum-bulb', 0), wire('adder', 1, 'carry-bulb', 0)
  ];
  assert.equal(getInputCount(nodes[3]), 3);
  assert.equal(getOutputCount(nodes[3]), 2);
  assert.equal(getOutputCount(nodes[4]), 0);
  for (let a = 0; a <= 1; a++) for (let b = 0; b <= 1; b++) for (let c = 0; c <= 1; c++) {
    nodes[0].value = a; nodes[1].value = b; nodes[2].value = c;
    const result = evaluateCircuit(nodes, wires);
    const sum = Boolean((a + b + c) % 2), carry = a + b + c >= 2;
    assert.deepEqual(result.outputPins.get('adder'), [sum, carry]);
    assert.equal(result.outputs.get('adder'), sum); // Legacy output is port zero.
    assert.deepEqual(result.inputs.get('sum-bulb'), [sum]);
    assert.deepEqual(result.inputs.get('carry-bulb'), [carry]);
    assert.deepEqual(result.outputPins.get('sum-bulb'), []);
  }
});

test('custom toggle and target inputs are independent, low by default, and sink pins can be outputs', () => {
  const definition = {
    name: 'Override and observe',
    nodes: [{ id: 'switch', kind: 'toggle', value: true }, { id: 'or', kind: 'or' }, { id: 'bulb', kind: 'bulb' }],
    wires: [wire('switch', 0, 'or', 0), wire('or', 0, 'bulb', 0)],
    inputs: [{ label: 'Switch', toggle: 'switch' }, { label: 'B', targets: [{ node: 'or', pin: 1 }] }],
    outputs: [{ label: 'Gate', from: { node: 'or' } }, { label: 'Bulb input', to: { node: 'bulb', pin: 0 } }]
  };
  const nodes = [{ id: 'source', kind: 'toggle', value: true }, { id: 'one', kind: 'custom', definition }, { id: 'two', kind: 'custom', definition }];
  const wires = [wire('source', 0, 'one', 1)];
  const first = evaluateCircuit(nodes, wires);
  assert.deepEqual(first.outputPins.get('one'), [true, true]);
  assert.deepEqual(first.outputPins.get('two'), [false, false]); // Unconnected custom inputs override the saved toggle to low.
  assert.equal(definition.nodes[0].value, true); // Shared definition was not mutated.
  nodes[0].value = false;
  assert.deepEqual(evaluateCircuit(nodes, wires).outputPins.get('one'), [false, false]);
  const recursive = { name: 'Recursive', nodes: [], wires: [], inputs: [], outputs: [{ label: 'Out', from: { node: 'self', pin: 0 } }] };
  recursive.nodes.push({ id: 'self', kind: 'custom', definition: recursive });
  assert.throws(() => evaluateCircuit([{ id: 'r', kind: 'custom', definition: recursive }], []), /recursive/i);
});

test('grouping shares boundary inputs and preserves all output pins and fan-out', () => {
  const nodes = [
    { id: 'a', kind: 'toggle', value: false }, { id: 'b', kind: 'toggle', value: false },
    { id: 'sum', kind: 'xor' }, { id: 'carry', kind: 'and' },
    { id: 'display', kind: 'display4' }, { id: 'bulb', kind: 'bulb' }
  ];
  const wires = [
    wire('a', 0, 'sum', 0), wire('a', 0, 'carry', 0),
    wire('b', 0, 'sum', 1), wire('b', 0, 'carry', 1),
    wire('sum', 0, 'display', 3), wire('carry', 0, 'display', 2), wire('carry', 0, 'bulb', 0)
  ];
  const choices = createGroup(nodes, wires, ['sum', 'carry']);
  assert.equal(choices.inputs.length, 2);
  assert.equal(choices.inputs[0].label, 'From Switch [a] · output');
  assert.equal(choices.inputs[1].label, 'From Switch [b] · output');
  assert.deepEqual(choices.inputs[0].targets, [{ node: 'sum', pin: 0 }, { node: 'carry', pin: 0 }]);
  assert.ok(choices.inputs.every(port => port.required && port.selected));
  assert.ok(choices.outputs.every(port => port.required && port.selected));
  const chosenInputs = choices.inputs.map((port, i) => ({ ...port, label: `Input ${i}` }));
  const chosenOutputs = choices.outputs.map((port, i) => ({ ...port, label: `Result ${i}` }));
  const result = buildGroup('Half adder', nodes, wires, ['sum', 'carry'], chosenInputs, chosenOutputs, { id: 'group', kind: 'custom', x: 20, y: 30 });
  assert.deepEqual(result.definition.inputs.map(port => port.label), ['Input 0', 'Input 1']);
  assert.deepEqual(result.definition.outputs.map(port => port.label), ['Result 0', 'Result 1']);
  assert.equal(result.wires.length, 5); // Two inputs; sum once; carry twice.
  assert.deepEqual(result.wires.filter(item => item.from.node === 'group').map(item => item.from.pin), [0, 1, 1]);
  for (let a = 0; a <= 1; a++) for (let b = 0; b <= 1; b++) {
    nodes[0].value = a; nodes[1].value = b;
    result.nodes.find(node => node.id === 'a').value = a;
    result.nodes.find(node => node.id === 'b').value = b;
    const before = evaluateCircuit(nodes, wires);
    const after = evaluateCircuit(result.nodes, result.wires);
    assert.deepEqual(after.inputs.get('display'), before.inputs.get('display'));
    assert.deepEqual(after.inputs.get('bulb'), before.inputs.get('bulb'));
  }
  nodes[2].kind = 'or';
  wires[0].from.node = 'changed';
  assert.equal(result.definition.nodes[0].kind, 'xor');
  assert.equal(result.wires[0].from.node, 'a');
  result.nodes.find(node => node.id === 'a').value = 'changed';
  assert.notEqual(nodes[0].value, 'changed');
});

test('group candidates expose optional toggles, unconnected pins and sink inputs', () => {
  const nodes = [
    { id: 't', kind: 'toggle', label: 'Switch', value: true }, { id: 'gate', kind: 'and' },
    { id: 'bulb', kind: 'bulb' }, { id: 'display', kind: 'display4' }
  ];
  const wires = [wire('t', 0, 'gate', 0), wire('gate', 0, 'bulb', 0), wire('gate', 0, 'display', 3)];
  const candidates = createGroup(nodes, wires, nodes.map(node => node.id));
  assert.deepEqual(candidates.inputs.map(port => [port.toggle || port.targets[0].node, port.selected]), [
    ['t', true], ['gate', true], ['display', false], ['display', false], ['display', false]
  ]);
  const sinkOutputs = candidates.outputs.filter(port => port.to);
  assert.deepEqual(sinkOutputs.map(port => port.selected), [true, false, false, false, true]);
  assert.equal(candidates.inputs.find(port => port.targets?.[0].node === 'gate').label, 'AND gate [gate] · input B');
  assert.equal(sinkOutputs[1].label, '4-bit display [display] · bit 3 · observed');
  assert.equal(sinkOutputs[4].label, '4-bit display [display] · bit 0 · observed');
  const zeroInput = buildGroup('Fixed circuit', nodes, wires, nodes.map(node => node.id), [], [sinkOutputs[0]], { id: 'g', kind: 'custom', x: 0, y: 0 });
  assert.equal(zeroInput.definition.inputs.length, 0);
  assert.deepEqual(evaluateCircuit(zeroInput.nodes, zeroInput.wires).outputPins.get('g'), [false]);
  assert.throws(() => buildGroup('Bad', nodes, wires, nodes.map(node => node.id), [], [], { id: 'g', kind: 'custom' }), /at least one output/i);
});

test('grouping validates boundaries and rejects a nonconvex selection that creates a cycle', () => {
  const nodes = [
    { id: 'a', kind: 'toggle' }, { id: 'b', kind: 'not' }, { id: 'c', kind: 'not' }, { id: 'bulb', kind: 'bulb' }
  ];
  const wires = [wire('a', 0, 'b', 0), wire('b', 0, 'c', 0), wire('c', 0, 'bulb', 0)];
  const selected = ['a', 'c'];
  const candidates = createGroup(nodes, wires, selected);
  const chosenInputs = candidates.inputs.filter(item => item.selected);
  const chosenOutputs = candidates.outputs.filter(item => item.selected);
  assert.throws(() => buildGroup('Bad', nodes, wires, selected, [], chosenOutputs, { id: 'g', kind: 'custom' }), /required boundary input/i);
  assert.throws(() => buildGroup('Bad', nodes, wires, selected, chosenInputs, [], { id: 'g', kind: 'custom' }), /required boundary output/i);
  assert.throws(() => buildGroup('Bad', nodes, wires, selected, chosenInputs, chosenOutputs, { id: 'g', kind: 'custom' }), /cycle/i);
});

test('grouping preserves a nonzero external source pin', () => {
  const nodes = [
    { id: 'a', kind: 'toggle', value: false }, { id: 'b', kind: 'toggle', value: false },
    { id: 'half', kind: 'custom', definition: halfAdderDefinition() },
    { id: 'invert', kind: 'not' }, { id: 'out', kind: 'bulb' }
  ];
  const wires = [wire('a', 0, 'half', 0), wire('b', 0, 'half', 1), wire('half', 1, 'invert', 0), wire('invert', 0, 'out', 0)];
  const choices = createGroup(nodes, wires, ['invert']);
  assert.deepEqual(choices.inputs[0].source, { node: 'half', pin: 1 });
  assert.equal(choices.inputs[0].label, 'From Half adder [half] · output Carry');
  const result = buildGroup('Invert carry', nodes, wires, ['invert'], choices.inputs, choices.outputs, { id: 'g', kind: 'custom' });
  assert.deepEqual(result.wires.find(item => item.to.node === 'g').from, { node: 'half', pin: 1 });
  for (let a = 0; a <= 1; a++) for (let b = 0; b <= 1; b++) {
    nodes[0].value = a; nodes[1].value = b;
    result.nodes[0].value = a; result.nodes[1].value = b;
    assert.deepEqual(evaluateCircuit(result.nodes, result.wires).inputs.get('out'), evaluateCircuit(nodes, wires).inputs.get('out'));
  }
});

test('group choice labels distinguish identical gate kinds and custom ports', () => {
  const nodes = [
    { id: 'left', kind: 'and' }, { id: 'right', kind: 'and' },
    { id: 'adder', kind: 'custom', definition: halfAdderDefinition() }
  ];
  const choices = createGroup(nodes, [], nodes.map(node => node.id));
  assert.deepEqual(choices.inputs.map(port => port.label), [
    'AND gate [left] · input A', 'AND gate [left] · input B',
    'AND gate [right] · input A', 'AND gate [right] · input B',
    'Half adder [adder] · input A', 'Half adder [adder] · input B'
  ]);
  assert.deepEqual(choices.outputs.slice(-2).map(port => port.label), [
    'Half adder [adder] · output Sum', 'Half adder [adder] · output Carry'
  ]);
});

test('an exposed switch becomes a low unconnected input, while a hidden switch keeps its value', () => {
  const nodes = [{ id: 'switch', kind: 'toggle', value: true }, { id: 'bulb', kind: 'bulb' }];
  const wires = [wire('switch', 0, 'bulb', 0)];
  const choices = createGroup(nodes, wires, ['switch']);
  const group = { id: 'group', kind: 'custom' };
  assert.deepEqual(evaluateCircuit(nodes, wires).inputs.get('bulb'), [true]);
  const exposed = buildGroup('Exposed switch', nodes, wires, ['switch'], choices.inputs, choices.outputs, group);
  assert.deepEqual(evaluateCircuit(exposed.nodes, exposed.wires).inputs.get('bulb'), [false]);
  const fixed = buildGroup('Fixed switch', nodes, wires, ['switch'], [], choices.outputs, group);
  assert.deepEqual(evaluateCircuit(fixed.nodes, fixed.wires).inputs.get('bulb'), [true]);
});

test('grouping and evaluating an existing custom component retains its nested definition', () => {
  const half = halfAdderDefinition();
  const nodes = [
    { id: 'a', kind: 'toggle', value: true }, { id: 'b', kind: 'toggle', value: true },
    { id: 'h', kind: 'custom', definition: half }, { id: 'out', kind: 'bulb' }
  ];
  const wires = [wire('a', 0, 'h', 0), wire('b', 0, 'h', 1), wire('h', 1, 'out', 0)];
  const candidates = createGroup(nodes, wires, ['h']);
  const result = buildGroup('Wrapper', nodes, wires, ['h'], candidates.inputs.filter(port => port.selected), candidates.outputs.filter(port => port.selected), { id: 'wrapper', kind: 'custom' });
  assert.deepEqual(evaluateCircuit(result.nodes, result.wires).inputs.get('out'), [true]);
  half.nodes[1].kind = 'xor';
  assert.deepEqual(evaluateCircuit(result.nodes, result.wires).inputs.get('out'), [true]);
});

test('numeric inputs normalize finite numbers and numeric strings, truncating and clamping', () => {
  for (const [kind, max] of [['input4', 15], ['input8', 255]]) {
    for (const value of [undefined, null, '', '   ', 'nope', '1.2.3', NaN, Infinity, -Infinity, 'Infinity', {}, [], true]) {
      assert.equal(normalizeInputValue(kind, value), 0, `${kind}: ${String(value)}`);
    }
    for (const [value, expected] of [
      [0, 0], [1.9, 1], ['  12.9  ', 12], [-1.9, 0], ['-100', 0],
      [max - 0.1, max - 1], [max, max], [max + 0.9, max], [1e20, max]
    ]) assert.equal(normalizeInputValue(kind, value), expected, `${kind}: ${value}`);
  }
  assert.equal(normalizeInputValue('toggle', 10), 0);
});

test('numeric inputs have MSB-first output pins and preserve legacy port zero outputs', () => {
  for (const width of [4, 8]) {
    const kind = `input${width}`;
    const node = { id: 'number', kind, value: 0 };
    assert.equal(inputCounts[kind], 0);
    assert.equal(getInputCount(node), 0);
    assert.equal(getOutputCount(node), width);
    for (let value = 0; value < 2 ** width; value++) {
      node.value = value;
      const result = evaluateCircuit([node], []);
      const expected = Array.from({ length: width }, (_, pin) => Boolean(value & (1 << (width - 1 - pin))));
      assert.deepEqual(result.inputs.get('number'), []);
      assert.deepEqual(result.outputPins.get('number'), expected, `${kind}: ${value}`);
      assert.equal(result.outputs.get('number'), expected[0]);
    }
    for (const [value, expected] of [[-1, 0], [3.9, 3], ['5.8', 5], [2 ** width, 2 ** width - 1], [Infinity, 0]]) {
      node.value = value;
      const pins = evaluateCircuit([node], []).outputPins.get('number');
      assert.equal(pins.reduce((result, bit) => result * 2 + Number(bit), 0), expected);
      assert.equal(node.value, value); // Evaluation must not mutate the saved value.
    }
  }
});

test('numeric source bits wire directly to displays, with omitted source pins meaning zero', () => {
  for (const width of [4, 8]) {
    const nodes = [
      { id: 'number', kind: `input${width}`, value: 0 },
      { id: 'display', kind: `display${width}` }, { id: 'bulb', kind: 'bulb' }
    ];
    const wires = Array.from({ length: width }, (_, pin) => pin === 0
      ? { from: { node: 'number' }, to: { node: 'display', pin } }
      : wire('number', pin, 'display', pin));
    wires.push(wire('number', width - 1, 'bulb', 0));
    for (const value of [0, 1, 2 ** (width - 1), 2 ** width - 1, 2 ** width + 7, 5.7]) {
      nodes[0].value = value;
      const result = evaluateCircuit(nodes, wires);
      const expected = normalizeInputValue(`input${width}`, value);
      const display = result.inputs.get('display');
      assert.equal(display.reduce((number, bit) => number * 2 + Number(bit), 0), expected);
      assert.equal(result.outputs.get('number'), display[0]);
      assert.deepEqual(result.inputs.get('bulb'), [Boolean(expected & 1)]);
    }
  }
});

test('grouping numeric sources exposes independent optional bits and retains hidden saved bits', () => {
  const nodes = [
    { id: 'number', kind: 'input4', label: 'Data', value: 0b1010 },
    { id: 'display', kind: 'display4' }, { id: 'msb-bulb', kind: 'bulb' }, { id: 'lsb-bulb', kind: 'bulb' }
  ];
  const wires = [
    { from: { node: 'number' }, to: { node: 'display', pin: 0 } },
    wire('number', 1, 'display', 1), wire('number', 2, 'display', 2), wire('number', 3, 'display', 3),
    wire('number', 0, 'msb-bulb', 0), wire('number', 3, 'lsb-bulb', 0)
  ];
  const choices = createGroup(nodes, wires, ['number']);
  assert.deepEqual(choices.inputs.map(port => port.inputBit), [0, 1, 2, 3].map(pin => ({ node: 'number', pin })));
  assert.deepEqual(choices.inputs.map(port => port.label), [3, 2, 1, 0].map(bit => `Data (4-bit input) [number] · bit ${bit}`));
  assert.ok(choices.inputs.every(port => port.selected && !port.required));
  assert.deepEqual(choices.outputs.map(port => port.label), [3, 2, 1, 0].map(bit => `Data (4-bit input) [number] · output bit ${bit}`));
  assert.ok(choices.outputs.every(port => port.selected && port.required));

  const exposed = [
    { inputBit: { node: 'number', pin: 3 }, label: 'Low bit' },
    { inputBit: { node: 'number', pin: 0 }, label: 'High bit' }
  ];
  const outputOrder = [choices.outputs[3], choices.outputs[1], choices.outputs[0], choices.outputs[2]];
  const groupNode = { id: 'group', kind: 'custom' };
  const grouped = buildGroup('Number', nodes, wires, ['number'], exposed, outputOrder, groupNode);
  assert.deepEqual(grouped.definition.inputs, exposed.map(port => ({ label: port.label, inputBit: port.inputBit })));
  assert.deepEqual(grouped.wires.map(item => item.from.pin), [2, 1, 3, 0, 2, 0]);
  assert.deepEqual(evaluateCircuit(grouped.nodes, grouped.wires).inputs.get('display'), [false, false, true, false]);

  const drivers = [{ id: 'high', kind: 'toggle' }, { id: 'low', kind: 'toggle' }];
  const driverWires = [wire('low', 0, 'group', 0), wire('high', 0, 'group', 1)];
  for (const high of [false, true]) for (const low of [false, true]) {
    drivers[0].value = high;
    drivers[1].value = low;
    const result = evaluateCircuit([...drivers, ...grouped.nodes], [...driverWires, ...grouped.wires]);
    assert.deepEqual(result.inputs.get('display'), [high, false, true, low]);
    assert.deepEqual(result.inputs.get('msb-bulb'), [high]);
    assert.deepEqual(result.inputs.get('lsb-bulb'), [low]);
  }
  assert.equal(nodes[0].value, 0b1010);
  assert.equal(grouped.definition.nodes[0].value, 0b1010);
  exposed[0].inputBit.pin = 2;
  assert.equal(grouped.definition.inputs[0].inputBit.pin, 3);

  const fixed = buildGroup('Fixed', nodes, wires, ['number'], [], outputOrder, groupNode);
  assert.deepEqual(evaluateCircuit(fixed.nodes, fixed.wires).inputs.get('display'), [true, false, true, false]);
  for (const invalid of [
    [{ inputBit: { node: 'number', pin: 4 } }],
    [{ inputBit: { node: 'number' } }],
    [{ inputBit: { node: 'number', pin: '0' } }],
    [{ inputBit: { node: 'other', pin: 0 } }],
    [choices.inputs[0], choices.inputs[0]]
  ]) assert.throws(() => buildGroup('Invalid', nodes, wires, ['number'], invalid, outputOrder, groupNode), /invalid or duplicate input/i);
});

test('grouped numeric bits propagate through internal wires to observed display outputs', () => {
  const nodes = [{ id: 'number', kind: 'input4', value: 0b1010 }, { id: 'display', kind: 'display4' }];
  const wires = Array.from({ length: 4 }, (_, pin) => wire('number', pin, 'display', pin));
  const selected = ['number', 'display'];
  const choices = createGroup(nodes, wires, selected);
  const observed = choices.outputs.filter(port => port.to);
  const group = buildGroup('Observed', nodes, wires, selected, [choices.inputs[0], choices.inputs[3]], observed, { id: 'group', kind: 'custom' });
  assert.deepEqual(evaluateCircuit(group.nodes, group.wires).outputPins.get('group'), [false, false, true, false]);
  const on = { id: 'on', kind: 'toggle', value: true };
  const result = evaluateCircuit([on, ...group.nodes], [wire('on', 0, 'group', 0), wire('on', 0, 'group', 1)]);
  assert.deepEqual(result.outputPins.get('group'), [true, false, true, true]);
});

test('group boundaries distinguish numeric source bits and retain source pins and fan-out', () => {
  const nodes = [
    { id: 'number', kind: 'input8', value: 0b10000001 },
    { id: 'and', kind: 'and' }, { id: 'or', kind: 'or' },
    { id: 'and-bulb', kind: 'bulb' }, { id: 'or-bulb', kind: 'bulb' }
  ];
  const wires = [
    wire('number', 7, 'and', 0), { from: { node: 'number' }, to: { node: 'and', pin: 1 } },
    wire('number', 7, 'or', 0), wire('number', 1, 'or', 1),
    wire('and', 0, 'and-bulb', 0), wire('or', 0, 'or-bulb', 0)
  ];
  const selected = ['and', 'or'];
  const choices = createGroup(nodes, wires, selected);
  assert.deepEqual(choices.inputs.map(port => port.source.pin), [7, 0, 1]);
  assert.deepEqual(choices.inputs.map(port => port.label), [
    'From 8-bit input [number] · output bit 0', 'From 8-bit input [number] · output bit 7',
    'From 8-bit input [number] · output bit 6'
  ]);
  assert.deepEqual(choices.inputs[0].targets, [{ node: 'and', pin: 0 }, { node: 'or', pin: 0 }]);
  const result = buildGroup('Gates', nodes, wires, selected, choices.inputs, choices.outputs, { id: 'group', kind: 'custom' });
  assert.deepEqual(result.wires.filter(item => item.to.node === 'group').map(item => item.from.pin), [7, undefined, 1]);
  for (const value of [0, 1, 64, 128, 129, 255]) {
    nodes[0].value = value;
    result.nodes.find(node => node.id === 'number').value = value;
    const before = evaluateCircuit(nodes, wires);
    const after = evaluateCircuit(result.nodes, result.wires);
    assert.deepEqual(after.inputs.get('and-bulb'), before.inputs.get('and-bulb'));
    assert.deepEqual(after.inputs.get('or-bulb'), before.inputs.get('or-bulb'));
  }
});

test('numeric bit overrides propagate through nested groups without mutating shared definitions', () => {
  const source = { id: 'number', kind: 'input8', value: 0b10110110 };
  const initial = createGroup([source], [], ['number']);
  const inner = buildGroup('Inner', [source], [], ['number'], [initial.inputs[0], initial.inputs[7]], initial.outputs, { id: 'inner', kind: 'custom' });
  const wrapperChoices = createGroup(inner.nodes, inner.wires, ['inner']);
  const wrapper = buildGroup('Outer', inner.nodes, inner.wires, ['inner'], wrapperChoices.inputs, wrapperChoices.outputs, { id: 'outer', kind: 'custom' });
  assert.equal(getInputCount(wrapper.nodes[0]), 2);
  assert.equal(getOutputCount(wrapper.nodes[0]), 8);
  const nodes = [
    { id: 'on', kind: 'toggle', value: true },
    { id: 'one', kind: 'custom', definition: wrapper.definition },
    { id: 'two', kind: 'custom', definition: wrapper.definition }
  ];
  const wires = [wire('on', 0, 'one', 0), wire('on', 0, 'two', 1)];
  const result = evaluateCircuit(nodes, wires);
  assert.deepEqual(result.outputPins.get('one'), [true, false, true, true, false, true, true, false]);
  assert.deepEqual(result.outputPins.get('two'), [false, false, true, true, false, true, true, true]);
  assert.equal(result.outputs.get('one'), true);
  assert.equal(result.outputs.get('two'), false);
  assert.equal(inner.definition.nodes[0].value, 0b10110110);
  assert.equal(wrapper.definition.nodes[0].definition.nodes[0].value, 0b10110110);
});
