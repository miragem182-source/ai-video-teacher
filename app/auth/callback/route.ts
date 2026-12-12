import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");

  if (code) {
    const supabase = await createClient();

    const { error } =
      await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      // IMPORTANT:
      // Verification/login ke baad class nahi,
      // landing page open hogi.
      return NextResponse.redirect(
        new URL("/", requestUrl.origin),
      );
    }
  }

  return NextResponse.redirect(
    new URL("/login?error=auth", requestUrl.origin),
  );
}