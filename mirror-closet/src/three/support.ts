/** Whether this device can draw in 3D. Without it the app falls back to drawings. */
export const can3D = (() => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch { return false; }
})();
