import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("query");
  if (!query) return NextResponse.json({ error: "query requerido" }, { status: 400 });

  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) return NextResponse.json({ error: "UNSPLASH_ACCESS_KEY no configurado" }, { status: 500 });

  const url = `https://api.unsplash.com/photos/random?query=${encodeURIComponent(query)}&orientation=squarish&content_filter=high`;
  const res = await fetch(url, { headers: { Authorization: `Client-ID ${key}` } });

  if (!res.ok) {
    const err = await res.text();
    return NextResponse.json({ error: `Unsplash error ${res.status}`, detail: err }, { status: res.status });
  }

  const data = await res.json();
  return NextResponse.json({
    url: data.urls.regular,
    thumb: data.urls.small,
    credit: `${data.user.name} on Unsplash`,
    creditLink: data.links.html,
  });
}
