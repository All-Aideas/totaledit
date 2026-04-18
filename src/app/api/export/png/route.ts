import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 120; // segundos — Puppeteer puede tardar con muchos slides
import puppeteer from "puppeteer";
import JSZip from "jszip";
import { buildSlideHTML } from "@/lib/slide-html";
import type { SlideWithStatus, ThemeId, BrandKit } from "@/lib/types";

export async function POST(req: NextRequest) {
  const { slides, themeId, brandKit }: { slides: SlideWithStatus[]; themeId?: ThemeId; brandKit?: BrandKit } = await req.json();
  if (!slides?.length) return NextResponse.json({ error: "No hay slides" }, { status: 400 });

  let browser;
  try {
    browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] });
    const zip = new JSZip();

    for (let i = 0; i < slides.length; i++) {
      const page = await browser.newPage();
      await page.setViewport({ width: 1080, height: 1080, deviceScaleFactor: 1 });
      const html = buildSlideHTML(slides[i], i, slides.length, themeId, brandKit);
      await page.setContent(html, { waitUntil: "networkidle0" });
      const png = await page.screenshot({ type: "png" });
      zip.file(`slide-${String(i + 1).padStart(2, "0")}.png`, png);
      await page.close();
    }

    await browser.close();
    const buffer = await zip.generateAsync({ type: "nodebuffer" });
    return new NextResponse(buffer as unknown as BodyInit, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="slides.zip"',
      },
    });
  } catch (e) {
    await browser?.close();
    return NextResponse.json({ error: "Error exportando PNGs", detail: String(e) }, { status: 500 });
  }
}
