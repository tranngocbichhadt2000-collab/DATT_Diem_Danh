// "next" comes from the address bar, so it may only point inside this app. Browsers drop control
// characters from addresses, which could turn "/<tab>/evil.com" into "//evil.com".
export function safeNext(next) {
  const inside = /^\/(?![/\\])/.test(next ?? '');
  const hasControls = [...(next ?? '')].some((char) => char.charCodeAt(0) < 32);
  return inside && !hasControls ? next : '/';
}
