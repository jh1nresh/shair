import { NextResponse } from 'next/server';

const SHAIR_SCRIPT = `(function(w, d) {
  'use strict';
  var CODE_RE = /^[a-z0-9][a-z0-9_-]{1,31}$/;
  var SLUG_RE = /^[a-z0-9][a-z0-9-]{1,47}$/;
  var VID_RE = /^[a-zA-Z0-9_-]{4,64}$/;

  var scriptEl = d.currentScript;
  var rawProg = scriptEl ? (scriptEl.getAttribute('data-program') || '') : '';
  var program = SLUG_RE.test(rawProg.trim().toLowerCase()) ? rawProg.trim().toLowerCase() : '';
  var rawDays = scriptEl ? parseInt(scriptEl.getAttribute('data-cookie-days') || '60', 10) : 60;
  var cookieDays = (!isNaN(rawDays) && rawDays >= 1 && rawDays <= 365) ? rawDays : 60;

  var apiOrigin = '';
  try {
    apiOrigin = scriptEl && scriptEl.src ? new URL(scriptEl.src, w.location.href).origin : w.location.origin;
  } catch (e) {
    apiOrigin = w.location.origin;
  }

  function readCookie(name) {
    var parts = (d.cookie || '').split(';');
    for (var i = 0; i < parts.length; i++) {
      var idx = parts[i].indexOf('=');
      if (idx === -1) continue;
      if (parts[i].slice(0, idx).trim() === name) {
        try { return decodeURIComponent(parts[i].slice(idx + 1).trim()); } catch (e) { return null; }
      }
    }
    return null;
  }

  function writeCookie(name, value, days) {
    var maxAge = Math.floor(days * 86400);
    var secure = w.location.protocol === 'https:' ? '; Secure' : '';
    d.cookie = name + '=' + encodeURIComponent(value) + '; Path=/; Max-Age=' + maxAge + '; SameSite=Lax' + secure;
  }

  function sanitizeCode(val) {
    if (typeof val !== 'string') return null;
    var norm = val.trim().toLowerCase();
    return CODE_RE.test(norm) ? norm : null;
  }

  function genVisitorId() {
    var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var out = 'vis_';
    for (var i = 0; i < 16; i++) {
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
  }

  var existingVid = readCookie('shair_vid');
  var visitorId = (existingVid && VID_RE.test(existingVid)) ? existingVid : genVisitorId();

  var params = new URLSearchParams(w.location.search || '');
  var incomingCode = sanitizeCode(params.get('via') || params.get('ref'));
  var storedCode = sanitizeCode(readCookie('shair_ref'));
  var activeCode = incomingCode || storedCode || null;

  if (incomingCode) {
    writeCookie('shair_ref', incomingCode, cookieDays);
    writeCookie('shair_vid', visitorId, cookieDays);

    var payload = JSON.stringify({
      code: incomingCode,
      program: program || undefined,
      visitorId: visitorId,
      landingUrl: w.location.href,
      referrerUrl: d.referrer || undefined
    });

    try {
      fetch(apiOrigin + '/api/track/click', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
        mode: 'cors'
      })
        .then(function(r) { return r.ok ? r.json() : null; })
        .then(function(data) {
          if (data && typeof data.cookieWindowDays === 'number' && data.cookieWindowDays >= 1) {
            writeCookie('shair_ref', incomingCode, data.cookieWindowDays);
            writeCookie('shair_vid', visitorId, data.cookieWindowDays);
          }
        })
        .catch(function() {});
    } catch (e) {}
  }

  w.Shair = {
    version: '1.0.0',
    program: program || null,
    referral: activeCode,
    visitorId: visitorId,
    getCheckoutParams: function() {
      if (!activeCode) return {};
      return {
        client_reference_id: activeCode,
        metadata: {
          shair_referral: activeCode,
          shair_visitor_id: visitorId
        }
      };
    }
  };
})(window, document);
`;

export async function GET() {
  return new NextResponse(SHAIR_SCRIPT, {
    status: 200,
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
