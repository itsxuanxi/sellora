import { createNavigation } from "next-intl/navigation";
import { routing } from "@/lib/i18n/routing";

/**
 * Locale-aware replacements for next/link and the router.
 *
 * A marketing link written with these keeps the visitor in the language they
 * are reading: <Link href="/demo"> resolves to /demo in English and /fr/demo
 * in French, without either call site knowing which.
 */
export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);
