import { cache } from "react";
import { createClient } from "@/utils/supabase/server";

/**
 * The signed-in user for this request, asked of Supabase Auth once per
 * request (F.20): the layout, the page, its metadata and the helpers it
 * calls used to make a network round trip each. React's cache() lasts for
 * one server render; outside one (server actions) it simply calls through.
 */
export const getRequestUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});
