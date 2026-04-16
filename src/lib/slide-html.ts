import type { SlideWithStatus } from "./types";

// Genera el HTML de un slide para renderizar con Puppeteer
export function buildSlideHTML(slide: SlideWithStatus, index: number, total: number): string {
  const overlays: Record<string, string> = {
    hook:    "rgba(255,147,30,0.72)",
    content: "rgba(46,49,146,0.68)",
    stat:    "rgba(46,49,146,0.80)",
    quote:   "rgba(30,30,30,0.62)",
    cta:     "rgba(46,49,146,0.85)",
  };
  const overlay = overlays[slide.type] ?? "rgba(0,0,0,0.6)";
  const bg = slide.imageUrl
    ? `url('${slide.imageUrl}') center/cover no-repeat`
    : slide.type === "hook" || slide.type === "cta"
      ? "linear-gradient(135deg, #F15A24, #FF931E)"
      : "linear-gradient(135deg, #2E3192, #1a1e5e)";

  const isHook  = slide.type === "hook";
  const isStat  = slide.type === "stat";
  const isQuote = slide.type === "quote";

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<link href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;700;900&display=swap" rel="stylesheet"/>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { width: 1080px; height: 1080px; overflow: hidden; font-family: 'Roboto', sans-serif; }
  .slide { position: relative; width: 1080px; height: 1080px; background: ${bg}; }
  .overlay { position: absolute; inset: 0; background: ${overlay}; }
  .bar-top { position: absolute; top: 0; left: 0; right: 0; height: 8px; background: linear-gradient(90deg, #F15A24, #FF931E); }
  .bar-bottom { position: absolute; bottom: 0; left: 0; right: 0; height: 6px; background: linear-gradient(90deg, #FF931E, #F15A24); }
  .content { position: absolute; inset: 0; padding: 80px; display: flex; flex-direction: column; justify-content: center; color: #fff; }
  .num { font-size: 22px; font-weight: 700; opacity: 0.6; margin-bottom: 32px; letter-spacing: 2px; }
  .emoji { font-size: ${isHook ? "100px" : "72px"}; line-height: 1; margin-bottom: 32px; }
  .highlight { font-size: 120px; font-weight: 900; line-height: 1; color: #FF931E; margin-bottom: 16px; text-shadow: 0 4px 24px rgba(0,0,0,.4); }
  .title { font-size: ${isHook ? "80px" : isStat ? "40px" : "64px"}; font-weight: 900; line-height: 1.1; margin-bottom: 32px; text-shadow: 0 2px 16px rgba(0,0,0,.5); font-style: ${isQuote ? "italic" : "normal"}; max-width: 900px; }
  .body { font-size: ${isHook ? "36px" : "30px"}; line-height: 1.5; opacity: .92; max-width: 800px; text-shadow: 0 1px 8px rgba(0,0,0,.4); }
  .watermark { position: absolute; bottom: 36px; right: 60px; font-size: 22px; font-weight: 700; opacity: .5; letter-spacing: 3px; color: #fff; }
  .quote-mark { color: #FF931E; font-size: 1.4em; line-height: 0.5; }
</style>
</head>
<body>
<div class="slide">
  <div class="overlay"></div>
  <div class="bar-top"></div>
  <div class="content">
    <div class="num">${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}</div>
    ${slide.emoji ? `<div class="emoji">${slide.emoji}</div>` : ""}
    ${isStat && slide.highlight ? `<div class="highlight">${slide.highlight}</div>` : ""}
    <div class="title">
      ${isQuote ? `<span class="quote-mark">"</span>` : ""}${slide.title}${isQuote ? `<span class="quote-mark">"</span>` : ""}
    </div>
    <div class="body">${slide.body}</div>
  </div>
  <div class="watermark">ALL AIDEAS</div>
  <div class="bar-bottom"></div>
</div>
</body>
</html>`;
}
