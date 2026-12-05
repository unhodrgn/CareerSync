// The session lives in HttpOnly cookies that scripts cannot read (D109). The server also sets `cs_session=1`, readable
// and secret-free, so the app knows whether a session may exist before it asks GET /api/users/me.
export function hasSession(): boolean {
  return document.cookie.split('; ').includes('cs_session=1');
}
