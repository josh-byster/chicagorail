/**
 * Draws the trains, straight onto the map. As one of MapLibre's own symbol layers, every step of a
 * glide would send all the trains through its worker and have it place every name on the map again,
 * a third of a second of work a time; here a step is one buffer.
 */

import type { CustomLayerInterface, Map as MapLibre } from 'maplibre-gl';
import { across, down } from './camera';
import { cta } from './cta';
import { network } from './network';
import { GROUND, inkOnTile, mapColor, type MapTheme } from './palette';
import type { Point } from './rail';

/** One train, as it's to be drawn now */
export interface Sprite {
  point: Point;
  /** Its line's own colour, #rrggbb */
  color: string;
  onL: boolean;
  /** Its size, around 1 */
  size: number;
  opacity: number;
  /** 0 to 1 as it's opened: its ring closing in */
  open: number;
}

/** The L comes in from here: with the whole of Metra on screen it's only scraps around downtown */
export const CTA_FROM = 8.75;
/** and is all there this much closer */
export const CTA_IN = 0.75;

/** What `value` is at a zoom, between the stops given */
function atZoom(zoom: number, stops: readonly (readonly [zoom: number, value: number])[]): number {
  const next = stops.findIndex(([z]) => z >= zoom);
  if (next === 0) return stops[0][1];
  if (next < 0) return stops[stops.length - 1][1];
  const [[z0, v0], [z1, v1]] = [stops[next - 1], stops[next]];
  return v0 + ((v1 - v0) * (zoom - z0)) / (z1 - z0);
}
/** The L's are smaller, and grow to nearly Metra's size up close. With all of Metra on a phone, its trains are small too, or they'd hide their lines. */
export const scaleAt = (zoom: number, onL: boolean): number =>
  onL ? atZoom(zoom, [[9.5, 0.45], [11, 0.55], [12, 0.8], [14, 1.1]]) : atZoom(zoom, [[7.6, 0.52], [8.2, 0.6], [8.7, 0.92], [13, 1.25]]);
/** Smaller than this, a tile's train can't be made out, so it's left off */
const FACE_FROM = 0.62;

/** The pictures, each in the middle of a square cell this many pixels wide, at this density */
const CELL = 48;
const DENSITY = 3;
const COLUMNS = 16;
type Picture = 'face' | 'plain' | 'ring';
const PICTURES: Picture[] = ['face', 'plain', 'ring'];
const OTHER = '#71717A';
const COLORS = [...new Set([...[...network.lines, ...cta.lines].map(({ color }) => color.toUpperCase()), OTHER])];
const ROWS = Math.ceil((COLORS.length * PICTURES.length) / COLUMNS);

/**
 * A train: the front of one on a tile of its line's colour, like the tiles in the lists. A gap in the
 * ground's colour sets it off from its line, and from other trains. The open one is in a solid ring.
 */
function paint(ctx: CanvasRenderingContext2D, picture: Picture, fill: string, ground: string) {
  const box = (color: string, x: number, y: number, width: number, height: number, radius: number) => {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fillStyle = color;
    ctx.fill();
  };
  if (picture === 'ring') {
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, 2 * Math.PI);
    ctx.fillStyle = ground;
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = fill;
    ctx.stroke();
    return;
  }
  box(ground, -10, -10, 20, 20, 6.5);
  box(fill, -8.5, -8.5, 17, 17, 5);
  if (picture === 'plain') return;
  // The train, its windscreen, headlights and the track under it
  const ink = inkOnTile(fill);
  box(ink, -4.4, -5.4, 8.8, 9, 2.4);
  box(fill, -3, -3.8, 6, 3.2, 0.8);
  box(fill, -3.1, 0.7, 1.6, 1.6, 0.8);
  box(fill, 1.5, 0.7, 1.6, 1.6, 0.8);
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  ctx.strokeStyle = ink;
  ctx.stroke(new Path2D('M-2.6 4.4 L-3.8 6 M2.6 4.4 L3.8 6'));
}

function paintAll(theme: MapTheme): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = COLUMNS * CELL * DENSITY;
  canvas.height = ROWS * CELL * DENSITY;
  const ctx = canvas.getContext('2d')!;
  COLORS.forEach((color, i) =>
    PICTURES.forEach((picture, j) => {
      const [column, row] = cellOf(i * PICTURES.length + j);
      ctx.setTransform(DENSITY, 0, 0, DENSITY, (column + 0.5) * CELL * DENSITY, (row + 0.5) * CELL * DENSITY);
      paint(ctx, picture, mapColor(color, theme), GROUND[theme]);
    })
  );
  return canvas;
}
const cellOf = (index: number) => [index % COLUMNS, Math.floor(index / COLUMNS)] as const;

const VERTEX = `#version 300 es
in vec2 at; in vec2 from; in float opacity;
out vec2 v_from; out float v_opacity;
void main() { v_from = from; v_opacity = opacity; gl_Position = vec4(at, 0.0, 1.0); }`;
const FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D pictures;
in vec2 v_from; in float v_opacity;
out vec4 color;
void main() { color = texture(pictures, v_from) * v_opacity; }`;
/** Numbers per corner: where on screen, where in the pictures, how opaque */
const CORNER = 5;
const CORNERS = [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]] as const;

/** What's made on the graphics card, for as long as the layer is on the map: if the card loses it, the layer is added again */
interface Made {
  program: WebGLProgram;
  corners: WebGLVertexArrayObject;
  buffer: WebGLBuffer;
  pictures: WebGLTexture;
}

function make(gl: WebGL2RenderingContext): Made {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  const [corners, buffer, pictures] = [gl.createVertexArray(), gl.createBuffer(), gl.createTexture()];
  gl.bindVertexArray(corners);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [name, size, offset] of [['at', 2, 0], ['from', 2, 2], ['opacity', 1, 4]] as const) {
    const attribute = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(attribute);
    gl.vertexAttribPointer(attribute, size, gl.FLOAT, false, CORNER * 4, offset * 4);
  }
  gl.bindVertexArray(null);
  return { program, corners, buffer, pictures };
}

export interface TrainLayer extends CustomLayerInterface {
  /** Put these on the map from its next frame, later ones over earlier ones */
  show(sprites: readonly Sprite[]): void;
  setTheme(theme: MapTheme): void;
}

export function createTrainLayer(id: string, initialTheme: MapTheme): TrainLayer {
  let map: MapLibre | null = null;
  let theme = initialTheme;
  let sprites: readonly Sprite[] = [];
  let made: Made | null = null;
  let paintedFor: MapTheme | null = null;

  return {
    id,
    type: 'custom',
    renderingMode: '2d',
    onAdd(on) {
      map = on;
      made = null;
    },
    onRemove(_, context) {
      if (!made) return;
      const gl = context as WebGL2RenderingContext;
      gl.deleteProgram(made.program);
      gl.deleteVertexArray(made.corners);
      gl.deleteBuffer(made.buffer);
      gl.deleteTexture(made.pictures);
      made = null;
    },
    show(next) {
      sprites = next;
      map?.triggerRepaint();
    },
    setTheme(next) {
      theme = next;
    },
    render(context, { defaultProjectionData }) {
      if (!map || sprites.length === 0) return;
      const gl = context as WebGL2RenderingContext;
      // Asking the card whether it still has these would wait for all it's doing, every frame
      if (!made) {
        made = make(gl);
        paintedFor = null;
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, made.pictures);
      if (paintedFor !== theme) {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paintAll(theme));
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        paintedFor = theme;
      }

      const zoom = map.getZoom();
      const { clientWidth, clientHeight } = map.getCanvas();
      const m = defaultProjectionData.mainMatrix;
      const corners: number[] = [];
      const put = ({ point: [lon, lat], color }: Sprite, picture: Picture, scale: number, opacity: number) => {
        const [x, y] = [across(lon), down(lat)];
        const w = m[3] * x + m[7] * y + m[15];
        const [cx, cy] = [(m[0] * x + m[4] * y + m[12]) / w, (m[1] * x + m[5] * y + m[13]) / w];
        const [halfX, halfY] = [(CELL * scale) / clientWidth, (CELL * scale) / clientHeight];
        if (Math.abs(cx) > 1 + halfX || Math.abs(cy) > 1 + halfY) return;
        const known = COLORS.indexOf(color.toUpperCase());
        const [column, row] = cellOf((known < 0 ? COLORS.indexOf(OTHER) : known) * PICTURES.length + PICTURES.indexOf(picture));
        for (const [right, below] of CORNERS) {
          corners.push(cx + (right * 2 - 1) * halfX, cy - (below * 2 - 1) * halfY, (column + right) / COLUMNS, (row + below) / ROWS, opacity);
        }
      };
      for (const sprite of sprites) {
        const { onL, size, open } = sprite;
        // The open train is as big as Metra's whoever runs it, and there at any zoom
        const base = scaleAt(zoom, onL) + (scaleAt(zoom, false) - scaleAt(zoom, onL)) * open;
        const isIn = onL ? Math.max(open, Math.min(1, Math.max(0, (zoom - CTA_FROM) / CTA_IN))) : 1;
        const opacity = sprite.opacity * isIn;
        if (opacity <= 0 || size <= 0) continue;
        if (open > 0) put(sprite, 'ring', atZoom(zoom, [[8, 0.78], [13, 1]]) * (2 - open), open);
        put(sprite, base < FACE_FROM ? 'plain' : 'face', base * size, opacity);
      }
      if (corners.length === 0) return;

      gl.useProgram(made.program);
      gl.bindVertexArray(made.corners);
      gl.bindBuffer(gl.ARRAY_BUFFER, made.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, corners.length / CORNER);
      gl.bindVertexArray(null);
    },
  };
}
