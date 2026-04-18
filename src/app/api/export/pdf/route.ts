import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 120;
import puppeteer from "puppeteer";
import { buildSlideHTML } from "@/lib/slide-html";
import type { SlideWithStatus, ThemeId, BrandKit } from "@/lib/types";

export async function POST(req: NextRequest) {
  const { slides, themeId, brandKit }: { slides: SlideWithStatus[]; themeId?: ThemeId; brandKit?: BrandKit } = await req.json();
  if (!slides?.length) return NextResponse.json({ error: "No hay slides" }, { status: 400 });

  let browser;
  try {
    browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] });

    // Render each slide as PNG and combine into a single PDF using Puppeteer's PDF feature
    const pngs: Buffer[] = [];
    for (let i = 0; i < slides.length; i++) {
      const page = await browser.newPage();
      await page.setViewport({ width: 1080, height: 1080, deviceScaleFactor: 1 });
      await page.setContent(buildSlideHTML(slides[i], i, slides.length, themeId, brandKit), { waitUntil: "networkidle0" });
      const png = await page.screenshot({ type: "png" }) as Buffer;
      pngs.push(png);
      await page.close();
    }

    // Build a single HTML with all slides as pages and export as PDF
    const allSlidesHTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<style>
  * { margin: 0; padding: 0; }
  body { background: #000; }
  .page { width: 1080px; height: 1080px; page-break-after: always; overflow: hidden; }
  .page:last-child { page-break-after: avoid; }
  img { width: 1080px; height: 1080px; display: block; }
</style>
</head>
<body>
${pngs.map((png) => `<div class="page"><img src="data:image/png;base64,${png.toString("base64")}"/></div>`).join("\n")}
</body>
</html>`;

    const pdfPage = await browser.newPage();
    await pdfPage.setViewport({ width: 1080, height: 1080 });
    await pdfPage.setContent(allSlidesHTML, { waitUntil: "load" });
    const pdf = await pdfPage.pdf({
      width: "1080px",
      height: "1080px",
      printBackground: true,
      pageRanges: "",
    });
    await pdfPage.close();
    await browser.close();

    return new NextResponse(pdf as unknown as BodyInit, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="slides.pdf"',
      },
    });
  } catch (e) {
    await browser?.close();
    return NextResponse.json({ error: "Error exportando PDF", detail: String(e) }, { status: 500 });
  }
}
