/** Streams client brand assets (logos) from clients/<slug>/brand/ — path-traversal safe. */
import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import { brandAssetPath } from "@/lib/tenant";

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string; file: string }> },
) {
  const { slug, file } = await params;
  const p = brandAssetPath(slug, file);
  if (!p) return new NextResponse("Not found", { status: 404 });
  const ext = p.slice(p.lastIndexOf(".")).toLowerCase();
  const type = MIME[ext];
  if (!type) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(fs.readFileSync(p)), {
    headers: { "Content-Type": type, "Cache-Control": "public, max-age=3600" },
  });
}
