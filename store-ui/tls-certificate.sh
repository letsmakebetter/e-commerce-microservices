#!/bin/sh
# Makes a self-signed certificate for local use when there is none yet. For a real
# address, mount a certificate from a CA as store.crt and store.key instead.
set -e
dir=/etc/nginx/tls
if [ ! -s "$dir/store.crt" ] || [ ! -s "$dir/store.key" ]; then
  mkdir -p "$dir"
  openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
    -keyout "$dir/store.key" -out "$dir/store.crt" \
    -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" 2>/dev/null
  chmod 600 "$dir/store.key"
fi
