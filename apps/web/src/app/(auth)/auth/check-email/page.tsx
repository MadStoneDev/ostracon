import { redirect } from "next/navigation";

/** Old link: signing in now happens on one page (email, then the code). */
export default function CheckEmailPage() {
  redirect("/auth");
}
