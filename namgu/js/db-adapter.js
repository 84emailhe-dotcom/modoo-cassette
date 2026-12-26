/* ============================================================
   모두의 카세트 — Supabase 연동 어댑터 (2026-12-26)
   ------------------------------------------------------------
   · 외부 라이브러리(CDN) 없이 Supabase REST · Auth · Storage 를 fetch 로 직접 호출합니다.
   · window.CASSETTE_CONFIG 의 SUPABASE_URL / SUPABASE_ANON_KEY 가
     비어 있으면 isRemote() = false → 앱은 기존 체험판(localStorage) 그대로 동작합니다.
   · 값이 채워지면 아래를 Supabase 로 수행합니다.
       - 로그인: 이메일 6자리 인증 코드(OTP — 기기 간 code_verifier 불필요) + 매직링크(PKCE, 지원 안 되면 hash 토큰 방식)
       - 매물: 목록/등록/수정/상태변경/삭제 (연락처는 listing_contacts 에 따로 저장)
       - 승인형 연락처: 요청 → 작성자 승인 → 승인된 요청자만 listing_contacts 조회
       - 신고/문의 접수, 초대 코드 확인(RPC), 사진 업로드·서명 URL
   · 공개 키(Publishable key / anon key) + 로그인 토큰만 사용합니다. service_role 키는 쓰지 않으며,
     실제 접근 권한은 전부 서버 RLS(supabase/schema.sql)가 결정합니다.
   ============================================================ */
(function () {
  'use strict';

  var CFG = window.CASSETTE_CONFIG || {};
  var URL_BASE = String(CFG.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  var ANON_KEY = String(CFG.SUPABASE_ANON_KEY || '').trim();
  var GROUP_CODE = CFG.GROUP_CODE === 'namgu' ? 'namgu' : 'hubase';
  var GROUP_NAME = CFG.GROUP_NAME || (GROUP_CODE === 'namgu' ? '대구 남구약사회' : '휴베이스');
  var BUCKET = CFG.STORAGE_BUCKET || 'cassette-photos';
  var CROSS_GROUP = !!CFG.CROSS_GROUP_BROWSE;
  var APP_PREFIX = GROUP_CODE === 'namgu' ? 'namgu' : 'modoo';
  var AUTH_KEY = APP_PREFIX + '-cassette-auth-v1';
  var PKCE_KEY = APP_PREFIX + '-cassette-pkce-v1';
  var SIGNED_TTL = 3600;
  var MAX_PHOTOS = 3;

  /* ---------- 설정 확인 ---------- */
  function isRemote() {
    if (!/^https?:\/\/\S+$/i.test(URL_BASE)) return false;
    if (ANON_KEY.length < 20) return false;
    if (/YOUR|PLACEHOLDER|여기에/i.test(ANON_KEY)) return false;
    return true;
  }

  /* ---------- 작은 도우미 ---------- */
  function nowSec() { return Math.floor(Date.now() / 1000); }
  function shallow(o) { var r = {}; for (var k in o) { if (Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k]; } return r; }
  function randomToken(n) {
    var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var out = '';
    var arr = new Uint8Array(n);
    (window.crypto || window.msCrypto).getRandomValues(arr);
    for (var i = 0; i < n; i++) out += chars.charAt(arr[i] % chars.length);
    return out;
  }
  function newId() {
    if (window.crypto && window.crypto.randomUUID) {
      try { return window.crypto.randomUUID(); } catch (e) { /* 아래 폴백 */ }
    }
    var b = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var h = [];
    for (var i = 0; i < 16; i++) h.push((b[i] + 0x100).toString(16).slice(1));
    return h.slice(0, 4).join('') + '-' + h.slice(4, 6).join('') + '-' + h.slice(6, 8).join('') + '-' + h.slice(8, 10).join('') + '-' + h.slice(10).join('');
  }

  /* ---------- 세션 ---------- */
  var session = null;
  var authListeners = [];
  var authError = null;

  function readSession() {
    try {
      var raw = localStorage.getItem(AUTH_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.access_token || !s.expires_at) return null;
      return s;
    } catch (e) { return null; }
  }
  function writeSession(s) {
    session = s || null;
    try {
      if (s) localStorage.setItem(AUTH_KEY, JSON.stringify(s));
      else localStorage.removeItem(AUTH_KEY);
    } catch (e) { /* 저장소를 못 쓰면 이번 방문 동안만 로그인 유지 */ }
  }
  function setSessionFromToken(tok, prev) {
    var s = {
      access_token: tok.access_token,
      refresh_token: tok.refresh_token || (prev && prev.refresh_token) || '',
      expires_at: tok.expires_at || (nowSec() + (Number(tok.expires_in) || 3600)),
      user: tok.user || (prev && prev.user) || null
    };
    writeSession(s);
    return s;
  }
  function onAuthChange(fn) {
    if (typeof fn === 'function') authListeners.push(fn);
  }
  function notifyAuth() {
    authListeners.forEach(function (fn) { try { fn(); } catch (e) { /* 무시 */ } });
  }

  /* ---------- HTTP ---------- */
  function friendlyError(status, data) {
    var msg = (data && (data.message || data.msg || data.error_description || data.error)) || '';
    var code = data && data.code;
    if (status === 401 || code === 'PGRST301' || /jwt|token/i.test(msg)) return '다시 로그인해 주세요.';
    if (code === '42501' || /row-level security|permission denied/i.test(msg)) {
      return '권한이 없어요. 베타 인증(초대 코드)을 완료했는지 확인해 주세요.';
    }
    if (code === '23505') return '이미 접수된 내용이 있어요.';
    if (code === '23514' || code === '23502' || code === '23503') return '입력값을 다시 확인해 주세요.';
    if (code === 'PGRST202' || /could not find the function/i.test(msg)) return '서버 설정(schema.sql)을 다시 실행해 주세요.';
    return msg ? ('요청을 처리하지 못했어요: ' + msg) : ('요청을 처리하지 못했어요 (' + status + ')');
  }

  function http(method, path, body, opts) {
    opts = opts || {};
    var headers = { apikey: ANON_KEY };
    // 신형 Publishable key(sb_publishable_…)는 JWT 가 아니라서 Authorization 에 넣지 않습니다.
    // 항상 apikey 헤더만 보내고, Authorization 은 실제 로그인 access_token 이 있을 때만 붙입니다.
    var bearer = (opts.token !== undefined) ? opts.token : ((session && session.access_token) || null);
    if (bearer) {
      headers['Authorization'] = 'Bearer ' + bearer;
    }
    var init = { method: method, headers: headers };
    if (opts.headers) {
      for (var hk in opts.headers) { if (Object.prototype.hasOwnProperty.call(opts.headers, hk)) headers[hk] = opts.headers[hk]; }
    }
    if (opts.prefer) headers['Prefer'] = opts.prefer;
    if (body !== undefined && body !== null) {
      var isRaw = (typeof body === 'string') || (window.Blob && body instanceof Blob) || (window.ArrayBuffer && body instanceof ArrayBuffer);
      if (isRaw) {
        init.body = body;
      } else {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(body);
      }
    }
    if (opts.signal) init.signal = opts.signal;
    return fetch(URL_BASE + path, init).then(function (res) {
      var ct = res.headers.get('content-type') || '';
      var parse;
      if (res.status === 204) {
        parse = Promise.resolve(null);
      } else if (ct.indexOf('application/json') !== -1) {
        parse = res.json().catch(function () { return null; });
      } else {
        parse = res.text().catch(function () { return ''; });
      }
      return parse.then(function (data) {
        if (res.ok) return data;
        var err = new Error(friendlyError(res.status, data));
        err.status = res.status;
        err.data = data;
        throw err;
      });
    }, function () {
      throw new Error('인터넷 연결을 확인해 주세요. (서버에 닿지 않았어요)');
    });
  }

  /* ---------- 인증(Auth) ---------- */
  function refreshSession() {
    if (!session || !session.refresh_token) return Promise.reject(new Error('다시 로그인해 주세요.'));
    return http('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh_token }, { token: null }).then(function (tok) {
      var s = setSessionFromToken(tok, session);
      if (!s.user) {
        return http('GET', '/auth/v1/user').then(function (u) { s.user = u; writeSession(s); return s; });
      }
      return s;
    });
  }

  function ensureFreshSession() {
    if (!session) session = readSession();
    if (!session) return Promise.resolve(null);
    if (session.expires_at - 90 > nowSec()) return Promise.resolve(session);
    if (!session.refresh_token) return Promise.resolve(session);
    return refreshSession().catch(function () { writeSession(null); return null; });
  }

  function parseHash(hash) {
    var out = {};
    String(hash || '').replace(/^#/, '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      if (i === -1) return;
      out[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' '));
    });
    return out;
  }

  function cleanUrl() {
    try {
      var u = new URL(location.href);
      ['code', 'state', 'error', 'error_description', 'error_code'].forEach(function (k) { u.searchParams.delete(k); });
      var qs = u.searchParams.toString();
      history.replaceState(null, '', u.pathname + (qs ? '?' + qs : ''));
    } catch (e) { /* 무시 */ }
  }

  function exchangeCode(code) {
    var verifier = null;
    try { verifier = localStorage.getItem(PKCE_KEY); } catch (e) { /* 무시 */ }
    var body = { auth_code: code };
    if (verifier) body.code_verifier = verifier;
    return http('POST', '/auth/v1/token?grant_type=pkce', body, { token: null }).then(function (tok) {
      try { localStorage.removeItem(PKCE_KEY); } catch (e) { /* 무시 */ }
      return setSessionFromToken(tok);
    });
  }

  function base64Url(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function pkceChallenge(verifier) {
    if (!window.crypto || !window.crypto.subtle || !window.TextEncoder) return Promise.resolve(null);
    var data = new TextEncoder().encode(verifier);
    return window.crypto.subtle.digest('SHA-256', data).then(function (buf) {
      return base64Url(new Uint8Array(buf));
    }, function () { return null; });
  }

  function signInWithOtp(email) {
    var verifier = randomToken(64);
    return pkceChallenge(verifier).then(function (challenge) {
      var body = {
        email: email,
        create_user: true,
        data: { group_code: GROUP_CODE }
      };
      if (challenge) {
        body.code_challenge = challenge;
        body.code_challenge_method = 's256';
        try { localStorage.setItem(PKCE_KEY, verifier); } catch (e) { /* 무시 */ }
      }
      var redirect = '';
      try { redirect = location.origin + location.pathname; } catch (e) { /* 무시 */ }
      var path = '/auth/v1/otp' + (redirect ? '?redirect_to=' + encodeURIComponent(redirect) : '');
      return http('POST', path, body, { token: null }).then(function () { return { sent: true, pkce: !!challenge }; });
    });
  }

  /* ---------- 6자리 이메일 인증 코드(OTP) 로그인 ----------
     PC에서 로그인 링크를 요청하고 폰에서 메일을 여는(또는 크롬↔삼성인터넷 교차) 경우
     PKCE code_verifier 가 기기 간 공유되지 않아 링크가 만료됐다는 오류가 났습니다.
     6자리 숫자 OTP 는 code_verifier 가 전혀 필요 없어 어느 기기에서 메일을 열어도 로그인됩니다.
     (같은 기기에서 매직링크를 누르는 기존 방식도 signInWithOtp 로 계속 지원합니다) */
  var OTP_LEN = 6;
  var OTP_WRONG_MSG = '인증 코드가 맞지 않거나 만료됐어요. 다시 확인해 주세요.';
  var OTP_LATER_MSG = '잠시 후 다시 시도해 주세요.';
  var LINK_CROSS_DEVICE_MSG = '링크를 다른 기기에서 여셨거나 만료됐어요. 아래에 이메일을 넣고 6자리 숫자로 로그인해 주세요.';

  function otpErrorMessage(err) {
    var d = (err && err.data) || {};
    var status = err && err.status;
    var code = String(d.error_code || d.code || '').toLowerCase();
    var msg = String(d.msg || d.message || d.error_description || (err && err.message) || '');
    var blob = code + ' ' + msg;
    // 너무 많은 시도·요청 제한 → 잠시 후 다시
    if (status === 429 || /rate[_ ]?limit|too many|over_request/.test(blob)) return OTP_LATER_MSG;
    // 잘못된 코드·만료된 코드(otp_expired·invalid_otp·validation_failed 등)
    if (status === 400 || status === 401 || status === 403 || status === 422 || /otp|token|expired|invalid|validation_failed/.test(blob)) return OTP_WRONG_MSG;
    // 네트워크 오류(http 가 만든 메시지)는 그대로 안내
    if (!status) return msg || '인터넷 연결을 확인해 주세요. (서버에 닿지 않았어요)';
    return OTP_WRONG_MSG;
  }

  // POST /auth/v1/verify { type:'email', email, token } — apikey 헤더만 보내고(로그인 전) 성공 시 세션 저장
  function verifyEmailOtp(email, token) {
    var addr = String(email || '').trim();
    var clean = String(token || '').replace(/\D/g, '').slice(0, OTP_LEN);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) {
      return Promise.reject(new Error('이메일 주소를 정확히 적어 주세요. 예) name@naver.com'));
    }
    if (clean.length !== OTP_LEN) {
      return Promise.reject(new Error('6자리 숫자를 모두 입력해 주세요.'));
    }
    return http('POST', '/auth/v1/verify', { type: 'email', email: addr, token: clean }, { token: null }).then(function (tok) {
      if (!tok || !tok.access_token) throw new Error(OTP_WRONG_MSG);
      try { localStorage.removeItem(PKCE_KEY); } catch (e) { /* 무시 */ }
      // 기존 세션 저장 경로(setSessionFromToken → writeSession)로 access·refresh·만료·user 저장
      var s = setSessionFromToken(tok);
      notifyAuth();
      return s;
    }, function (err) {
      throw new Error(otpErrorMessage(err));
    });
  }

  function signOut() {
    var p = session && session.access_token
      ? http('POST', '/auth/v1/logout', {}, { token: null, headers: { Authorization: 'Bearer ' + session.access_token } }).catch(function () { return null; })
      : Promise.resolve(null);
    return p.then(function () { writeSession(null); notifyAuth(); });
  }

  // 앱 시작 시 1회: 로그인 링크로 돌아온 토큰/코드 처리 + 저장된 세션 확인
  function init() {
    if (!isRemote()) return Promise.resolve({ remote: false, signedIn: false });
    session = readSession();
    authError = null;

    var h = parseHash(location.hash);
    var q = {};
    try {
      var sp = new URLSearchParams(location.search);
      sp.forEach(function (v, k) { q[k] = v; });
    } catch (e) { /* 구형 브라우저 */ }

    var prep;
    if (h.access_token) {
      // 방식 1: 매직링크가 #access_token=... 로 돌아오는 경우
      prep = Promise.resolve().then(function () {
        setSessionFromToken({
          access_token: h.access_token,
          refresh_token: h.refresh_token,
          expires_in: Number(h.expires_in) || 3600,
          expires_at: h.expires_at ? Number(h.expires_at) : undefined
        });
        cleanUrl();
      });
    } else if (q.error || h.error) {
      // PKCE 링크를 다른 기기에서 열었거나 만료(?error_code=otp_expired 등) → 무서운 빨간 문구 대신 6자리 코드 안내
      authError = LINK_CROSS_DEVICE_MSG;
      cleanUrl();
      prep = Promise.resolve();
    } else if (q.code) {
      // 방식 2: PKCE 매직링크가 ?code=... 로 돌아오는 경우 (Supabase 기본)
      prep = exchangeCode(q.code).then(cleanUrl, function () {
        // 다른 기기에서 연 링크는 이 기기에 code_verifier 가 없어 교환이 실패합니다 → 같은 안내
        authError = LINK_CROSS_DEVICE_MSG;
        cleanUrl();
      });
    } else {
      prep = Promise.resolve();
    }

    return prep.then(function () {
      session = readSession();
      return ensureFreshSession();
    }).then(function (s) {
      if (!s) return { remote: true, signedIn: false, error: authError };
      return http('GET', '/auth/v1/user').then(function (u) {
        s.user = u;
        writeSession(s);
        return { remote: true, signedIn: true, user: u };
      }, function () {
        return refreshSession().then(function (s2) {
          return http('GET', '/auth/v1/user').then(function (u) {
            s2.user = u;
            writeSession(s2);
            return { remote: true, signedIn: true, user: u };
          });
        }, function () {
          writeSession(null);
          return { remote: true, signedIn: false, error: authError };
        });
      });
    });
  }

  /* ---------- REST 도우미 ---------- */
  function rest(table) { return '/rest/v1/' + table; }
  function rpc(fnName, body) { return http('POST', '/rest/v1/rpc/' + fnName, body); }
  function getRows(table, query) { return http('GET', rest(table) + (query ? '?' + query : '')); }
  function insertRow(table, obj, returning) {
    return http('POST', rest(table), obj, returning ? { prefer: 'return=representation' } : {});
  }
  function updateRows(table, matchQuery, patch) {
    return http('PATCH', rest(table) + '?' + matchQuery, patch, { prefer: 'return=representation' });
  }
  function deleteRows(table, matchQuery) {
    return http('DELETE', rest(table) + '?' + matchQuery);
  }
  function inList(ids) { return 'in.(' + ids.join(',') + ')'; }

  /* ---------- 사진(Storage) ---------- */
  var signedCache = {}; // path -> { url, exp }

  function signPaths(paths) {
    return http('POST', '/storage/v1/object/sign/' + BUCKET, { expiresIn: SIGNED_TTL, paths: paths }).then(function (data) {
      if (Array.isArray(data)) {
        return data.map(function (it) {
          return { path: it.path || '', signedURL: it.signedURL || it.signedUrl || '', error: it.error || null };
        });
      }
      if (data && (data.signedURL || data.signedUrl)) {
        return [{ path: paths[0], signedURL: data.signedURL || data.signedUrl }];
      }
      return [];
    });
  }

  function resolvePhotoUrls(paths) {
    var now = nowSec();
    var out = {};
    var missing = [];
    (paths || []).forEach(function (p) {
      if (!p || /^https?:\/\//i.test(p)) { if (p) out[p] = p; return; }
      var c = signedCache[p];
      if (c && c.exp > now + 60) out[p] = c.url;
      else missing.push(p);
    });
    if (!missing.length) return Promise.resolve(out);
    return signPaths(missing).then(function (list) {
      (list || []).forEach(function (it) {
        if (it && it.path && it.signedURL) {
          var full = URL_BASE + '/storage/v1' + it.signedURL;
          signedCache[it.path] = { url: full, exp: now + SIGNED_TTL };
          out[it.path] = full;
        }
      });
      return out;
    }).catch(function () { return out; });
  }

  function dataUrlToBlob(dataUrl) {
    var parts = String(dataUrl).split(',');
    var mime = (parts[0].match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
    var bin = atob(parts[1] || '');
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  function uploadPhoto(path, dataUrl) {
    return http('POST', '/storage/v1/object/' + BUCKET + '/' + path, dataUrlToBlob(dataUrl), {
      headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }
    });
  }

  function storagePathFromUrl(u) {
    var markers = [
      '/storage/v1/object/sign/' + BUCKET + '/',
      '/storage/v1/object/public/' + BUCKET + '/',
      '/storage/v1/object/authenticated/' + BUCKET + '/'
    ];
    for (var i = 0; i < markers.length; i++) {
      var idx = u.indexOf(markers[i]);
      if (idx !== -1) {
        var restPath = u.slice(idx + markers[i].length);
        var qIdx = restPath.indexOf('?');
        if (qIdx !== -1) restPath = restPath.slice(0, qIdx);
        return decodeURIComponent(restPath);
      }
    }
    return null;
  }

  // 화면에 보이는 사진 목록(미리보기 data: / 서명 URL / 저장 경로) → photo_urls 에 넣을 경로 배열
  function buildPhotoPaths(listingId, photos) {
    var arr = (Array.isArray(photos) ? photos : []).slice(0, MAX_PHOTOS);
    var out = [];
    var chain = Promise.resolve();
    var uid = (session && session.user && session.user.id) || '';
    arr.forEach(function (p, i) {
      chain = chain.then(function () {
        if (!p) return;
        if (/^data:/.test(p)) {
          var path = uid + '/' + listingId + '/' + (i + 1) + '-' + randomToken(6) + '.jpg';
          return uploadPhoto(path, p).then(function () { out.push(path); });
        }
        var sp = storagePathFromUrl(p);
        if (sp) { out.push(sp); return; }
        if (!/^https?:\/\//i.test(p)) { out.push(p); return; }
        out.push(p); // 외부 주소는 그대로 보관
      });
    });
    return chain.then(function () { return out; });
  }

  function deletePhotos(paths) {
    var list = (paths || []).filter(function (p) { return p && !/^https?:\/\//i.test(p); });
    if (!list.length) return Promise.resolve();
    return http('DELETE', '/storage/v1/object/' + BUCKET, { prefixes: list }).catch(function () { /* 정리 실패는 무시 */ });
  }

  /* ---------- 다중 소속(멤버십) ----------
     한 이메일 계정이 hubase·namgu 두 그룹에 소속될 수 있습니다(supabase/migration_multi_group.sql).
     아직 마이그레이션 전인 옛 DB에서도 그대로 동작해야 하므로(하위 호환):
       · ensure_membership 호출 실패 → 삼키고 진행
       · user_memberships 조회 실패 → null 취급하고 profiles 로 폴백
       · verify_invite_code 2인자 호출 실패 → 1인자(p_code)로 폴백 */
  var membershipEnsured = {};

  // 로그인한 회원이 이 그룹 소속 행을 갖도록 loadWorkspace 전에 한 번 보장합니다.
  function ensureMembership(uid) {
    if (!uid) return Promise.resolve(false);
    if (membershipEnsured[uid]) return Promise.resolve(true);
    membershipEnsured[uid] = true;
    return rpc('ensure_membership', { p_group: GROUP_CODE }).then(function (ok) {
      return ok === true;
    }, function () {
      return false; // 옛 DB에는 함수가 아직 없음 — 조용히 넘어감
    });
  }

  // 내 소속(그룹별 초대 인증) 행 — 옛 DB(테이블 없음)면 null
  function getMemberships(uid) {
    return getRows('user_memberships', 'select=group_code,invite_verified&user_id=eq.' + uid)
      .then(function (rows) { return Array.isArray(rows) ? rows : null; }, function () { return null; });
  }

  // 인증 판단 1순위: user_memberships 의 이 그룹 행 → 없으면 profiles(group_code·invite_verified) 폴백
  function resolveVerified(profile, memberships) {
    if (memberships) {
      for (var i = 0; i < memberships.length; i++) {
        var m = memberships[i];
        if (m && m.group_code === GROUP_CODE) {
          return { verified: m.invite_verified === true, source: 'membership' };
        }
      }
    }
    return {
      verified: !!(profile && profile.group_code === GROUP_CODE && profile.invite_verified),
      source: 'profile'
    };
  }

  /* ---------- 워크스페이스 읽기 ---------- */
  function loadWorkspace() {
    return ensureFreshSession().then(function (s) {
      if (!s || !s.user) return { signedIn: false };
      var uid = s.user.id;
      // 로그인 직후: 이 그룹 소속을 먼저 보장한 뒤(실패해도 계속) 워크스페이스를 읽습니다
      return ensureMembership(uid).then(function () {
        var listingsQuery = 'select=*&order=created_at.desc';
        if (!CROSS_GROUP) listingsQuery += '&group_code=eq.' + GROUP_CODE;

        return Promise.all([
          getRows('profiles', 'select=*&id=eq.' + uid),
          getRows('listings', listingsQuery),
          getRows('contact_requests', 'select=*&requester_id=eq.' + uid + '&order=created_at.desc'),
          getRows('listing_contacts', 'select=listing_id,contact_type,contact_value&owner_id=eq.' + uid),
          getMemberships(uid)
        ]);
      }).then(function (res) {
        var profile = (res[0] && res[0][0]) || null;
        var listings = res[1] || [];
        var mineOut = res[2] || [];
        var ownContacts = res[3] || [];
        var memberships = res[4];

        // 트리거가 프로필을 못 만든 예외 상황이면 여기서 한 번 만들어 줍니다
        var pProfile = profile
          ? Promise.resolve(profile)
          : insertRow('profiles', { id: uid, nickname: '약사 ' + uid.slice(0, 4), group_code: GROUP_CODE }, true)
              .then(function (rows) { return (rows && rows[0]) || null; }, function () { return null; });

        var myListingIds = listings.filter(function (l) { return l.owner_id === uid; }).map(function (l) { return l.id; });
        var approvedIds = mineOut.filter(function (r) { return r.status === 'approved'; }).map(function (r) { return r.listing_id; });

        var pIncoming = myListingIds.length
          ? getRows('contact_requests', 'select=*&listing_id=' + inList(myListingIds) + '&order=created_at.desc')
          : Promise.resolve([]);
        var pApproved = approvedIds.length
          ? getRows('listing_contacts', 'select=listing_id,contact_type,contact_value&listing_id=' + inList(approvedIds))
          : Promise.resolve([]);

        return Promise.all([pProfile, pIncoming, pApproved]).then(function (res2) {
          profile = res2[0];
          var incoming = (res2[1] || []).filter(function (r) { return r.requester_id !== uid; });
          var contacts = ownContacts.concat(res2[2] || []);

          var paths = [];
          listings.forEach(function (l) {
            (l.photo_urls || []).forEach(function (p) {
              if (p && !/^https?:\/\//i.test(p) && paths.indexOf(p) === -1) paths.push(p);
            });
          });

          var vr = resolveVerified(profile, memberships);
          return resolvePhotoUrls(paths).then(function (map) {
            return {
              signedIn: true,
              user: s.user,
              profile: profile,
              memberships: memberships || [],
              verified: vr.verified,
              verifiedSource: vr.source,
              listings: listings,
              myRequests: mineOut,
              incomingRequests: incoming,
              contacts: contacts,
              photoUrlMap: map
            };
          });
        });
      });
    });
  }

  /* ---------- 쓰기 동작 ---------- */
  function requireUser() {
    if (!session || !session.user) throw new Error('다시 로그인해 주세요.');
    return session.user;
  }

  function createListing(payload, contact, photos) {
    var uid;
    try { uid = requireUser().id; } catch (e) { return Promise.reject(e); }
    var id = newId();
    var row = shallow(payload);
    row.id = id;
    row.owner_id = uid;
    row.group_code = GROUP_CODE;
    // status 는 서버 기본값('active')을 씁니다 — INSERT 컬럼 권한에 status 제외

    return buildPhotoPaths(id, photos).then(function (paths) {
      row.photo_urls = paths;
      return insertRow('listings', row, true);
    }).then(function (rows) {
      var created = (Array.isArray(rows) && rows[0]) || row;
      return insertRow('listing_contacts', {
        listing_id: id,
        owner_id: uid,
        contact_type: contact.contact_type,
        contact_value: contact.contact_value
      }).then(function () {
        return created;
      }, function (err) {
        // 연락처 저장 실패 → 매물·사진 정리 후 원래 오류를 그대로 알림
        return deleteRows('listings', 'id=eq.' + id).catch(function () {}).then(function () {
          return deletePhotos(row.photo_urls);
        }).then(function () { throw err; });
      });
    });
  }

  function updateListing(id, payload, contact, photos) {
    try { requireUser(); } catch (e) { return Promise.reject(e); }
    var row = shallow(payload);
    return buildPhotoPaths(id, photos).then(function (paths) {
      row.photo_urls = paths;
      return updateRows('listings', 'id=eq.' + id, row);
    }).then(function () {
      if (!contact) return null;
      return updateRows('listing_contacts', 'listing_id=eq.' + id, {
        contact_type: contact.contact_type,
        contact_value: contact.contact_value
      }).then(function (rows) {
        // 연락처 행이 아직 없으면 새로 넣기
        if (rows && rows.length) return null;
        var uid = session.user.id;
        return insertRow('listing_contacts', {
          listing_id: id, owner_id: uid,
          contact_type: contact.contact_type, contact_value: contact.contact_value
        }).catch(function () { return null; });
      });
    });
  }

  function setListingStatus(id, status) {
    return updateRows('listings', 'id=eq.' + id, { status: status });
  }

  function deleteListing(id, photoPaths) {
    return deleteRows('listings', 'id=eq.' + id).then(function () {
      return deletePhotos(photoPaths);
    });
  }

  function submitRequest(listingId, memo, existingId) {
    var uid;
    try { uid = requireUser().id; } catch (e) { return Promise.reject(e); }
    var pre = existingId ? deleteRows('contact_requests', 'id=eq.' + existingId) : Promise.resolve();
    return pre.then(function () {
      return insertRow('contact_requests', { listing_id: listingId, requester_id: uid, memo: memo || '' });
    });
  }

  function setRequestStatus(id, status) {
    var patch = { status: status };
    patch.responded_at = (status === 'pending') ? null : new Date().toISOString();
    return updateRows('contact_requests', 'id=eq.' + id, patch);
  }

  function createReport(rep) {
    var uid;
    try { uid = requireUser().id; } catch (e) { return Promise.reject(e); }
    return insertRow('reports', {
      listing_id: rep.listing_id || null,
      reporter_id: uid,
      kind: rep.kind || 'report',
      reason: rep.reason || '기타',
      memo: rep.memo || ''
    });
  }

  function verifyInviteCode(code) {
    var c = String(code || '');
    // 새 DB: 그룹별 확인 { p_code, p_group } — 그 그룹의 초대 코드만 인정
    return rpc('verify_invite_code', { p_code: c, p_group: GROUP_CODE }).then(function (ok) {
      return ok === true;
    }, function () {
      // 옛 DB(1인자 함수 verify_invite_code(p_code)) 폴백
      return rpc('verify_invite_code', { p_code: c }).then(function (ok) {
        return ok === true;
      });
    });
  }

  /* ---------- 로그인 화면(공용 DB 모드에서만 사용) ---------- */
  function ensureStyles() {
    if (document.getElementById('cassetteAuthStyle')) return;
    var st = document.createElement('style');
    st.id = 'cassetteAuthStyle';
    st.textContent = [
      '.cassette-auth-gate{position:fixed;inset:0;z-index:120;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(15,25,28,.55);overflow-y:auto;}',
      '.cassette-auth-card{width:100%;max-width:420px;background:#fff;border-radius:20px;padding:22px 20px 18px;box-shadow:0 18px 50px rgba(0,0,0,.25);}',
      '.cassette-auth-card h2{font-size:19px;font-weight:800;letter-spacing:-.02em;color:#14201f;margin:8px 0 6px;}',
      '.cassette-auth-desc{font-size:13px;line-height:1.6;color:#4F6664;margin:0 0 14px;}',
      '.cassette-auth-note{font-size:12px;line-height:1.55;color:#6C7E7C;margin:12px 0 0;}',
      '.cassette-auth-group{margin:10px 0 0;font-size:11.5px;color:#849593;text-align:right;}',
      '.cassette-auth-badge{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:14px;background:rgba(15,126,140,.12);font-size:22px;}',
      '.cassette-auth-sent{background:#F1F8F7;border:1px solid #CFE6E2;border-radius:14px;padding:14px;font-size:13.5px;line-height:1.6;color:#173B38;word-break:break-all;}',
      '.cassette-auth-sent b{font-weight:800;}',
      '.cassette-auth-again{margin-top:12px;}',
      '.cassette-auth-account{background:#F4F7F7;border:1px solid #E1E9E8;border-radius:13px;padding:12px 13px;margin-bottom:12px;font-size:12.5px;color:#3E5351;line-height:1.55;word-break:break-all;}',
      '.cassette-auth-account b{display:block;font-size:13.5px;color:#14201f;font-weight:800;margin-top:2px;}',
      '.cassette-auth-card .beta-form input{height:50px;font-size:16px;font-weight:600;letter-spacing:0;text-align:left;text-transform:none;}',
      '.cassette-auth-info{background:#F1F8F7;border:1px solid #CFE6E2;border-radius:12px;padding:11px 12px;font-size:12.5px;line-height:1.55;color:#173B38;font-weight:600;margin:2px 0;}',
      '.cassette-auth-otp-form{margin-top:14px;}',
      '.cassette-auth-card .beta-form input.cassette-auth-otp{height:60px;font-size:27px;font-weight:800;letter-spacing:.34em;padding:0 0 0 .34em;text-align:center;text-transform:none;font-variant-numeric:tabular-nums;}',
      '.cassette-auth-card .beta-form input.cassette-auth-otp::placeholder{font-size:25px;letter-spacing:.34em;font-weight:800;color:#B8C6C4;}',
      '.cassette-auth-sub{display:flex;align-items:center;justify-content:center;gap:8px;margin-top:12px;flex-wrap:wrap;}',
      '.cassette-auth-sub .text-btn{font-size:13px;font-weight:700;color:var(--accent-dark);padding:6px 4px;}',
      '.cassette-auth-sub .text-btn:disabled{color:#9AA9A8;text-decoration:none;cursor:default;}',
      '.cassette-auth-dot{color:#9AA9A8;}',
      '.cassette-auth-linknote{text-align:center;margin-top:10px;}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function hideLoginGate() {
    var g = document.getElementById('cassetteAuthGate');
    if (g && g.parentNode) g.parentNode.removeChild(g);
  }

  function showLoginGate(opts) {
    opts = opts || {};
    if (!isRemote()) return;
    ensureStyles();
    hideLoginGate();

    var gate = document.createElement('div');
    gate.id = 'cassetteAuthGate';
    gate.className = 'cassette-auth-gate';
    gate.setAttribute('role', 'dialog');
    gate.setAttribute('aria-modal', 'true');
    gate.setAttribute('aria-label', '모두의 카세트 로그인');
    gate.innerHTML =
      '<div class="cassette-auth-card">' +
        '<div id="cassetteAuthStep1">' +
          '<span class="cassette-auth-badge" aria-hidden="true">🔐</span>' +
          '<h2>모두의 카세트 로그인</h2>' +
          '<p class="cassette-auth-desc">' + escapeHtml(GROUP_NAME) + ' 약사님들과 함께 쓰는 공용 게시판이에요.<br>' +
            '이메일 주소로 <b>6자리 인증 코드</b>를 보내드려요. 비밀번호는 없어요.</p>' +
          '<form id="cassetteAuthForm" class="beta-form" novalidate>' +
            '<label class="field-label" for="cassetteAuthEmail">이메일</label>' +
            '<input id="cassetteAuthEmail" type="email" inputmode="email" autocomplete="email" placeholder="예) name@naver.com" maxlength="120">' +
            '<p class="field-error" id="cassetteAuthError" hidden></p>' +
            '<button type="submit" class="btn btn-primary btn-block" id="cassetteAuthSend">인증 코드 받기</button>' +
          '</form>' +
          '<p class="cassette-auth-note">처음이어도 이메일만 있으면 자동으로 가입돼요. 받은 6자리 숫자를 다음 화면에 넣으면 로그인돼요.</p>' +
          '<p class="cassette-auth-group">그룹 · ' + escapeHtml(GROUP_NAME) + '</p>' +
        '</div>' +
        '<div id="cassetteAuthStep2" hidden>' +
          '<span class="cassette-auth-badge" aria-hidden="true">✉️</span>' +
          '<h2>6자리 인증 코드를 입력해 주세요</h2>' +
          '<div class="cassette-auth-sent" id="cassetteAuthSentBox"></div>' +
          '<form id="cassetteAuthOtpForm" class="beta-form cassette-auth-otp-form" novalidate>' +
            '<label class="field-label" for="cassetteAuthOtp">6자리 숫자</label>' +
            '<input id="cassetteAuthOtp" class="cassette-auth-otp" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" placeholder="000000" aria-describedby="cassetteAuthOtpError">' +
            '<p class="field-error" id="cassetteAuthOtpError" hidden></p>' +
            '<button type="submit" class="btn btn-primary btn-block" id="cassetteAuthVerify">확인하고 로그인</button>' +
          '</form>' +
          '<div class="cassette-auth-sub">' +
            '<button type="button" class="text-btn" id="cassetteAuthChangeEmail">이메일 바꾸기</button>' +
            '<span class="cassette-auth-dot" aria-hidden="true">·</span>' +
            '<button type="button" class="text-btn" id="cassetteAuthResend">다시 보내기</button>' +
          '</div>' +
          '<p class="cassette-auth-note cassette-auth-linknote">같은 기기라면 메일 속 링크를 눌러도 바로 로그인돼요.</p>' +
          '<p class="cassette-auth-group">그룹 · ' + escapeHtml(GROUP_NAME) + '</p>' +
        '</div>' +
      '</div>';
    document.body.appendChild(gate);

    var step1 = gate.querySelector('#cassetteAuthStep1');
    var step2 = gate.querySelector('#cassetteAuthStep2');
    var errEl = gate.querySelector('#cassetteAuthError');
    if (opts.error) {
      var errText = String(opts.error);
      // 교차 기기·만료 링크 안내는 빨간 오류 대신 차분한 안내 상자로
      errEl.className = (errText.indexOf('다른 기기에서 여셨거나') !== -1) ? 'cassette-auth-info' : 'field-error';
      errEl.textContent = errText;
      errEl.hidden = false;
    }

    var form = gate.querySelector('#cassetteAuthForm');
    var input = gate.querySelector('#cassetteAuthEmail');
    var btn = gate.querySelector('#cassetteAuthSend');
    var otpForm = gate.querySelector('#cassetteAuthOtpForm');
    var otpInput = gate.querySelector('#cassetteAuthOtp');
    var otpErr = gate.querySelector('#cassetteAuthOtpError');
    var verifyBtn = gate.querySelector('#cassetteAuthVerify');
    var resendBtn = gate.querySelector('#cassetteAuthResend');
    var changeBtn = gate.querySelector('#cassetteAuthChangeEmail');
    var resendTimer = null;
    var verifying = false;
    var currentEmail = '';

    function clearCooldown() {
      if (resendTimer) { clearInterval(resendTimer); resendTimer = null; }
    }
    function startCooldown(sec) {
      clearCooldown();
      var left = sec;
      resendBtn.disabled = true;
      resendBtn.textContent = '다시 보내기 (' + left + '초)';
      resendTimer = setInterval(function () {
        if (!document.body.contains(resendBtn)) { clearCooldown(); return; }
        left -= 1;
        if (left <= 0) {
          clearCooldown();
          resendBtn.disabled = false;
          resendBtn.textContent = '다시 보내기';
          return;
        }
        resendBtn.textContent = '다시 보내기 (' + left + '초)';
      }, 1000);
    }
    function showOtpMsg(text, kind) {
      otpErr.className = (kind === 'info') ? 'cassette-auth-info' : 'field-error';
      otpErr.textContent = text;
      otpErr.hidden = false;
    }
    function showStep2(email) {
      currentEmail = email;
      step1.hidden = true;
      step2.hidden = false;
      verifying = false;
      otpInput.value = '';
      otpErr.hidden = true;
      verifyBtn.disabled = false;
      verifyBtn.textContent = '확인하고 로그인';
      var box = gate.querySelector('#cassetteAuthSentBox');
      box.textContent = '';
      var b = document.createElement('b');
      b.textContent = email;
      box.appendChild(b);
      box.appendChild(document.createTextNode('로 6자리 코드를 보냈어요.'));
      box.appendChild(document.createElement('br'));
      box.appendChild(document.createTextNode('다른 기기에서 메일을 보셔도 이 숫자만 입력하면 돼요.'));
      startCooldown(60);
      try { otpInput.focus(); } catch (e) { /* 무시 */ }
    }
    function submitOtp() {
      if (verifying) return;
      var code = String(otpInput.value || '').replace(/\D/g, '');
      if (code.length !== OTP_LEN) {
        showOtpMsg('6자리 숫자를 모두 입력해 주세요.', 'error');
        otpInput.focus();
        return;
      }
      verifying = true;
      otpErr.hidden = true;
      verifyBtn.disabled = true;
      verifyBtn.textContent = '확인 중…';
      verifyEmailOtp(currentEmail, code).then(function () {
        verifying = false;
        clearCooldown();
        hideLoginGate();
      }, function (err) {
        verifying = false;
        verifyBtn.disabled = false;
        verifyBtn.textContent = '확인하고 로그인';
        showOtpMsg((err && err.message) ? err.message : OTP_WRONG_MSG, 'error');
        try { otpInput.focus(); otpInput.select(); } catch (e) { /* 무시 */ }
      });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = (input.value || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errEl.className = 'field-error';
        errEl.textContent = '이메일 주소를 정확히 적어 주세요. 예) name@naver.com';
        errEl.hidden = false;
        input.focus();
        return;
      }
      errEl.hidden = true;
      btn.disabled = true;
      btn.textContent = '보내는 중…';
      signInWithOtp(email).then(function () {
        btn.disabled = false;
        btn.textContent = '인증 코드 받기';
        showStep2(email);
      }, function (err) {
        btn.disabled = false;
        btn.textContent = '인증 코드 받기';
        errEl.className = 'field-error';
        errEl.textContent = (err && err.message) ? err.message : '메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.';
        errEl.hidden = false;
      });
    });

    // 숫자만 남기고 6자리가 차면 곧바로 검증합니다 (Enter·버튼도 같은 경로)
    otpInput.addEventListener('input', function () {
      var digits = String(otpInput.value || '').replace(/\D/g, '').slice(0, OTP_LEN);
      if (otpInput.value !== digits) otpInput.value = digits;
      if (!otpErr.hidden) otpErr.hidden = true;
      if (digits.length === OTP_LEN) submitOtp();
    });
    otpForm.addEventListener('submit', function (e) {
      e.preventDefault();
      submitOtp();
    });
    resendBtn.addEventListener('click', function () {
      if (resendBtn.disabled) return;
      resendBtn.disabled = true;
      resendBtn.textContent = '보내는 중…';
      signInWithOtp(currentEmail).then(function () {
        otpInput.value = '';
        showOtpMsg('인증 코드를 다시 보냈어요. 새 코드를 입력해 주세요.', 'info');
        startCooldown(60);
        try { otpInput.focus(); } catch (e) { /* 무시 */ }
      }, function (err) {
        resendBtn.disabled = false;
        resendBtn.textContent = '다시 보내기';
        showOtpMsg((err && err.message) ? err.message : '메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.', 'error');
      });
    });
    changeBtn.addEventListener('click', function () {
      clearCooldown();
      verifying = false;
      otpInput.value = '';
      otpErr.hidden = true;
      step2.hidden = true;
      step1.hidden = false;
      try { input.focus(); input.select(); } catch (e) { /* 무시 */ }
    });
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ---------- 공개 ---------- */
  window.CassetteDB = {
    isRemote: isRemote,
    groupCode: GROUP_CODE,
    groupName: GROUP_NAME,
    authStorageKey: AUTH_KEY,
    onAuthChange: onAuthChange,
    init: init,
    getUser: function () { return (session && session.user) || null; },
    signInWithOtp: signInWithOtp,
    verifyEmailOtp: verifyEmailOtp,
    signOut: signOut,
    loadWorkspace: loadWorkspace,
    verifyInviteCode: verifyInviteCode,
    createListing: createListing,
    updateListing: updateListing,
    setListingStatus: setListingStatus,
    deleteListing: deleteListing,
    submitRequest: submitRequest,
    setRequestStatus: setRequestStatus,
    createReport: createReport,
    showLoginGate: showLoginGate,
    hideLoginGate: hideLoginGate
  };
})();
