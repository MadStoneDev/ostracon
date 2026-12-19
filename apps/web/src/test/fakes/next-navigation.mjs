// redirect() and notFound() stop the request by throwing, as Next's do.
export function redirect(to) {
  throw new Error(`NEXT_REDIRECT ${to}`);
}
export function notFound() {
  throw new Error("NEXT_NOT_FOUND");
}
