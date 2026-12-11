import type { Api } from "./http";
import type { WelcomeData } from "@ostracon/shared/welcome";

/** First run (api.md › First run): suggestions, and "it was shown". */
export const welcomeApi = {
  load: (api: Api) => api.get<WelcomeData & { welcomed: boolean }>("/api/welcome"),
  markShown: (api: Api) => api.post<{ welcomed: boolean }>("/api/welcome"),
};
