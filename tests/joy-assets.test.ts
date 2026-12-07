import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";

const STATES = ["idle", "input", "parse", "search", "result", "conflict", "confirm", "error"] as const;

function paeth(left: number, up: number, upperLeft: number) {
  const estimate = left + up - upperLeft;
  const leftDistance = Math.abs(estimate - left), upDistance = Math.abs(estimate - up), upperLeftDistance = Math.abs(estimate - upperLeft);
  return leftDistance <= upDistance && leftDistance <= upperLeftDistance ? left : upDistance <= upperLeftDistance ? up : upperLeft;
}

function decodeRgbaPng(path: string) {
  const file = readFileSync(path);
  expect(file.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  let offset = 8, width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idat: Buffer[] = [];
  while (offset < file.length) {
    const length = file.readUInt32BE(offset), type = file.subarray(offset + 4, offset + 8).toString("ascii"), data = file.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") { width = data.readUInt32BE(0); height = data.readUInt32BE(4); bitDepth = data[8]; colorType = data[9]; }
    if (type === "IDAT") idat.push(data);
    offset += length + 12;
  }
  expect(bitDepth).toBe(8);
  expect(colorType).toBe(6);
  const bytesPerPixel = 4, stride = width * bytesPerPixel, raw = inflateSync(Buffer.concat(idat)), pixels = Buffer.alloc(stride * height);
  let rawOffset = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[rawOffset++];
    for (let x = 0; x < stride; x += 1) {
      const value = raw[rawOffset++], target = y * stride + x;
      const left = x >= bytesPerPixel ? pixels[target - bytesPerPixel] : 0;
      const up = y > 0 ? pixels[target - stride] : 0;
      const upperLeft = y > 0 && x >= bytesPerPixel ? pixels[target - stride - bytesPerPixel] : 0;
      const prediction = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up : filter === 3 ? Math.floor((left + up) / 2) : paeth(left, up, upperLeft);
      pixels[target] = (value + prediction) & 255;
    }
  }
  return { width, height, alpha: Array.from({ length: width * height }, (_, index) => pixels[index * 4 + 3]) };
}

describe("official Joy PNG assets", () => {
  it.each(STATES)("keeps %s as a transparent 256px RGBA sprite", (state) => {
    const asset = decodeRgbaPng(join(process.cwd(), "public", "joy", `joy-${state}.png`));
    expect(asset.width).toBe(256);
    expect(asset.height).toBe(256);
    expect(asset.alpha[0]).toBe(0);
    expect(asset.alpha[asset.alpha.length - 1]).toBe(0);
    expect(asset.alpha.some((value) => value === 0)).toBe(true);
    expect(asset.alpha.some((value) => value > 0)).toBe(true);
  });
});
