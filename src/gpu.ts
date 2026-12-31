/** Koliko se slika mora čuvati: 0 puna; 1 bez teksture sjena i dubine; 2 uz to bez zaglađivanja rubova i s manje točaka. */
export type Safe = 0 | 1 | 2;
export interface Look { n: number; at: number }
const MONTH = 30 * 864e5;

/**
 * PowerVR (Pixel 10) ima grafički driver koji se ruši čim se čita tekstura sjena: https://github.com/mrdoob/three.js/issues/34311
 * Takvi odmah dobiju način 1. Ostali ga dobiju ako im se grafika jednom sruši, i to vrijedi mjesec dana. `?slika=0|1|2` služi za isprobavanje.
 */
export function safety(gl: WebGLRenderingContext | WebGL2RenderingContext, look: Look | undefined): Safe {
  const asked = new URLSearchParams(location.search).get('slika'); if (asked && /^[012]$/.test(asked)) return +asked as Safe;
  let name = ''; try { const e = gl.getExtension('WEBGL_debug_renderer_info'); name = `${gl.getParameter(gl.RENDERER)} ${e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''}`; } catch { /* ime je skriveno */ }
  const learned = look && Date.now() - look.at < MONTH ? look.n : 0;
  return Math.min(2, Math.max(learned, /powervr|imagination|img-tec/i.test(name) ? 1 : 0)) as Safe;
}
