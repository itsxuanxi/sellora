import { NextResponse } from "next/server";

/**
 * Which commit is actually serving traffic.
 *
 * This project is deployed by CLI upload rather than a git integration, so
 * Vercel records no commit for a deployment and there is otherwise no way to
 * answer "is the fix live?" except by trusting that the upload contained what
 * you think it did. The SHA is passed in as a build-time variable by the
 * deploy command and frozen into the bundle here.
 *
 * A commit SHA is not a secret — it identifies a build, and reveals nothing
 * about the repository's contents to anyone who cannot already read it. The
 * endpoint deliberately exposes nothing else: no variable names, no
 * configuration, no versions of anything.
 */
export const dynamic = "force-static";

export function GET() {
  return NextResponse.json({
    commit: process.env.NEXT_PUBLIC_BUILD_SHA ?? "unknown",
    builtAt: process.env.NEXT_PUBLIC_BUILD_TIME ?? "unknown",
  });
}
