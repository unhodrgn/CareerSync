# Included in every location: an add_header inside a location drops the ones set at server level.
# accounts.google.com/gsi: the Sign in with Google button (script, its stylesheet, its iframe and its calls; D107).
# Styles may be inline because that script injects its own; scripts stay 'self' plus that one file (D111).
add_header Content-Security-Policy "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; frame-src 'self' https://accounts.google.com/gsi/; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob:; connect-src 'self' wss://*.livekit.cloud https://*.livekit.cloud https://accounts.google.com/gsi/; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(self), microphone=(self), geolocation=()" always;
