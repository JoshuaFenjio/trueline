"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { sendMagicLink, safeNext, EMAIL_RE } from "@/lib/auth";

export async function requestLink(formData: FormData) {
  const email = String(formData.get("email") || "").trim().slice(0, 254);
  const next = safeNext(String(formData.get("next") || ""));
  const q = `next=${encodeURIComponent(next)}`;
  if (String(formData.get("website") || "")) redirect(`/signin?sent=1&${q}`); // honeypot: pretend success
  if (!EMAIL_RE.test(email)) redirect(`/signin?error=email&${q}`);
  const ip = (headers().get("x-forwarded-for") || "").split(",")[0].trim() || "local";
  const r = await sendMagicLink(email, next, ip);
  if (r === "throttled") redirect(`/signin?error=throttled&${q}`);
  if (r === "error") redirect(`/signin?error=send&${q}`);
  redirect(`/signin?sent=1&${q}`);
}
