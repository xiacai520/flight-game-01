// Sky Courier — Aurora Run: keyboard and mouse state.
// One small object owns every control so the game loop and the menus
// read the same truth. Keys are tracked by their `code` value.

export function createInput() {
  const keys = new Set();
  const pressed = new Set(); // edge-triggered: keys pressed since last poll
  let mouseX = 0;
  let mouseY = 0;
  let mouseClicked = false;
  let mouseDown = false;

  function onKeyDown(event) {
    if (event.repeat) return;
    keys.add(event.code);
    pressed.add(event.code);
    // Keep the page from scrolling while the game owns the arrows/space.
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onMouseMove(event) {
    const rect = event.target.getBoundingClientRect();
    mouseX = event.clientX - rect.left;
    mouseY = event.clientY - rect.top;
  }

  function onMouseDown(event) {
    mouseDown = true;
    mouseClicked = true;
    const rect = event.target.getBoundingClientRect();
    mouseX = event.clientX - rect.left;
    mouseY = event.clientY - rect.top;
  }

  function onMouseUp() {
    mouseDown = false;
  }

  function attach(target) {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    target.addEventListener('mousemove', onMouseMove);
    target.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
  }

  return {
    attach,
    down(code) {
      return keys.has(code);
    },
    // True once per physical press; consumed by endOfFrame().
    wasPressed(code) {
      return pressed.has(code);
    },
    get mouse() {
      return { x: mouseX, y: mouseY, clicked: mouseClicked, down: mouseDown };
    },
    consumeClick() {
      mouseClicked = false;
    },
    endOfFrame() {
      pressed.clear();
      mouseClicked = false;
    },
    // Steering helpers the flight model reads directly.
    get steer() {
      const left = keys.has('ArrowLeft') || keys.has('KeyA');
      const right = keys.has('ArrowRight') || keys.has('KeyD');
      return (right ? 1 : 0) - (left ? 1 : 0);
    },
    get pitch() {
      const up = keys.has('ArrowUp') || keys.has('KeyW');
      const down = keys.has('ArrowDown') || keys.has('KeyS');
      return (up ? 1 : 0) - (down ? 1 : 0);
    },
    get boost() {
      return keys.has('ShiftLeft') || keys.has('ShiftRight');
    },
  };
}
