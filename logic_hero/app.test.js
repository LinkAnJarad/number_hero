// Exercise the app's event handlers with a small DOM double; no browser dependencies needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const engine = require('./logic.js');

function decode(value) {
  return value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

class Element {
  constructor() {
    this.dataset = {};
    this.style = {};
    this.attributes = {};
    this.listeners = {};
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.textContent = '';
    this.clientWidth = 820;
    this.clientHeight = 570;
    this.offsetWidth = 148;
    this.offsetHeight = 126;
    this.scrollLeft = 0;
    this.scrollTop = 0;
    const classes = new Set();
    this.classList = {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      contains: name => classes.has(name),
      toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name)
    };
  }
  addEventListener(name, handler) { (this.listeners[name] ||= []).push(handler); }
  dispatch(name, event = {}) {
    event.type ||= name;
    event.target ||= this;
    event.preventDefault ||= () => {};
    (this.listeners[name] || []).forEach(handler => handler(event));
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name]; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 44, height: 44, right: 820, bottom: 570 }; }
  closest(selector) {
    if (selector === '.node') return this.node || null;
    if (selector === '[data-action]') return this.dataset.action ? this : null;
    if (selector === '[data-port]') return this.dataset.port ? this : null;
    if (selector === '[data-custom-id]') return this.dataset.customId ? this : null;
    if (selector === '[data-remove-custom]') return this.dataset.removeCustom ? this : null;
    if (selector === '[data-wire-id]') return this.dataset.wireId ? this : null;
    if (selector.includes('input') && this.isEditable) return this;
    return null;
  }
  focus() {}
  scrollIntoView() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
  set innerHTML(value) { this.html = value; }
  get innerHTML() { return this.html || ''; }
}

class NodeElement extends Element {
  constructor(html) {
    super();
    this.dataset.nodeId = html.match(/data-node-id="([^"]+)"/)[1];
    this.node = this;
    this.parts = new Map();
    this.pins = [];
    const simple = (selector, action) => {
      const part = new Element();
      part.node = this;
      if (action) part.dataset.action = action;
      this.parts.set(selector, part);
      return part;
    };
    ['.node-output-state', '.bulb-state', '.switch-state', '.display-value', '.display-binary'].forEach(selector => simple(selector));
    simple('.switch', 'toggle');
    if (html.includes('data-action="set-number"')) {
      const field = simple('.number-value', 'set-number');
      field.value = html.match(/<input class="number-value"[^>]* value="([^"]*)"/)[1];
      field.isEditable = true;
      simple('.number-binary');
    }
    if (html.includes('data-action="select-group"')) {
      const choice = simple('.group-select', 'select-group');
      choice.querySelector = () => choice.caption ||= new Element();
    }
    for (const match of html.matchAll(/<button class="pin pin-(input|output)[^"]*"([^>]*)>/g)) {
      const attrs = match[2];
      const pin = new Element();
      pin.node = this;
      pin.dataset.port = match[1];
      pin.dataset.pinIndex = attrs.match(/data-pin-index="(\d+)"/)[1];
      pin.dataset.portLabel = decode(attrs.match(/data-port-label="([^"]*)"/)[1]);
      this.pins.push(pin);
    }
  }
  querySelectorAll(selector) {
    if (selector === '.pin-output') return this.pins.filter(pin => pin.dataset.port === 'output');
    if (selector === '.pin-input') return this.pins.filter(pin => pin.dataset.port === 'input');
    return [];
  }
  querySelector(selector) {
    const pin = selector.match(/^\.pin-(input|output)\[data-pin-index="(\d+)"\]$/);
    if (pin) return this.pins.find(item => item.dataset.port === pin[1] && item.dataset.pinIndex === pin[2]) || null;
    return this.parts.get(selector) || null;
  }
}

class NodeLayer extends Element {
  set innerHTML(value) {
    this.html = value;
    this.nodes = [...value.matchAll(/<article class="node [\s\S]*?<\/article>/g)].map(match => new NodeElement(match[0]));
  }
  get innerHTML() { return this.html || ''; }
  querySelector(selector) {
    const match = selector.match(/^\[data-node-id="([^"]+)"\](?: (.+))?$/);
    if (!match) return null;
    const node = this.nodes.find(item => item.dataset.nodeId === match[1]);
    return match[2] ? node?.querySelector(match[2]) || null : node || null;
  }
  querySelectorAll(selector) {
    if (selector === '.group-select') return this.nodes.map(node => node.querySelector(selector)).filter(Boolean);
    return this.nodes.flatMap(node => node.querySelectorAll(selector));
  }
}

class PinChoices extends Element {
  set innerHTML(value) {
    this.html = value;
    this.choices = [];
    for (const match of value.matchAll(/data-pin-choice="(\d+)"([^>]*)>[\s\S]*?<input class="group-pin-name"[^>]*value="([^"]*)"/g)) {
      const checkbox = new Element();
      checkbox.checked = /\bchecked\b/.test(match[2]);
      checkbox.disabled = /\bdisabled\b/.test(match[2]);
      const name = new Element();
      name.value = decode(match[3]);
      this.choices[Number(match[1])] = { checkbox, name };
    }
  }
  get innerHTML() { return this.html || ''; }
  querySelector(selector) {
    const match = selector.match(/^\[data-pin-(choice|name)="(\d+)"\]$/);
    return match ? this.choices[Number(match[2])]?.[match[1] === 'choice' ? 'checkbox' : 'name'] || null : null;
  }
}

function createApp(storage = new Map()) {
  const ids = [...fs.readFileSync(`${__dirname}/index.html`, 'utf8').matchAll(/id="([^"]+)"/g)].map(match => match[1]);
  const elements = Object.fromEntries(ids.map(id => [id, new Element()]));
  elements.nodes = new NodeLayer();
  elements.groupInputs = new PinChoices();
  elements.groupOutputs = new PinChoices();
  const libraryButtons = ['toggle', 'input4', 'input8', 'not', 'and', 'or', 'nand', 'xor', 'nor', 'xnor', 'bulb', 'display4', 'display8'].map(kind => {
    const element = new Element();
    element.dataset.add = kind;
    return element;
  });
  const document = new Element();
  document.activeElement = null;
  document.getElementById = id => elements[id];
  document.querySelectorAll = selector => selector === '[data-add]' ? libraryButtons : [];
  const window = {
    LogicEngine: engine,
    clearTimeout() {}, setTimeout() {},
    matchMedia: () => ({ matches: true }),
    addEventListener() {}, scrollBy() {}, innerHeight: 800
  };
  const sessionStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value)
  };
  vm.runInNewContext(fs.readFileSync(`${__dirname}/app.js`, 'utf8'), {
    window, document, sessionStorage, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, console
  }, { filename: 'app.js' });
  return { elements, storage, libraryButtons, document };
}

test('group gates, preserve their wires, connect a specific output, and restore the library', () => {
  const { elements: el, storage } = createApp();
  const node = id => el.nodes.querySelector(`[data-node-id="${id}"]`);
  const clickNode = target => el.nodes.dispatch('click', { target });
  assert.equal(node('n5').querySelector('.display-value').textContent, '02');
  assert.equal(node('n6').querySelector('.bulb-state').textContent, 'On');

  el.startGroup.dispatch('click');
  assert.equal(el.wires.getAttribute('aria-hidden'), 'true');
  assert.match(el.wires.innerHTML, /tabindex="-1"/);
  clickNode(node('n3').querySelector('.group-select'));
  clickNode(node('n4').querySelector('.group-select'));
  assert.equal(el.configureGroup.disabled, false);
  el.configureGroup.dispatch('click');
  assert.equal(el.groupDialog.open, true);
  assert.equal(el.groupInputs.choices.length, 2);
  assert.equal(el.groupOutputs.choices.length, 2);
  assert.ok(el.groupInputs.choices.every(item => item.checkbox.checked && item.checkbox.disabled));
  assert.ok(el.groupOutputs.choices.every(item => item.checkbox.checked && item.checkbox.disabled));
  el.componentName.value = 'Half <adder>';
  el.groupInputs.choices[0].name.value = 'A';
  el.groupInputs.choices[1].name.value = 'B';
  el.groupOutputs.choices[0].name.value = 'Sum';
  el.groupOutputs.choices[1].name.value = 'Carry';
  el.groupForm.dispatch('submit');
  assert.equal(el.groupDialog.open, false);
  assert.ok(node('n7'));
  assert.match(el.nodes.innerHTML, /Half &lt;adder&gt;/);
  assert.match(el.customLibrary.innerHTML, /Half &lt;adder&gt;/);
  assert.equal(el.wires.getAttribute('aria-hidden'), 'false');
  assert.match(el.wires.innerHTML, /aria-label="Wire from/);
  assert.equal(node('n5').querySelector('.display-value').textContent, '02');
  assert.equal(node('n6').querySelector('.bulb-state').textContent, 'On');
  assert.equal(node('n7').querySelector('.pin-output[data-pin-index="0"]').getAttribute('aria-label'), 'Sum output, low');
  assert.equal(node('n7').querySelector('.pin-output[data-pin-index="1"]').getAttribute('aria-label'), 'Carry output, high');

  // Rewire the bulb from carry to sum; the two outputs must remain independent.
  clickNode(node('n7').querySelector('.pin-output[data-pin-index="0"]'));
  clickNode(node('n6').querySelector('.pin-input[data-pin-index="0"]'));
  assert.equal(node('n6').querySelector('.bulb-state').textContent, 'Off');
  clickNode(node('n1').querySelector('.switch'));
  assert.equal(node('n6').querySelector('.bulb-state').textContent, 'On');
  assert.equal(node('n5').querySelector('.display-value').textContent, '01');

  const restored = createApp(storage).elements;
  assert.match(restored.customLibrary.innerHTML, /Half &lt;adder&gt;/);
  const id = restored.customLibrary.innerHTML.match(/data-custom-id="([^"]+)"/)[1];
  const add = new Element();
  add.dataset.customId = id;
  restored.customLibrary.dispatch('click', { target: add });
  assert.ok(restored.nodes.querySelector('[data-node-id="n7"]'));
  assert.equal(restored.nodes.querySelector('[data-node-id="n7"]').querySelectorAll('.pin-output').length, 2);
  const remove = new Element();
  remove.dataset.removeCustom = id;
  restored.customLibrary.dispatch('click', { target: remove });
  assert.ok(restored.nodes.querySelector('[data-node-id="n7"]')); // Existing instances are independent of the library.
  assert.doesNotMatch(createApp(storage).elements.customLibrary.innerHTML, /Half &lt;adder&gt;/);
});

test('number inputs drive matching displays and clamp edited values', () => {
  const { elements: el, libraryButtons, document } = createApp();
  const node = id => el.nodes.querySelector(`[data-node-id="${id}"]`);
  const clickNode = target => el.nodes.dispatch('click', { target });
  const add = kind => libraryButtons.find(button => button.dataset.add === kind).dispatch('click');
  el.clearButton.dispatch('click');
  add('input4'); add('display4'); add('input8'); add('display8');

  for (const [source, display, count] of [['n7', 'n8', 4], ['n9', 'n10', 8]]) {
    assert.equal(node(source).querySelectorAll('.pin-output').length, count);
    for (let index = 0; index < count; index++) {
      clickNode(node(source).querySelector(`.pin-output[data-pin-index="${index}"]`));
      clickNode(node(display).querySelector(`.pin-input[data-pin-index="${index}"]`));
    }
  }

  const four = node('n7').querySelector('.number-value');
  document.activeElement = four;
  four.value = '10';
  el.nodes.dispatch('input', { target: four });
  assert.equal(node('n7').querySelector('.number-binary').textContent, '1010');
  assert.equal(node('n8').querySelector('.display-value').textContent, '10');
  assert.equal(node('n7').querySelector('.pin-output[data-pin-index="0"]').getAttribute('aria-label'), '4-bit input bit 3, high');
  assert.equal(node('n7').querySelector('.pin-output[data-pin-index="1"]').getAttribute('aria-label'), '4-bit input bit 2, low');

  four.value = '99';
  el.nodes.dispatch('input', { target: four });
  assert.equal(four.value, '15');
  assert.equal(node('n8').querySelector('.display-value').textContent, '15');
  el.nodes.dispatch('change', { target: four });
  assert.equal(four.value, '15');
  four.value = '';
  el.nodes.dispatch('input', { target: four });
  assert.equal(four.value, ''); // Clearing the field remains possible while editing.
  assert.equal(node('n8').querySelector('.display-value').textContent, '00');
  el.nodes.dispatch('change', { target: four });
  assert.equal(four.value, '0');

  const eight = node('n9').querySelector('.number-value');
  document.activeElement = eight;
  eight.value = '173';
  el.nodes.dispatch('input', { target: eight });
  assert.equal(node('n9').querySelector('.number-binary').textContent, '10101101');
  assert.equal(node('n10').querySelector('.display-value').textContent, '173');

  let dragPrevented = false;
  el.nodes.dispatch('pointerdown', { target: eight, isPrimary: true, button: 0, preventDefault() { dragPrevented = true; } });
  assert.equal(dragPrevented, false);
  const wire = new Element();
  wire.dataset.wireId = el.wires.innerHTML.match(/data-wire-id="([^"]+)"/)[1];
  el.wires.dispatch('click', { target: wire });
  const wireCount = [...el.wires.innerHTML.matchAll(/data-wire-id=/g)].length;
  let keyPrevented = false;
  document.dispatch('keydown', { target: eight, key: 'Backspace', preventDefault() { keyPrevented = true; } });
  assert.equal(keyPrevented, false);
  assert.equal([...el.wires.innerHTML.matchAll(/data-wire-id=/g)].length, wireCount);
});

test('numeric input bits can be exposed or fixed when creating a component', () => {
  const { elements: el, libraryButtons, document } = createApp();
  const node = id => el.nodes.querySelector(`[data-node-id="${id}"]`);
  const clickNode = target => el.nodes.dispatch('click', { target });
  const add = kind => libraryButtons.find(button => button.dataset.add === kind).dispatch('click');
  el.clearButton.dispatch('click');
  add('input4'); add('display4');
  for (let pin = 0; pin < 4; pin++) {
    clickNode(node('n7').querySelector(`.pin-output[data-pin-index="${pin}"]`));
    clickNode(node('n8').querySelector(`.pin-input[data-pin-index="${pin}"]`));
  }
  const field = node('n7').querySelector('.number-value');
  document.activeElement = field;
  field.value = '10';
  el.nodes.dispatch('input', { target: field });
  assert.equal(node('n8').querySelector('.display-value').textContent, '10');

  el.startGroup.dispatch('click');
  clickNode(node('n7').querySelector('.group-select'));
  el.configureGroup.dispatch('click');
  assert.equal(el.groupInputs.choices.length, 4);
  assert.ok(el.groupOutputs.choices.every(choice => choice.checkbox.checked && choice.checkbox.disabled));
  el.groupInputs.choices[1].checkbox.checked = false;
  el.groupInputs.choices[2].checkbox.checked = false;
  el.componentName.value = 'Grouped number';
  el.groupForm.dispatch('submit');
  assert.equal(node('n9').querySelectorAll('.pin-input').length, 2);
  assert.equal(node('n8').querySelector('.display-value').textContent, '02');

  add('toggle');
  clickNode(node('n10').querySelector('.switch'));
  clickNode(node('n10').querySelector('.pin-output[data-pin-index="0"]'));
  clickNode(node('n9').querySelector('.pin-input[data-pin-index="0"]'));
  assert.equal(node('n8').querySelector('.display-value').textContent, '10');
});
