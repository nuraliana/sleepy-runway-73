// Keyboard and mouse input. One object owns every key so the flight model
// and the menus read the same state; the game never queries the DOM twice.

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set(); // keys hit since the last consume
  const mouse = { dragging: false, dx: 0, dy: 0, x: 0, y: 0 };

  function onKeyDown(event) {
    if (event.repeat) return;
    keys.add(event.code);
    pressed.add(event.code);
    // Keep the page from scrolling while flying.
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onMouseDown(event) {
    mouse.dragging = true;
    mouse.x = event.clientX;
    mouse.y = event.clientY;
  }

  function onMouseMove(event) {
    if (!mouse.dragging) return;
    mouse.dx += event.clientX - mouse.x;
    mouse.dy += event.clientY - mouse.y;
    mouse.x = event.clientX;
    mouse.y = event.clientY;
  }

  function onMouseUp() {
    mouse.dragging = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);

  return {
    keys,
    mouse,
    down(code) {
      return keys.has(code);
    },
    // True once per physical press; the caller clears it by consuming.
    wasPressed(code) {
      return pressed.has(code);
    },
    consume(code) {
      pressed.delete(code);
    },
    consumeAll() {
      pressed.clear();
    },
    // -1..1 stick deflection from keys, with mouse drag blended in.
    pitchAxis() {
      let v = 0;
      if (keys.has('ArrowUp')) v += 1; // arcade: up arrow climbs
      if (keys.has('ArrowDown')) v -= 1;
      v += Math.max(-1, Math.min(1, mouse.dy / 120));
      return Math.max(-1, Math.min(1, v));
    },
    rollAxis() {
      let v = 0;
      if (keys.has('ArrowLeft') || keys.has('KeyA')) v -= 1;
      if (keys.has('ArrowRight') || keys.has('KeyD')) v += 1;
      v += Math.max(-1, Math.min(1, mouse.dx / 120));
      return Math.max(-1, Math.min(1, v));
    },
    yawAxis() {
      let v = 0;
      if (keys.has('KeyQ')) v -= 1;
      if (keys.has('KeyE')) v += 1;
      return v;
    },
    throttleAxis() {
      let v = 0;
      if (keys.has('KeyW')) v += 1;
      if (keys.has('KeyS')) v -= 1;
      return v;
    },
    resetMouseDelta() {
      mouse.dx = 0;
      mouse.dy = 0;
    },
  };
}
