import { describe, expect, it } from "vitest";
import { colourAt, lengthCheck, previewRuns, styleText, stripTags, visibleText } from "../src/rich-text";

describe("in-game styled text", () => {
  it("blends colours along the stops", () => {
    expect(colourAt(["#4DFF00", "#FF0000"], 0)).toBe("#4DFF00");
    expect(colourAt(["#4DFF00", "#FF0000"], 1)).toBe("#FF0000");
    expect(colourAt(["#000000", "#FFFFFF", "#000000"], 0.5)).toBe("#FFFFFF");
  });
  it("makes koba's Welcome To KOBA gradient", () => {
    const s = styleText("Welcome To KOBA", { stops: ["#4DFF00", "#FF0000"], bold: true });
    expect(s.startsWith("<b><#4DFF00>W")).toBe(true);
    expect(s.endsWith("<#FF0000>A</b>")).toBe(true);
    expect(visibleText(s)).toBe("Welcome To KOBA");
    // Spaces aren't coloured, so it is shorter than one tag per character.
    expect((s.match(/<#/g) ?? []).length).toBe(13);
  });
  it("colours by word, solid colour, size and italic", () => {
    expect(styleText("Raid at G7", { stops: ["#FF0000", "#0000FF"], per: "word" })).toBe("<#FF0000>Raid <#800080>at <#0000FF>G7");
    expect(styleText("Hi", { stops: ["#FFC531"], italic: true, size: 20 })).toBe("<i><size=20><#FFC531>Hi</size></i>");
  });
  it("keeps placeholders whole", () => {
    expect(styleText("Hi {PlayerName}", { stops: ["#FF0000", "#0000FF"] })).toBe("<#FF0000>H<#800080>i <#0000FF>{PlayerName}");
  });
  it("strips typed tags and warns when too long", () => {
    expect(stripTags("<b>x</b><#FF0000>y<size=99>z</size>")).toBe("xyz");
    expect(lengthCheck("x".repeat(600)).over).toBe(true);
    expect(lengthCheck("short").over).toBe(false);
  });
  it("splits into coloured runs for the preview", () => {
    expect(previewRuns("<b><#FF0000>A<#00FF00>B</b>C")).toEqual([
      { text: "A", colour: "#FF0000", bold: true, italic: false, size: null },
      { text: "B", colour: "#00FF00", bold: true, italic: false, size: null },
      { text: "C", colour: "#00FF00", bold: false, italic: false, size: null },
    ]);
  });
});
