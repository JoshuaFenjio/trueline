"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { authClient } from "@/lib/auth";
import { getServiceClient } from "@/lib/admin";
import { parseTarget, unfollow, ensureOptIn } from "@/lib/alerts";

async function requireUser() {
  const sb = authClient();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect("/signin?next=/account");
  return { sb, user: data.user };
}

export async function saveMySalary(formData: FormData) {
  const { sb, user } = await requireUser();
  const s = (k: string, n: number) => String(formData.get(k) || "").trim().slice(0, n) || null;
  const base = Math.round(Number(formData.get("base_eur")));
  const role = s("role_family", 80);
  if (!role || !Number.isFinite(base) || base < 1000 || base > 2_000_000) redirect("/account?salary=invalid#my-salary");
  const { error } = await sb.from("my_salaries").upsert({
    user_id: user.id, role_family: role, level: s("level", 40), country: s("country", 80), city: s("city", 80),
    base_eur: base, updated_at: new Date().toISOString(),
  });
  if (error) { console.error("[account] save salary:", error.message); redirect("/account?salary=error#my-salary"); }
  revalidatePath("/account");
  redirect("/account?salary=saved#my-salary");
}

export async function removeMySalary() {
  const { sb, user } = await requireUser();
  await sb.from("my_salaries").delete().eq("user_id", user.id);
  redirect("/account?salary=removed#my-salary");
}

export async function unfollowAction(formData: FormData) {
  const { sb, user } = await requireUser();
  const t = parseTarget(Object.fromEntries(formData));
  if (t) await unfollow(sb, user.id, t);
  revalidatePath("/account");
  redirect("/account?unfollowed=1#alerts");
}

export async function resendOptIn() {
  const { user } = await requireUser();
  await ensureOptIn(user, true);
  revalidatePath("/account");
  redirect("/account?alerts=sent#alerts");
}

export async function deleteAccount(formData: FormData) {
  const { sb, user } = await requireUser();
  if (formData.get("confirm") !== "yes") redirect("/account?delete=confirm#delete");
  const admin = getServiceClient();
  if (!admin) redirect("/account?delete=error#delete");
  // Deleting the auth user cascades to my_salaries, follows and alert_prefs.
  const { error } = await admin!.auth.admin.deleteUser(user.id);
  if (error) { console.error("[account] delete:", error.message); redirect("/account?delete=error#delete"); }
  await sb.auth.signOut().catch(() => {});
  redirect("/?account=deleted");
}
