import { NextRequest, NextResponse } from "next/server";
import PptxGenJS from "pptxgenjs";
import type { SlideWithStatus, BrandKit } from "@/lib/types";
import { THEMES, DEFAULT_THEME } from "@/lib/themes";
import type { ThemeId } from "@/lib/themes";

const WHITE = "FFFFFF";

function hexStrip(hex: string) { return hex.replace("#", ""); }

// Slide type → overlay alpha
const OVERLAY_ALPHA: Record<string, number> = { hook: 72, content: 75, stat: 80, quote: 68, cta: 85 };

export async function POST(req: NextRequest) {
  const { slides, themeId, brandKit }: { slides: SlideWithStatus[]; themeId?: ThemeId; brandKit?: BrandKit } = await req.json();
  if (!slides?.length) return NextResponse.json({ error: "No hay slides" }, { status: 400 });

  try {
    const theme = THEMES[themeId ?? DEFAULT_THEME];
    const accentHex = brandKit ? hexStrip(brandKit.primary) : theme.accent;
    const secondaryHex = brandKit ? hexStrip(brandKit.secondary) : theme.accentDark;
    const watermark = brandKit?.name ?? "ALL AIDEAS";

    const pptx = new PptxGenJS();
    pptx.defineLayout({ name: "SQUARE", width: 10, height: 10 });
    pptx.layout = "SQUARE";

    for (const slide of slides) {
      const pSlide = pptx.addSlide();
      const alpha = OVERLAY_ALPHA[slide.type] ?? 72;
      const overlayColor = brandKit ? secondaryHex : hexStrip(
        slide.type === "hook" ? `#${theme.accentDark}` : `#${theme.accentDark}`
      );

      // Background image
      if (slide.imageUrl) {
        try {
          const imgRes = await fetch(slide.imageUrl);
          if (imgRes.ok) {
            const buffer = await imgRes.arrayBuffer();
            const base64 = Buffer.from(buffer).toString("base64");
            const mimeType = imgRes.headers.get("content-type") ?? "image/jpeg";
            pSlide.addImage({ data: `${mimeType};base64,${base64}`, x: 0, y: 0, w: "100%", h: "100%" });
          }
        } catch { /* skip image */ }
      } else {
        pSlide.background = { color: secondaryHex };
      }

      // Color overlay rectangle
      pSlide.addShape(pptx.ShapeType.rect, {
        x: 0, y: 0, w: "100%", h: "100%",
        fill: { color: overlayColor, transparency: 100 - alpha },
        line: { color: overlayColor, transparency: 100 },
      });

      // Accent bar top
      pSlide.addShape(pptx.ShapeType.rect, {
        x: 0, y: 0, w: "100%", h: 0.12,
        fill: { color: accentHex },
        line: { color: accentHex, transparency: 100 },
      });

      // Slide number
      pSlide.addText(`${slides.indexOf(slide) + 1}/${slides.length}`, {
        x: 0.3, y: 0.25, w: 1.5, h: 0.4,
        fontSize: 11, color: `${WHITE}99`, bold: false,
      });

      // Emoji (if present)
      if (slide.emoji) {
        pSlide.addText(slide.emoji, {
          x: 0.5, y: slide.type === "stat" ? 2.5 : 1.2, w: 2, h: 1,
          fontSize: 48, align: "left",
        });
      }

      // Stat highlight
      if (slide.type === "stat" && slide.highlight) {
        pSlide.addText(slide.highlight, {
          x: 0.5, y: 2.0, w: 9, h: 1.8,
          fontSize: 52, bold: true, color: accentHex, align: "center",
        });
      }

      // Title
      const titleY = slide.type === "stat" ? 4.2 : (slide.emoji ? 2.8 : 2.0);
      pSlide.addText(slide.title, {
        x: 0.5, y: titleY, w: 9, h: 2,
        fontSize: slide.type === "hook" ? 28 : 22,
        bold: true, color: WHITE, align: "center",
        italic: slide.type === "quote",
      });

      // Body
      if (slide.body) {
        pSlide.addText(slide.body, {
          x: 0.8, y: titleY + 2.1, w: 8.4, h: 2.5,
          fontSize: 16, color: `${WHITE}CC`, align: "center", lineSpacingMultiple: 1.3,
          italic: slide.type === "quote",
        });
      }

      // Watermark
      pSlide.addText(watermark, {
        x: 0, y: 9.5, w: "100%", h: 0.4,
        fontSize: 10, color: `${WHITE}60`, align: "center", bold: true, charSpacing: 4,
      });

      // Accent bar bottom
      pSlide.addShape(pptx.ShapeType.rect, {
        x: 0, y: 9.88, w: "100%", h: 0.12,
        fill: { color: accentHex },
        line: { color: accentHex, transparency: 100 },
      });
    }

    const buffer = await pptx.write({ outputType: "nodebuffer" }) as Buffer;

    return new NextResponse(buffer as unknown as BodyInit, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "Content-Disposition": 'attachment; filename="slides.pptx"',
      },
    });
  } catch (e) {
    return NextResponse.json({ error: "Error exportando PPTX", detail: String(e) }, { status: 500 });
  }
}
