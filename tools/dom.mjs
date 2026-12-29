/*  Минимальный DOM для headless-прогона: настоящие canvas из @napi-rs/canvas,
 *  картинки читаются с диска, кадры крутит сам тест. */
import { createCanvas, loadImage, Image as NapiImage } from "@napi-rs/canvas";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const publicDir = path.join(root, "public");

function resize(canvas, w, h) {
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  canvas.style = canvas.style || {};
}

function makeCanvas() {
  const canvas = createCanvas(300, 150);
  canvas.style = {};
  canvas.getContext = (function (orig) {
    return function (type, attrs) {
      const ctx = orig.call(this, type, attrs);
      if (!ctx.__patched) {
        ctx.__patched = true;
        if (!("filter" in ctx)) ctx.filter = "none";
      }
      return ctx;
    };
  })(canvas.getContext.bind(canvas));
  return canvas;
}

const elements = new Map();

export const fakeWindow = {
  innerWidth: 1280,
  innerHeight: 720,
  devicePixelRatio: 1,
  addEventListener: () => {},
  removeEventListener: () => {},
  requestAnimationFrame: (fn) => { fakeWindow.__raf = fn; return 1; },
  cancelAnimationFrame: () => {},
  performance: { now: () => Date.now() },
  __raf: null,
};

globalThis.window = fakeWindow;
globalThis.devicePixelRatio = 1;
globalThis.innerWidth = fakeWindow.innerWidth;
globalThis.innerHeight = fakeWindow.innerHeight;
globalThis.requestAnimationFrame = fakeWindow.requestAnimationFrame;
globalThis.cancelAnimationFrame = fakeWindow.cancelAnimationFrame;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};

globalThis.Image = class Image2 extends NapiImage {
  constructor() {
    super();
    const self = this;
    let value = "";
    Object.defineProperty(this, "src", {
      get: () => value,
      set: (v) => {
        value = v;
        const file = v.startsWith("data:") ? null : path.join(publicDir, v.replace(/^\//, ""));
        if (file && existsSync(file)) {
          const img = new NapiImage();
          img.src = readFileSync(file);
          self.width = img.width;
          self.height = img.height;
          setTimeout(() => self.onload && self.onload.call(self), 0);
        } else {
          setTimeout(() => self.onerror && self.onerror.call(self), 0);
        }
      },
    });
  }
};

globalThis.document = {
  createElement(tag) {
    if (tag === "canvas") return makeCanvas();
    return { style: {}, appendChild() {}, remove() {}, addEventListener() {}, setAttribute() {}, classList: { add() {}, remove() {} } };
  },
  querySelector(sel) {
    if (!elements.has(sel)) {
      const canvas = makeCanvas();
      resize(canvas, 960, 540);
      elements.set(sel, canvas);
    }
    return elements.get(sel);
  },
  addEventListener() {},
  removeEventListener() {},
  body: { appendChild() {}, style: {} },
};

export { loadImage, publicDir };
