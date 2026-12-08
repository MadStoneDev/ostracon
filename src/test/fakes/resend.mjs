import fake from "./state.mjs";
export function getResend() {
  return {
    emails: {
      async send(message) {
        fake.emails.push(message);
        return { data: { id: `email-${fake.emails.length}` }, error: null };
      },
    },
  };
}
