import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const css = readFileSync(join(root, "app/globals.css"), "utf8");

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(path) : /\.(?:ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

describe("v0.6 Pixel Joy visual tokens", () => {
  it("declares the PRD palette and the restrained user canvas", () => {
    expect(css).toContain("--canvas-base:#FFF9F1");
    expect(css).toContain("--canvas-coral:#FF6B4A");
    expect(css).toContain("--canvas-aqua:#1FAEAA");
    expect(css).toContain("--joy-cream:#FFF5D6");
    expect(css).toContain("--joy-coral-500:#FF6B4A");
    expect(css).toContain("--joy-teal-900:#0E5C66");
    expect(css).toContain("--joy-teal-600:#1FAEAA");
    expect(css).toContain("--focus-ring:rgba(31,174,170,.42)");
    expect(css).toContain(".app-background{");
    expect(css).toContain("var(--canvas-aqua-glow)");
    expect(css).toContain("var(--canvas-coral-glow)");
    expect(css).toContain(".joy-avatar img{display:block");
    expect(css).toContain("image-rendering:pixelated");
  });

  it("keeps the high-saturation canvas out of the admin shell", () => {
    expect(css).toContain(".admin-background{background:#f4f6f7");
    expect(css).not.toContain("background-attachment:fixed");
  });

  it("keeps obsolete v0.5 palette values out of business components", () => {
    const userSource = [...sourceFiles(join(root, "src/components")), ...sourceFiles(join(root, "src/features"))]
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    expect(userSource).not.toMatch(/#(?:FF5B45|C92E24|B52A22|FFE8C4|073B44|0BA7A0|36DACC)/i);
  });

  it("defines pixel control feedback for hover, pressed, focus, disabled and selected states", () => {
    expect(css).toContain("touch-action:manipulation");
    expect(css).toContain(".app-background .btn-primary:hover");
    expect(css).toContain(".app-background .btn-primary:active");
    expect(css).toContain(".app-background .btn-primary:disabled");
    expect(css).toContain(".app-background .input-field:focus");
    expect(css).toContain(".app-background .option-card.selected");
    expect(css).toContain(".app-background .choice-button-selected");
    expect(css).toContain(".app-background .sticky-action{position:fixed");
  });
});
