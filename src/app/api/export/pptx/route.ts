import { NextRequest, NextResponse } from "next/server";
import PptxGenJS from "pptxgenjs";
import type { SlideWithStatus } from "@/lib/types";

// Brand colors
const ORANGE = "FF931E";
const NAVY   = "2E3192";
const WHITE  = "FFFFFF";

// Slide type → overlay color + opacity
const OVERLAY: Record<string, { color: string; alpha: number }> = {
  hook:    { color: ORANGE, alpha: 72 },
  content: { color: NAVY,   alpha: 68 },
  stat:    { color: NAVY,   alpha: 80 },
  quote:   { color: "000000", alpha: 62 },
  cta:     { color: NAVY,   alpha: 85 },
};

export async function POST(req: NextRequest) {
  const { slides }: { slides: SlideWithStatus[] } = await req.json();
  if (!slides?.length) return NextResponse.json({ error: "No hay slides" }, { status: 400 });

  try {
    const pptx = new PptxGenJS();
    pptx.defineLayout({ name: "SQUARE", width: 10, height: 10 });
    pptx.layout = "SQUARE";

    for (const slide of slides) {
      const pSlide = pptx.addSlide();
      const ov = OVERLAY[slide.type] ?? OVERLAY.content;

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
        pSlide.background = { color: NAVY };
      }

      // Color overlay rectangle
      pSlide.addShape(pptx.ShapeType.rect, {
        x: 0, y: 0, w: "100%", h: "100%",
        fill: { color: ov.color, transparency: 100 - ov.alpha },
        line: { color: ov.color, transparency: 100 },
      });

      // Orange accent bar top
      pSlide.addShape(pptx.ShapeType.rect, {
        x: 0, y: 0, w: "100%", h: 0.12,
        fill: { color: ORANGE },
        line: { color: ORANGE, transparency: 100 },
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
          fontSize: 52, bold: true, color: ORANGE, align: "center",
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
      pSlide.addText("ALL AIDEAS", {
        x: 0, y: 9.5, w: "100%", h: 0.4,
        fontSize: 10, color: `${WHITE}60`, align: "center", bold: true, charSpacing: 4,
      });

      // Orange accent bar bottom
      pSlide.addShape(pptx.ShapeType.rect, {
        x: 0, y: 9.88, w: "100%", h: 0.12,
        fill: { color: ORANGE },
        line: { color: ORANGE, transparency: 100 },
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
