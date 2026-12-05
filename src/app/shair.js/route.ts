import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

const SHAIR_SCRIPT = `(function(w,d){'use strict';var CR=/^[a-z0-9][a-z0-9_-]{1,31}$/,SR=/^[a-z0-9][a-z0-9-]{1,47}$/,VR=/^[a-zA-Z0-9_-]{4,64}$/,el=d.currentScript,rp=el?el.getAttribute('data-program')||'':'',prog=SR.test(rp.trim().toLowerCase())?rp.trim().toLowerCase():'',rd=el?parseInt(el.getAttribute('data-cookie-days')||'60',10):60,days=!isNaN(rd)&&rd>=1&&rd<=365?rd:60,origin='';try{origin=el&&el.src?new URL(el.src,w.location.href).origin:w.location.origin}catch(e){origin=w.location.origin}function rc(n){var ps=(d.cookie||'').split(';');for(var i=0;i<ps.length;i++){var x=ps[i].indexOf('=');if(x!==-1&&ps[i].slice(0,x).trim()===n){try{return decodeURIComponent(ps[i].slice(x+1).trim())}catch(e){return null}}}return null}function wc(n,v,dy){d.cookie=n+'='+encodeURIComponent(v)+'; Path=/; Max-Age='+Math.floor(dy*86400)+'; SameSite=Lax'+(w.location.protocol==='https:'?'; Secure':'')}function sc(v){if(typeof v!=='string')return null;var s=v.trim().toLowerCase();return CR.test(s)?s:null}function gv(){var c='abcdefghijklmnopqrstuvwxyz0123456789',o='vis_';for(var i=0;i<16;i++)o+=c.charAt(Math.floor(Math.random()*c.length));return o}var ev=rc('shair_vid'),vid=ev&&VR.test(ev)?ev:gv(),p=new URLSearchParams(w.location.search||''),inc=sc(p.get('via')||p.get('ref')),act=inc||sc(rc('shair_ref'))||null;if(inc){wc('shair_ref',inc,days);wc('shair_vid',vid,days);try{fetch(origin+'/api/track/click',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:inc,program:prog||undefined,visitorId:vid,landingUrl:w.location.href,referrerUrl:d.referrer||undefined}),keepalive:true,mode:'cors'}).then(function(r){return r.ok?r.json():null}).then(function(j){if(j&&typeof j.cookieWindowDays==='number'&&j.cookieWindowDays>=1){wc('shair_ref',inc,j.cookieWindowDays);wc('shair_vid',vid,j.cookieWindowDays)}}).catch(function(){})}catch(e){}}w.Shair={version:'1.0.0',program:prog||null,referral:act,visitorId:vid,getCheckoutParams:function(){return act?{client_reference_id:act,metadata:{shair_referral:act,shair_visitor_id:vid}}:{}}};})(window,document);`;

const ETAG = `"shair-${crypto.createHash('sha256').update(SHAIR_SCRIPT).digest('hex').slice(0, 16)}"`;
const BASE_HEADERS = {
  'Content-Type': 'application/javascript; charset=utf-8',
  'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
  ETag: ETAG,
  'X-Content-Type-Options': 'nosniff',
};

export async function GET(request: NextRequest) {
  if (request.headers.get('if-none-match') === ETAG) {
    return new NextResponse(null, { status: 304, headers: BASE_HEADERS });
  }
  return new NextResponse(SHAIR_SCRIPT, { status: 200, headers: BASE_HEADERS });
}
