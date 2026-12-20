// A second visit to the very same address is still a new owner of the page.
let active = 0;
export function beginVisit() {
  ++active;
  return visitGuard();
}
export function visitGuard() {
  const visit = active;
  return () => active === visit;
}
export function onVisit(fn) {
  const current = visitGuard();
  return (...args) => current() ? fn(...args) : undefined;
}
