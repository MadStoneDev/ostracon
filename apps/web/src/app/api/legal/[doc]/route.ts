import { NextResponse } from "next/server";
import { jsonError } from "@/lib/server/api";
import { LEGAL_DOCS, isLegalDocKey } from "@ostracon/shared/legal-docs";

/**
 * GET /api/legal/terms and /api/legal/privacy: the current document for the
 * app's own Terms and Privacy screens (F.37). Public, as the pages are. The
 * app carries a copy; this one is newer when the Terms changed after its
 * build. See docs/api.md › Help.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  if (!isLegalDocKey(doc)) return jsonError("Not found", 404);
  return NextResponse.json(LEGAL_DOCS[doc], { headers: { "Cache-Control": "public, max-age=300" } });
}
