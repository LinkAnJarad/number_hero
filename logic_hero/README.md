# logiclab

A small, dependency-free logic gate playground. Open `index.html` in a modern browser; no server or installation is needed.

- Tap a component in the toolkit to add it. Drag a block to move it, or focus its header and use the arrow keys.
- Tap an output port and then an input port to connect them. An input can have one wire; outputs can feed multiple inputs.
- Flip switches to change signals. Green wires are on; gray wires are off.
- Connect a signal to a lightbulb to see it light up when the signal is on. An unconnected lightbulb is off.
- The 4-bit and 8-bit displays show an unsigned decimal value and its binary representation. Pins run from the most significant bit at the top to bit 0 at the bottom. Unconnected inputs are 0.
- The 4-bit and 8-bit inputs provide the reverse: enter a decimal value (0–15 or 0–255) and connect their individual output bits to your circuit. The binary value is shown on the block, with the most significant output at the top. Values outside the range are clamped; an empty field outputs 0.
- Select a wire and choose **Delete wire** to remove it, or remove a block with its × button. **Clear** empties the canvas; **Reset example** restores the half-adder.
- Feedback loops are not supported.

## Create a custom component

1. Build a circuit and select **Create component** above the canvas. Select the blocks to combine, or choose **Select all**.
2. Choose **Choose pins**. Give the component a name, select the signals to expose as inputs and outputs, and optionally rename the pins. Switches and numeric input bits inside the selection can become inputs; lightbulbs and display bits can provide outputs. New unconnected input pins start low, even if they replace an active switch or number bit. Deselect a switch or number bit to keep its current value inside the component; unselected, unconnected inputs are low.
3. Choose **Save component**. The selected blocks become one block, and a copy appears under **Your components**. Add as many copies as you like, or combine custom components into larger ones.

For example, select the XOR and AND gates in the initial half-adder: their two shared switch connections become two inputs, and the sum and carry become two outputs. A full adder can similarly have three inputs and two outputs.

Existing wires that cross the selection are retained, so their corresponding pins are required. If several selected inputs share the same external output, they share one component input. You can also expose unused gate inputs and internal output signals. If grouping would turn connections through unselected blocks into a feedback loop, include those blocks in the selection or select a different group.

Custom components are saved for the current browser tab, including across a refresh when session storage is available; they are lost when the tab closes. Clearing or resetting the canvas does not remove them. Removing one from the library does not affect copies already on the canvas. The canvas itself is not saved across refreshes.

To run the tests with Node.js, use `node logic.test.js` and `node app.test.js`. The latter exercises the interface event handlers using a lightweight DOM double, not a real browser.
