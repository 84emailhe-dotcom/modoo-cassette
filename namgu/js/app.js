/* ============================================================
   모두의 카세트 — 대구 남구약사회 회원용 (예시 데이터 · 이 기기 저장)
   - 거래 유형: 교품 · 판매 · 구해요 · 나눔
   - 연락처 공개: 요청 접수 → 작성자 승인 → 공개
   ============================================================ */
(function () {
  'use strict';

  var SEED = window.CASSETTE_SEED;
  var STORAGE_KEY = 'namgu-cassette-v1';
  var DB = window.CassetteDB || null;
  var REMOTE = !!(DB && DB.isRemote && DB.isRemote());

  /* ---------- 작은 도우미 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function escAttr(s) { return esc(s); }
  function won(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function sizeLabel(s) { return s === 'unknown' ? '모름' : s; }
  function equipLabel(e) { return e === 'jvm' ? 'JVM (ATDPS)' : '유팜 (오토팩)'; }
  function equipShort(e) { return e === 'jvm' ? 'JVM' : '유팜'; }
  function tradeLabel(t) {
    if (t === 'swap') return '교품';
    if (t === 'sell') return '판매';
    if (t === 'wanted') return '구해요';
    return '나눔';
  }
  function requestLabel(t) {
    if (t === 'swap') return '교품 요청하기';
    if (t === 'sell') return '구매 요청하기';
    if (t === 'wanted') return '판매 제안하기';
    return '나눔 신청하기';
  }
  function matchActionLabel(t) {
    if (t === 'swap') return '교환 제안하기';
    if (t === 'sell') return '판매 제안하기';
    if (t === 'wanted') return '구매 제안하기';
    return '나눔 제안하기';
  }
  function purposeLabel(p) {
    if (p === 'specific') return '전용(깎음)';
    if (p === 'general') return '범용';
    return '모름';
  }
  function purposeShort(p) {
    if (p === 'specific') return '전용(깎음)';
    if (p === 'general') return '범용';
    return '용도 모름';
  }
  var STATUS_LABEL = { active: '거래 중', reserved: '예약 중', done: '거래 완료', cancelled: '등록 취소' };
  function statusLabel(s) { return STATUS_LABEL[s] || '거래 중'; }
  function isClosed(l) { return l.status === 'done' || l.status === 'cancelled'; }
  // 목록 정렬 순위: 1=진행 중(활성·예약 중) → 2=거래 완료 → 3=등록 취소
  function listingOrderRank(l) {
    if (l.status === 'done') return 2;
    if (l.status === 'cancelled') return 3;
    return 1;
  }
  var CLEANING_MAP = { '미세척': '세척 필요', '단순세척': '세척 완료', '초음파세척': '세척 완료', '신품': '신품', '세척 완료': '세척 완료', '세척 필요': '세척 필요' };
  function normalizeCleaning(v) { if (!v) return ''; return CLEANING_MAP[v] || '세척 완료'; }
  function dimsText(l) {
    if (!(l.dimW && l.dimD && l.dimH)) return '';
    return l.dimW + ' × ' + l.dimD + ' × ' + l.dimH + ' mm';
  }
  function compatShort(c) {
    if (c === '확인 완료') return '실측·사진으로 확인';
    if (c === '판매자 확인') return '판매자 장비에서 사용해 봄';
    return '사진·실측으로 확인 필요';
  }
  function compatBadgeText(c) {
    if (c === '확인 완료') return '호환 확인 완료';
    if (c === '판매자 확인') return '판매자 확인';
    return '호환 미확인';
  }
  function compatClass(c) {
    if (c === '확인 완료') return 'compat-ok';
    if (c === '판매자 확인') return 'compat-mid';
    return 'compat-no';
  }
  function compatHintText(c) {
    if (c === '확인 완료') return '확인 완료 · 구매 전 실측과 사진으로 호환을 확인했어요.';
    if (c === '판매자 확인') return '판매자 확인 · 판매자가 자기 장비에서 사용해 봤어요.';
    return '미확인 · 아직 호환을 확인하지 않았어요. 사진·실측으로 꼭 확인하세요.';
  }
  function condHint(c) {
    if (c === '중') return '중 · 약간의 흠집이나 사용감이 있어요';
    if (c === '하') return '하 · 틀어짐이나 파손이 있을 수 있어요. 사진을 꼭 확인하세요';
    return '상 · 사용감이 거의 없고 깨끗해요';
  }
  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }
  function tradeHints() {
    return {
      swap: '교품 · 서로의 카세트를 1:1로 바꿔요.',
      sell: '판매 · 값을 받고 카세트를 넘겨요.',
      wanted: '구해요 · 사고 싶은 카세트를 올려요. 가진 분이 판매를 제안하면 연락처가 열려요.',
      free: '나눔 · 필요로 하는 분께 무료로 드려요.'
    };
  }

  /* ---------- 카세트 그림 (실사풍 카세트 이미지 + 코너 크기 배지) ---------- */
  function cassetteArt(equipment, size) {
    var isJvm = equipment === 'jvm';
    var src = isJvm ? './icons/jvm-cassette.png' : './icons/upharm-cassette.png';
    var alt = isJvm ? 'JVM ATDPS 카세트' : '유팜 오토팩 카세트';
    var label = sizeLabel(size || 'unknown');
    return '<span class="cassette-art equip-' + (isJvm ? 'jvm' : 'yupam') + '">' +
      '<img src="' + src + '" alt="' + alt + '" loading="lazy">' +
      '<span class="cassette-size" aria-label="크기 ' + esc(label) + '">' + esc(label) + '</span>' +
      '</span>';
  }

  /* ---------- 상태 ---------- */
  function freshState() {
    return {
      v: 2,
      listings: clone(SEED.listings),
      requests: {},
      reports: [],
      beta: { verified: false }
    };
  }

  function normalizeListing(l) {
    if (!Array.isArray(l.photos)) {
      l.photos = l.photo ? [l.photo] : [];
      delete l.photo;
    }
    if (l.cleaning) l.cleaning = normalizeCleaning(l.cleaning);
    if (!STATUS_LABEL[l.status]) l.status = 'active';
    return l;
  }

  function loadState() {
    // 공용 DB 모드에서는 서버에서 받아오기 전까지 빈 상태로 시작
    if (REMOTE) return { v: 2, listings: [], requests: {}, inboxRequests: [], reports: [], beta: { verified: false } };
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return freshState();
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.listings)) return freshState();
      // 구조가 예전(v1)과 다르면 새 예시 데이터로 시작
      if (parsed.v !== 2) return freshState();
      parsed.listings.forEach(normalizeListing);
      return {
        v: 2,
        listings: parsed.listings,
        requests: parsed.requests && typeof parsed.requests === 'object' ? parsed.requests : {},
        reports: Array.isArray(parsed.reports) ? parsed.reports : [],
        beta: parsed.beta && typeof parsed.beta === 'object' ? parsed.beta : { verified: false }
      };
    } catch (err) {
      return freshState();
    }
  }

  function saveState() {
    if (REMOTE) return true;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      return false;
    }
  }

  var state = loadState();

  var ui = {
    view: 'list',
    equip: 'all',
    trade: 'all',
    size: 'all',
    ship: false,
    direct: false,
    mine: false,
    query: '',
    sheet: null,
    detailId: null,
    detailPhotoIdx: 0,
    wantCtx: null,
    editingId: null,
    reqOpenKey: null,
    formPhotos: [],
    inboxFocus: null,
    guideReturn: null,
    reportId: null,
    reportMode: 'report'
  };

  /* ---------- 요청 상태 ---------- */
  function reqStatus(key) {
    var r = state.requests[key];
    if (!r) return null;
    return r.status || 'pending';
  }

  /* ---------- 매칭 계산: 양방향 자동 매칭 ----------
     sell 방향: 내가 내놓은 카세트(교품·판매·나눔) ↔ 다른 약사님의 '구해요' 글
     buy  방향: 내가 찾는 약('구해요') ↔ 다른 약사님이 내놓은 카세트(교품·판매·나눔)
     필수 기준: 장비 일치 + 약품명 또는 성분명 일치.
     크기는 매칭을 막지 않고, 같으면 sizeMatch=true(우선 정렬 · '크기 일치'), 다르면 '크기 확인 필요'로 표시합니다. */
  function computeMatches() {
    var out = [];
    // 1) 내 카세트 → 찾는 분
    var seeks = state.listings.filter(function (w) {
      return !w.mine && w.status === 'active' && w.tradeType === 'wanted';
    });
    state.listings.forEach(function (l) {
      if (!l.mine || l.status !== 'active' || l.tradeType === 'wanted') return;
      seeks.forEach(function (w) {
        if (w.equipment !== l.equipment) return;
        var nameHit = norm(w.drugName) === norm(l.drugName);
        var ingHit = !!(l.ingredient && w.ingredient && norm(w.ingredient) === norm(l.ingredient));
        if (!nameHit && !ingHit) return;
        out.push({ key: 'sell__' + l.id + '__' + w.id, dir: 'sell', mine: l, want: w, nameHit: nameHit, ingHit: ingHit,
                   sizeMatch: w.size === l.size });
      });
    });
    // 2) 내가 찾는 약 → 나온 매물
    var offers = state.listings.filter(function (s) {
      return !s.mine && s.status === 'active' && s.tradeType !== 'wanted';
    });
    state.listings.forEach(function (w) {
      if (!w.mine || w.status !== 'active' || w.tradeType !== 'wanted') return;
      offers.forEach(function (s) {
        if (s.equipment !== w.equipment) return;
        var nameHit = norm(w.drugName) === norm(s.drugName);
        var ingHit = !!(w.ingredient && s.ingredient && norm(w.ingredient) === norm(s.ingredient));
        if (!nameHit && !ingHit) return;
        out.push({ key: 'buy__' + w.id + '__' + s.id, dir: 'buy', mine: w, want: s, nameHit: nameHit, ingHit: ingHit,
                   sizeMatch: s.size === w.size });
      });
    });
    out.sort(function (a, b) {
      // 1순위: 크기까지 같은 짝(sizeMatch) → 위쪽에 우선 정렬
      if (a.sizeMatch !== b.sizeMatch) return a.sizeMatch ? -1 : 1;
      if (a.nameHit !== b.nameHit) return a.nameHit ? -1 : 1;
      return new Date(b.want.createdAt) - new Date(a.want.createdAt);
    });
    return out;
  }

  function matchesForListing(id) {
    return computeMatches().filter(function (m) { return m.mine.id === id; });
  }

  /* ---------- 필터 ---------- */
  function filteredListings() {
    var q = ui.query.trim().toLowerCase();
    var tokens = q.split(/\s+/).filter(Boolean).map(function (t) { return t.replace(/\s+/g, ''); });
    var items = state.listings.filter(function (l) {
      if (ui.equip !== 'all' && l.equipment !== ui.equip) return false;
      if (ui.trade !== 'all' && l.tradeType !== ui.trade) return false;
      if (ui.size !== 'all' && l.size !== ui.size) return false;
      if (ui.ship && !l.shipping) return false;
      if (ui.direct && l.shipping) return false;
      if (ui.mine && !l.mine) return false;
      if (tokens.length) {
        var hay = [l.drugName, l.ingredient, l.region, l.code, l.wantDrug]
          .filter(Boolean).join(' ').toLowerCase().replace(/\s+/g, '');
        for (var i = 0; i < tokens.length; i++) {
          if (hay.indexOf(tokens[i]) === -1) return false;
        }
      }
      return true;
    });
    // 정렬: 진행 중(거래 중·예약 중) → 거래 완료 → 등록 취소. 거래 완료 글은 삭제하지 않고 목록 맨 아래로 내립니다.
    items.sort(function (a, b) {
      var ar = listingOrderRank(a), br = listingOrderRank(b);
      if (ar !== br) return ar - br;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
    return items;
  }

  function hasFilter() {
    return ui.trade !== 'all' || ui.size !== 'all' || ui.ship || ui.direct || ui.mine || ui.query.trim() !== '';
  }

  /* ---------- 헤더 / 필터 UI ---------- */
  function renderHeaderCounts() {
    var all = state.listings.length;
    var jvm = state.listings.filter(function (l) { return l.equipment === 'jvm'; }).length;
    var yupam = state.listings.filter(function (l) { return l.equipment === 'yupam'; }).length;
    $('[data-count="all"]').textContent = all;
    $('[data-count="jvm"]').textContent = jvm;
    $('[data-count="yupam"]').textContent = yupam;
  }

  function renderBetaBadge() {
    var verified = !!(state.beta && state.beta.verified);
    var btn = $('#betaBadge');
    btn.classList.toggle('is-verified', verified);
    btn.setAttribute('aria-label', verified ? '베타 인증됨 · 인증 코드 다시 보기' : '베타 인증 코드 입력');
    btn.title = verified ? '베타 인증됨' : '대구 남구약사회 회원 초대 코드 입력';
    $('#betaBadgeText').textContent = verified ? '인증됨' : '베타 인증';
  }

  function renderSizeChips() {
    var sizes = ui.equip === 'all'
      ? ['S', 'M', 'L', 'L1', 'L2', 'L3', 'L4', 'unknown']
      : SEED.sizes[ui.equip];
    if (ui.size !== 'all' && sizes.indexOf(ui.size) === -1) ui.size = 'all';
    var html = '<button type="button" class="chip' + (ui.size === 'all' ? ' is-active' : '') + '" data-size="all">크기 전체</button>';
    sizes.forEach(function (s) {
      html += '<button type="button" class="chip' + (ui.size === s ? ' is-active' : '') + '" data-size="' + s + '">' + esc(sizeLabel(s)) + '</button>';
    });
    $('#sizeChips').innerHTML = html;
  }

  function syncFilterUI() {
    $all('.equip-tab').forEach(function (b) {
      var on = b.dataset.equip === ui.equip;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $all('.view-tab').forEach(function (b) {
      var on = b.dataset.view === ui.view;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $all('#tradeChips .chip').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.trade === ui.trade);
    });
    $all('#sizeChips .chip').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.size === ui.size);
    });
    $('#shipChip').setAttribute('aria-pressed', ui.ship ? 'true' : 'false');
    $('#directChip').setAttribute('aria-pressed', ui.direct ? 'true' : 'false');
    $('#mineChip').setAttribute('aria-pressed', ui.mine ? 'true' : 'false');
    $('#resetFilters').hidden = !hasFilter();
    $('#searchClear').hidden = ui.query === '';
    $('#equipTabs').hidden = ui.view !== 'list';
    $('#viewList').hidden = ui.view !== 'list';
    $('#viewMatch').hidden = ui.view !== 'match';
    $('#viewInbox').hidden = ui.view !== 'inbox';
  }

  function updateResultSummary(count) {
    var text;
    if (hasFilter()) {
      text = '조건에 맞는 카세트 ' + count + '개';
    } else if (ui.equip === 'all') {
      text = (REMOTE ? '카세트 ' : '예시 카세트 ') + count + '개';
    } else {
      text = equipShort(ui.equip) + ' 카세트 ' + count + '개';
    }
    $('#resultSummary').textContent = text;
  }

  /* ---------- 목록 카드 ---------- */
  function tradeLineHTML(l) {
    if (l.tradeType === 'swap') return '교환 희망 · <b>' + esc(l.wantDrug || '협의') + '</b>';
    if (l.tradeType === 'sell') return '희망가 <span class="price">' + won(l.price) + '원</span>';
    if (l.tradeType === 'wanted') {
      return l.price
        ? '사고 싶어요 · 희망가 <span class="price">' + won(l.price) + '원</span>'
        : '사고 싶어요 · <span class="free">가격 협의</span>';
    }
    return '<span class="free">무료 나눔</span> · 필요한 분께 드려요';
  }

  function thumbHTML(l, small) {
    var cls = 'thumb' + (small ? ' thumb-sm' : '') + ' equip-' + l.equipment;
    var first = l.photos && l.photos[0];
    var inner = first
      ? '<img src="' + escAttr(first) + '" alt="' + escAttr(l.drugName) + ' 사진">'
      : cassetteArt(l.equipment, l.size);
    return '<div class="' + cls + '">' + inner + '</div>';
  }

  function specLineHTML(l) {
    if (l.tradeType === 'wanted') return '';
    var parts = [
      '<span class="spec ' + compatClass(l.compat) + '">' + compatBadgeText(l.compat) + '</span>',
      '<span class="spec">' + esc(l.cleaning || '세척 필요') + '</span>'
    ];
    if (l.purpose !== 'specific') parts.push('<span class="spec">' + purposeShort(l.purpose) + '</span>');
    if (dimsText(l)) parts.push('<span class="spec">실측 ' + esc(dimsText(l)) + '</span>');
    return '<p class="spec-line">' + parts.join('') + '</p>';
  }

  function cardHTML(l) {
    var closed = isClosed(l);
    var isDone = l.status === 'done';
    var isCancelled = l.status === 'cancelled';
    var isWanted = l.tradeType === 'wanted';
    var st = reqStatus('listing:' + l.id);

    var badges = [
      '<span class="badge equip-badge equip-' + l.equipment + '">' + equipLabel(l.equipment) + '</span>',
      '<span class="badge size-badge">' + esc(sizeLabel(l.size)) + '</span>',
      '<span class="badge trade-' + l.tradeType + '">' + tradeLabel(l.tradeType) + '</span>',
      '<span class="badge status-badge st-' + (l.status || 'active') + '">' + statusLabel(l.status) + '</span>'
    ];
    if (!isWanted && l.purpose === 'specific') badges.push('<span class="badge specific-badge">전용(깎음)</span>');
    if (l.mine) badges.push('<span class="badge mine-badge">내가 올림</span>');
    if (!l.mine && !closed && st === 'pending') badges.push('<span class="badge pending-badge">승인 대기</span>');
    if (!l.mine && !closed && st === 'approved') badges.push('<span class="badge open-badge">연락처 열림</span>');
    if (!l.mine && !closed && st === 'rejected') badges.push('<span class="badge reject-badge">요청 거절</span>');

    var meta = isWanted
      ? '<p class="meta-line"><span>' + esc(l.region) + '</span><span class="dot-sep">·</span><span>' + (l.shipping ? '택배 가능' : '직거래만') + '</span></p>'
      : '<p class="meta-line"><span>상태 ' + esc(l.condition) + '</span><span class="dot-sep">·</span><span>' + esc(l.region) + '</span><span class="dot-sep">·</span><span>' + (l.shipping ? '택배 가능' : '직거래만') + '</span></p>';

    var foot = '';
    if (!l.mine && !closed) {
      var note, btn;
      if (st === 'pending') { note = '<svg aria-hidden="true"><use href="#i-clock"/></svg>작성자 승인 대기 중'; btn = '승인 대기 중'; }
      else if (st === 'approved') { note = '<svg aria-hidden="true"><use href="#i-check"/></svg>연락처가 열려 있어요'; btn = '연락처 보기'; }
      else if (st === 'rejected') { note = '<svg aria-hidden="true"><use href="#i-lock"/></svg>요청이 거절됐어요'; btn = '다시 요청하기'; }
      else { note = '<svg aria-hidden="true"><use href="#i-lock"/></svg>연락처는 승인 후 공개'; btn = requestLabel(l.tradeType); }
      foot = '<div class="card-foot">' +
        '<span class="lock-note">' + note + '</span>' +
        '<button type="button" class="btn btn-primary btn-sm" data-action="open-detail" data-id="' + escAttr(l.id) + '">' + btn + '</button>' +
        '</div>';
    }
    var mineBar = '';
    if (l.mine) {
      mineBar = '<div class="mine-bar">' +
        '<button type="button" class="btn btn-ghost btn-sm" data-action="edit-listing" data-id="' + escAttr(l.id) + '">수정</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-action="toggle-done" data-id="' + escAttr(l.id) + '">' + (isDone ? '거래중으로' : '거래완료') + '</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-action="open-detail" data-id="' + escAttr(l.id) + '">상태 변경</button>' +
        '<button type="button" class="btn btn-ghost btn-sm btn-danger-text" data-action="delete-listing" data-id="' + escAttr(l.id) + '">삭제</button>' +
        '</div>';
    }
    return '<article class="card' + (isDone ? ' is-done' : '') + (isCancelled ? ' is-cancelled' : '') + '" data-card-id="' + escAttr(l.id) + '">' +
      '<div class="card-main" role="button" tabindex="0" data-action="open-detail" data-id="' + escAttr(l.id) + '" ' +
      'aria-label="' + escAttr(l.drugName + ', ' + equipLabel(l.equipment) + ' ' + sizeLabel(l.size) + ', ' + tradeLabel(l.tradeType) + ' 자세히 보기') + '">' +
      thumbHTML(l) +
      '<div class="card-body">' +
      '<div class="badges">' + badges.join('') + '</div>' +
      '<h3 class="drug-name">' + esc(l.drugName) + '</h3>' +
      (l.ingredient ? '<p class="ingredient">' + esc(l.ingredient) + '</p>' : '') +
      '<p class="trade-line">' + tradeLineHTML(l) + '</p>' +
      meta +
      specLineHTML(l) +
      '</div>' +
      '</div>' + foot + mineBar +
      '</article>';
  }

  function renderList() {
    var items = filteredListings();
    var listEl = $('#listContainer');
    if (!items.length) {
      listEl.innerHTML = '';
      $('#emptyState').hidden = false;
    } else {
      $('#emptyState').hidden = true;
      listEl.innerHTML = items.map(cardHTML).join('');
    }
    updateResultSummary(items.length);
  }

  /* ---------- 자동 매칭 화면 (양방향) ---------- */
  function matchRequestLabel(m) {
    return m.dir === 'buy' ? requestLabel(m.want.tradeType) : matchActionLabel(m.mine.tradeType);
  }

  function matchCardHTML(m) {
    var l = m.mine, w = m.want;
    var buy = m.dir === 'buy';   // 내가 찾는 약(구해요) ↔ 상대가 내놓은 카세트
    var key = 'listing:' + w.id;
    var st = reqStatus(key);
    // 필수 기준 2가지: 장비 일치 + 약품명(성분) 일치. 크기는 보조 배지로 정직하게 표시합니다.
    var drugReason = '성분 일치';
    if (m.nameHit && m.ingHit) drugReason = '약품명·성분 일치';
    else if (m.nameHit) drugReason = '약품명 일치';
    var sizeBadge = m.sizeMatch
      ? '<li class="reason-size is-ok"><svg aria-hidden="true"><use href="#i-check"/></svg>크기 일치</li>'
      : '<li class="reason-size is-check"><svg aria-hidden="true"><use href="#i-alert"/></svg>크기 확인 필요 (' +
          esc(sizeLabel(l.size)) + ' ↔ ' + esc(sizeLabel(w.size)) + ')</li>';

    var primaryLabel, primaryIcon = '';
    if (st === 'approved') { primaryLabel = '연락처 다시 보기'; primaryIcon = '<svg aria-hidden="true"><use href="#i-check"/></svg>'; }
    else if (st === 'pending') { primaryLabel = '승인 대기 중'; primaryIcon = '<svg aria-hidden="true"><use href="#i-clock"/></svg>'; }
    else if (st === 'rejected') { primaryLabel = '다시 제안하기'; }
    else { primaryLabel = matchRequestLabel(m); }

    var dateText = fmtDate(w.createdAt) + (buy ? ' 내놓은 글' : ' 찾는 글');
    if (st === 'pending') dateText = '제안 접수 · 승인 대기 · ' + dateText;
    else if (st === 'approved') dateText = '연락처 열림 · ' + dateText;

    var dirLabel = buy ? '내가 찾는 약 → 나온 매물' : '내 카세트 → 찾는 분';
    var mineSide = '<div class="pair-side side-mine equip-' + l.equipment + '">' +
      '<span class="pair-label">' + (buy ? '내가 찾는 약' : '내 카세트') + '</span>' +
      thumbHTML(l, true) +
      '<strong>' + esc(l.drugName) + (buy ? ' 구해요' : '') + '</strong>' +
      '<span class="sub">' + equipLabel(l.equipment) + ' · ' + esc(sizeLabel(l.size)) + ' · ' + tradeLabel(l.tradeType) + '</span>' +
      '</div>';
    var otherSide = '<div class="pair-side equip-' + w.equipment + '">' +
      '<span class="pair-label">' + (buy ? '내놓은 카세트' : '구하는 약사님') + '</span>' +
      '<div class="pair-avatar">' + cassetteArt(w.equipment, w.size) + '</div>' +
      '<strong>' + esc(w.drugName) + (buy ? '' : ' 구해요') + '</strong>' +
      '<span class="sub">' + esc(w.region) + ' · ' + (w.shipping ? '택배 가능' : '직거래만') + '</span>' +
      '</div>';

    return '<article class="match-card" data-match-key="' + escAttr(m.key) + '" data-match-dir="' + m.dir + '" data-size-match="' + (m.sizeMatch ? 'true' : 'false') + '">' +
      '<div class="match-top">' +
      '<span class="match-pill"><svg aria-hidden="true"><use href="#i-check"/></svg>잘 맞아요</span>' +
      '<span class="match-date">' + esc(dateText) + '</span>' +
      '</div>' +
      '<div class="match-dir ' + (buy ? 'dir-buy' : 'dir-sell') + '">' + dirLabel + '</div>' +
      '<div class="match-pair">' +
      mineSide +
      '<div class="pair-link" aria-hidden="true"><svg><use href="#i-swap"/></svg></div>' +
      otherSide +
      '</div>' +
      '<ul class="reason-list">' +
      '<li><svg aria-hidden="true"><use href="#i-check"/></svg>장비 일치</li>' +
      sizeBadge +
      '<li><svg aria-hidden="true"><use href="#i-check"/></svg>' + drugReason + '</li>' +
      '</ul>' +
      (w.memo ? '<p class="want-note"><b>' + (buy ? '매물 올린 약사님 한마디' : '구하는 약사님 한마디') + '</b> · ' + esc(w.memo) + '</p>' : '') +
      '<div class="match-actions">' +
      '<button type="button" class="btn btn-primary" data-action="open-want-request" data-want="' + escAttr(w.id) + '" data-mine="' + escAttr(l.id) + '">' + primaryIcon + primaryLabel + '</button>' +
      '<button type="button" class="btn btn-ghost" data-action="open-detail" data-id="' + escAttr(l.id) + '">' + (buy ? '내 글 보기' : '내 카세트') + '</button>' +
      '</div>' +
      '</article>';
  }

  function renderMatches() {
    var matches = computeMatches();
    var badge = $('#matchCountBadge');
    badge.textContent = matches.length;
    badge.classList.toggle('is-zero', matches.length === 0);

    var mineOffers = state.listings.filter(function (l) { return l.mine && l.status === 'active' && l.tradeType !== 'wanted'; });
    var mineWanted = state.listings.filter(function (l) { return l.mine && l.status === 'active' && l.tradeType === 'wanted'; });
    var hero = $('#matchHero');

    if (matches.length) {
      var sellCount = matches.filter(function (m) { return m.dir === 'sell'; }).length;
      var buyCount = matches.filter(function (m) { return m.dir === 'buy'; }).length;
      var intro = (sellCount && buyCount)
        ? '내 카세트와 다른 약사님의 구해요 글, 내가 찾는 약과 다른 약사님이 내놓은 카세트를 양방향으로 자동으로 맞춰 봤어요.'
        : buyCount
          ? '내가 찾는 약과 다른 약사님이 내놓은 카세트를 자동으로 맞춰 봤어요.'
          : '내가 내놓은 카세트와 다른 약사님이 찾는 구해요 글을 자동으로 맞춰 봤어요.';
      var sizeCheckCount = matches.filter(function (m) { return !m.sizeMatch; }).length;
      var sizeNote = sizeCheckCount ? ' 크기가 달라 확인이 필요한 짝이 ' + sizeCheckCount + '건 있어요.' : '';
      hero.innerHTML = '<div class="match-hero">' +
        '<div class="match-hero-icon"><svg aria-hidden="true"><use href="#i-swap"/></svg></div>' +
        '<div><strong>잘 맞는 짝이 ' + matches.length + '건 있어요</strong>' +
        '<p>' + intro + sizeNote + ' 제안을 보내면 작성자 승인 후 연락처가 열려요.</p></div>' +
        '</div>';
    } else if (mineOffers.length || mineWanted.length) {
      var watching = [];
      if (mineOffers.length) watching.push('내 카세트 ' + mineOffers.length + '개');
      if (mineWanted.length) watching.push('찾는 약 ' + mineWanted.length + '개');
      hero.innerHTML = '<div class="match-hero">' +
        '<div class="match-hero-icon"><svg aria-hidden="true"><use href="#i-swap"/></svg></div>' +
        '<div><strong>아직 잘 맞는 짝이 없어요</strong>' +
        '<p>' + watching.join(', ') + '를 지켜보고 있어요. 다른 약사님의 글과 맞으면 여기에 바로 보여드려요.</p></div>' +
        '</div>';
    } else {
      hero.innerHTML = '<div class="match-hero">' +
        '<div class="match-hero-icon"><svg aria-hidden="true"><use href="#i-swap"/></svg></div>' +
        '<div><strong>올린 카세트나 찾는 약이 없어요</strong>' +
        '<p>안 쓰는 카세트나 찾는 약을 올려 주시면, 다른 약사님의 글과 자동으로 맞춰 드려요.</p>' +
        '<button type="button" class="btn btn-primary btn-sm" style="margin-top:8px" data-action="open-new">카세트 올리기</button></div>' +
        '</div>';
    }

    $('#matchList').innerHTML = matches.map(matchCardHTML).join('');

    var unmatched = mineOffers.filter(function (l) {
      return !matches.some(function (m) { return m.dir === 'sell' && m.mine.id === l.id; });
    });
    var unmatchedWanted = mineWanted.filter(function (l) {
      return !matches.some(function (m) { return m.dir === 'buy' && m.mine.id === l.id; });
    });
    var u = $('#unmatchedSection');
    var html = '';
    if (unmatched.length) {
      html += '<div class="unmatched-box">' +
        '<h3>아직 짝을 못 찾은 내 카세트 ' + unmatched.length + '개</h3>' +
        '<p>다른 약사님이 찾는 카세트와 맞으면 여기에 바로 표시돼요.</p>' +
        unmatched.map(function (l) {
          return '<div class="unmatched-item">' + thumbHTML(l, true) +
            '<div><strong>' + esc(l.drugName) + '</strong><span>' + equipLabel(l.equipment) + ' · ' + esc(sizeLabel(l.size)) + ' · ' + tradeLabel(l.tradeType) + '</span></div>' +
            '</div>';
        }).join('') +
        '</div>';
    }
    if (unmatchedWanted.length) {
      html += '<div class="unmatched-box">' +
        '<h3>아직 짝을 못 찾은 내가 찾는 약 ' + unmatchedWanted.length + '개</h3>' +
        '<p>다른 약사님이 카세트를 내놓으면 여기에 바로 표시돼요.</p>' +
        unmatchedWanted.map(function (l) {
          return '<div class="unmatched-item">' + thumbHTML(l, true) +
            '<div><strong>' + esc(l.drugName) + ' 구해요</strong><span>' + equipLabel(l.equipment) + ' · ' + esc(sizeLabel(l.size)) + ' · ' + tradeLabel(l.tradeType) + '</span></div>' +
            '</div>';
        }).join('') +
        '</div>';
    }
    u.innerHTML = html;
  }

  /* ---------- 승인함 (작성자 승인 체험) ---------- */
  function inboxCardHTML(e) {
    var item = e.item, req = e.req, st = e.st, key = e.key;
    var thumb = item.photos && item.photos[0]
      ? '<img src="' + escAttr(item.photos[0]) + '" alt="">'
      : cassetteArt(item.equipment, item.size);
    var statusText = st === 'pending' ? '승인 대기' : st === 'approved' ? '승인 완료' : '거절됨';
    var actions = '';
    var note = '';
    if (st === 'pending') {
      actions = '<button type="button" class="btn btn-primary" data-action="approve-request" data-key="' + escAttr(key) + '"><svg aria-hidden="true"><use href="#i-check"/></svg>연락처 공개 승인</button>' +
        '<button type="button" class="btn btn-ghost" data-action="reject-request" data-key="' + escAttr(key) + '">거절</button>';
      note = '승인해야만 요청자에게 연락처가 열려요.';
    } else if (st === 'approved') {
      actions = (REMOTE ? '' : '<button type="button" class="btn btn-primary" data-action="view-target" data-key="' + escAttr(key) + '">요청자 화면 보기</button>') +
        '<button type="button" class="btn btn-ghost" data-action="revoke-request" data-key="' + escAttr(key) + '">승인 취소</button>';
      note = '요청자에게 연락처(오픈카톡/전화번호)가 열렸어요.';
    } else {
      actions = '<button type="button" class="btn btn-ghost" data-action="approve-request" data-key="' + escAttr(key) + '">다시 보고 승인하기</button>';
      note = '거절한 요청이에요. 요청자에게는 연락처가 열리지 않아요.';
    }
    return '<article class="inbox-card st-' + st + (ui.inboxFocus === key ? ' is-focus' : '') + '" data-inbox-key="' + escAttr(key) + '">' +
      '<div class="inbox-top">' +
      '<span class="inbox-status status-' + st + '">' + statusText + '</span>' +
      '<span class="inbox-time">' + fmtDate(req.at) + ' 요청</span>' +
      '</div>' +
      '<div class="inbox-target">' +
      '<div class="thumb equip-' + item.equipment + '">' + thumb + '</div>' +
      '<div><span class="ctx-label">' + (item.tradeType === 'wanted' ? '구해요 글' : '카세트') + '</span>' +
      '<strong>' + esc(item.drugName) + '</strong>' +
      '<small>' + equipLabel(item.equipment) + ' · ' + esc(sizeLabel(item.size)) + ' · ' + tradeLabel(item.tradeType) + ' · ' + esc(item.region) + '</small></div>' +
      '</div>' +
      '<div class="req-memo"><b>요청자 메모</b><br>' + (req.memo ? esc(req.memo) : '<span class="muted">메모 없이 요청했어요.</span>') + '</div>' +
      '<div class="inbox-actions">' + actions + '</div>' +
      '<p class="inbox-note">' + note + '</p>' +
      '</article>';
  }

  /* ---------- 새 승인 요청 알림 배너 (이메일 알림 없이 앱 안에서만) ----------
     내 매물에 들어온 대기 중(pending) 승인 요청이 1건 이상이면 화면 상단 얇은 배너로 알려 주고,
     누르면 바로 승인함 탭으로 이동합니다. 승인함 화면에 있는 동안에는 배너를 숨깁니다. */
  function pendingIncomingCount() {
    var n = 0;
    if (REMOTE) {
      state.inboxRequests.forEach(function (r) {
        if ((r.status || 'pending') !== 'pending') return;
        if (state.listings.some(function (l) { return l.id === r.listingId; })) n += 1;
      });
    } else {
      Object.keys(state.requests).forEach(function (key) {
        var req = state.requests[key];
        if (!req || (req.status || 'pending') !== 'pending') return;
        if (targetOf(key).item) n += 1;
      });
    }
    return n;
  }

  function renderApprovalBanner(n) {
    var b = $('#approvalBanner');
    if (!b) return;
    if (typeof n !== 'number') n = pendingIncomingCount();
    var show = n > 0 && ui.view !== 'inbox';
    b.hidden = !show;
    if (!show) return;
    var t = $('#approvalBannerText');
    if (t) {
      t.textContent = '';
      t.appendChild(document.createTextNode('새 승인 요청 '));
      var strong = document.createElement('b');
      strong.textContent = String(n);
      t.appendChild(strong);
      t.appendChild(document.createTextNode('건이 있어요'));
    }
    b.setAttribute('aria-label', '새 승인 요청 ' + n + '건이 있어요. 승인함 보기');
  }

  function renderInbox() {
    var pending = [], approved = [], rejected = [];
    if (REMOTE) {
      // 공용 DB 모드: 내가 받은 요청(다른 약사님이 내 매물에 보낸 것)
      state.inboxRequests.forEach(function (r) {
        var item = state.listings.find(function (l) { return l.id === r.listingId; });
        if (!item) return;
        var st = r.status || 'pending';
        var e = { key: 'req:' + r.id, req: r, item: item, st: st };
        if (st === 'pending') pending.push(e);
        else if (st === 'approved') approved.push(e);
        else rejected.push(e);
      });
    } else {
      Object.keys(state.requests).forEach(function (key) {
        var req = state.requests[key];
        var t = targetOf(key);
        if (!t.item || !req) return;
        var st = req.status || 'pending';
        var e = { key: key, req: req, item: t.item, st: st };
        if (st === 'pending') pending.push(e);
        else if (st === 'approved') approved.push(e);
        else rejected.push(e);
      });
    }
    pending.sort(function (a, b) { return new Date(b.req.at) - new Date(a.req.at); });
    approved.sort(function (a, b) { return new Date(b.req.approvedAt || b.req.at) - new Date(a.req.approvedAt || a.req.at); });
    rejected.sort(function (a, b) { return new Date(b.req.at) - new Date(a.req.at); });

    var badge = $('#pendingCountBadge');
    badge.textContent = pending.length;
    badge.classList.toggle('is-zero', pending.length === 0);
    badge.classList.toggle('is-alert', pending.length > 0);
    renderApprovalBanner(pending.length);

    var total = pending.length + approved.length + rejected.length;
    var el = $('#inboxList');
    if (!total) {
      el.innerHTML = '<div class="empty-state">' +
        '<div class="empty-icon" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="M9 13h30a3 3 0 0 1 3 3v18a3 3 0 0 1-3 3H31l-7 6-7-6H9a3 3 0 0 1-3-3V16a3 3 0 0 1 3-3z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg></div>' +
        '<strong class="empty-title">아직 받은 요청이 없어요</strong>' +
        '<p class="empty-desc">카세트 상세 화면에서 <b>요청하기</b>를 보내면<br>여기 승인함에 들어와요.</p>' +
        '<button type="button" class="btn btn-soft" data-action="go-list">카세트 보러 가기</button>' +
        '</div>';
      return;
    }
    var html = '';
    if (pending.length) {
      html += '<div class="inbox-section"><h3 class="section-title">승인 대기 <span class="sec-count">' + pending.length + '</span></h3>' + pending.map(inboxCardHTML).join('') + '</div>';
    }
    if (approved.length) {
      html += '<div class="inbox-section"><h3 class="section-title">승인 완료 <span class="sec-count">' + approved.length + '</span></h3>' + approved.map(inboxCardHTML).join('') + '</div>';
    }
    if (rejected.length) {
      html += '<div class="inbox-section"><h3 class="section-title">거절 <span class="sec-count">' + rejected.length + '</span></h3>' + rejected.map(inboxCardHTML).join('') + '</div>';
    }
    el.innerHTML = html;
  }

  function renderAll() {
    renderHeaderCounts();
    renderBetaBadge();
    renderSizeChips();
    renderList();
    renderMatches();
    renderInbox();
    syncFilterUI();
  }

  function setView(view) {
    ui.view = view;
    syncFilterUI();
    if (view === 'match') renderMatches();
    if (view === 'inbox') renderInbox();
    renderApprovalBanner();
    window.scrollTo(0, 0);
  }

  /* ---------- 시트 관리 ---------- */
  var SHEETS = ['detailSheet', 'formSheet', 'requestSheet', 'betaSheet', 'guideSheet', 'reportSheet'];

  function openSheet(name) {
    acClose();
    ui.sheet = name;
    ui.reqOpenKey = null;
    SHEETS.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.hidden = id !== name + 'Sheet';
    });
    $('#sheetBackdrop').hidden = false;
    document.body.classList.add('no-scroll');
  }

  function closeSheet() {
    acClose();
    if (ui.sheet === 'guide' && ui.guideReturn === 'form') {
      ui.guideReturn = null;
      ui.sheet = 'form';
      var gs = document.getElementById('guideSheet');
      if (gs) gs.hidden = true;
      var fs = document.getElementById('formSheet');
      if (fs) fs.hidden = false;
      return;
    }
    ui.guideReturn = null;
    ui.sheet = null;
    ui.reqOpenKey = null;
    ui.detailId = null;
    ui.wantCtx = null;
    ui.editingId = null;
    SHEETS.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.hidden = true;
    });
    $('#sheetBackdrop').hidden = true;
    document.body.classList.remove('no-scroll');
  }

  /* ---------- 연락처 / 요청 영역 ---------- */
  function targetOf(key) {
    if (REMOTE && key.indexOf('req:') === 0) {
      var r = state.inboxRequests.find(function (x) { return x.id === key.slice(4); });
      var item = r ? (state.listings.find(function (l) { return l.id === r.listingId; }) || null) : null;
      return { kind: 'req', item: item, req: r || null };
    }
    if (key.indexOf('listing:') !== 0) return { kind: 'listing', item: null };
    var id = key.slice(8);
    return { kind: 'listing', item: state.listings.find(function (l) { return l.id === id; }) || null };
  }

  function requestActionLabel(key) {
    if (ui.wantCtx && key === 'listing:' + ui.wantCtx.wantId) {
      var m = state.listings.find(function (l) { return l.id === ui.wantCtx.mineId; });
      if (m) {
        // 내가 찾는 약(구해요)에서 내놓은 매물로 보내는 요청이면 상대 글의 거래 유형에 맞는 문구를 씁니다
        var tp = targetOf(key);
        if (m.tradeType === 'wanted' && tp.item) return requestLabel(tp.item.tradeType);
        return matchActionLabel(m.tradeType);
      }
    }
    var t = targetOf(key);
    if (t.item) return requestLabel(t.item.tradeType);
    return '교환 제안하기';
  }

  function authorWord(item) {
    return item.tradeType === 'wanted' ? '구하는 분' : '작성자';
  }

  function lockedBoxHTML(key) {
    var t = targetOf(key);
    var item = t.item;
    if (!item) return '';
    var word = authorWord(item);
    return '<div class="locked-box">' +
      '<span class="lock-circle"><svg aria-hidden="true"><use href="#i-lock"/></svg></span>' +
      '<strong>' + word + ' 연락처는 승인 후에 열려요</strong>' +
      '<p>요청 메모를 보내면 ' + word + '에게 접수돼요. ' + word + '이 <b>연락처 공개를 승인</b>하면 오픈카톡 링크(또는 전화번호)가 여기에 열려요. 목록과 상세 화면에서는 보이지 않아요.</p>' +
      '<button type="button" class="btn btn-primary" data-action="start-request" data-key="' + escAttr(key) + '">' + requestActionLabel(key) + '</button>' +
      '</div>';
  }

  function requestFormHTML(key) {
    var t = targetOf(key);
    var item = t.item;
    if (!item) return '';
    var word = authorWord(item);
    var label = requestActionLabel(key);
    var safeId = 'reqMemo-' + key.replace(/[^a-zA-Z0-9_-]/g, '_');
    return '<div class="request-form">' +
      '<div class="rf-title"><svg aria-hidden="true"><use href="#i-chat"/></svg>요청 내용을 남겨 주세요</div>' +
      '<p class="rf-sub">간단한 메모를 남기고 <b>' + label + '</b>를 누르면 ' + word + '에게 요청이 접수돼요. ' + word + '이 <b>연락처 공개를 승인</b>해야 연락처가 열려요.</p>' +
      '<label for="' + safeId + '">요청 메모 (선택)</label>' +
      '<textarea id="' + safeId + '" data-memo-key="' + escAttr(key) + '" maxlength="160" placeholder="예) 이번 주 금요일 오전에 교환 가능해요."></textarea>' +
      '<div class="rf-actions">' +
      '<button type="button" class="btn btn-ghost" data-action="cancel-request">취소</button>' +
      '<button type="button" class="btn btn-primary" data-action="submit-request" data-key="' + escAttr(key) + '">' + label + '</button>' +
      '</div>' +
      '<p class="rf-note">' + (REMOTE ? '요청 메모가 작성자에게 전달돼요. 승인 전에는 연락처가 보이지 않아요.' : '예시 버전이라 실제로 전송되지는 않고, 이 기기 안에서 승인 흐름을 체험할 수 있어요.') + '</p>' +
      '</div>';
  }

  function pendingHTML(key, req) {
    // 체험판에서만 '작성자 승인 체험하기' 버튼을 보여 줍니다 (공용 DB 모드에선 실제 작성자가 승인)
    var demo = REMOTE ? '' :
      '<div class="pending-actions">' +
      '<button type="button" class="btn btn-primary" data-action="open-inbox" data-key="' + escAttr(key) + '"><svg aria-hidden="true"><use href="#i-check"/></svg>작성자 승인 체험하기</button>' +
      '</div>' +
      '<p class="rf-note">데모용: 승인함에서 <b>연락처 공개 승인</b>을 눌러야 요청자에게 연락처가 열려요.</p>';
    var liveNote = REMOTE ? '<p class="rf-note">작성자가 승인하면 이 화면에 연락처가 열려요. 승인되면 잠시 뒤 자동으로 보여요.</p>' : '';
    return '<div class="pending-box">' +
      '<span class="pending-icon"><svg aria-hidden="true"><use href="#i-clock"/></svg></span>' +
      '<strong>요청을 접수했어요 · 작성자 승인을 기다리고 있어요</strong>' +
      '<p>작성자가 <b>연락처 공개</b>를 승인하면 여기에 오픈카톡 링크(또는 전화번호)가 열려요.</p>' +
      (req.memo ? '<div class="req-memo"><b>내가 남긴 메모</b><br>' + esc(req.memo) + '</div>' : '') +
      demo + liveNote +
      '</div>';
  }

  function rejectedHTML(key, req) {
    return '<div class="rejected-box">' +
      '<span class="pending-icon reject"><svg aria-hidden="true"><use href="#i-lock"/></svg></span>' +
      '<strong>요청이 거절되었어요</strong>' +
      '<p>작성자가 이번 요청의 연락처 공개를 승인하지 않았어요. 메모를 바꿔 다시 요청해 볼 수 있어요.</p>' +
      (req.memo ? '<div class="req-memo"><b>내가 남긴 메모</b><br>' + esc(req.memo) + '</div>' : '') +
      '<button type="button" class="btn btn-ghost" data-action="retry-request" data-key="' + escAttr(key) + '">다시 요청하기</button>' +
      '</div>';
  }

  /* 문자 보내기 기본 문구 — [모두의 카세트] <약품명>(<기종>·<크기>) 교품 문의드립니다. */
  function smsDraft(item) {
    var verb = item.tradeType === 'sell' ? '구매 문의드립니다.'
      : item.tradeType === 'free' ? '나눔 문의드립니다.'
      : item.tradeType === 'wanted' ? '구해요 글 보고 연락드립니다.'
      : '교품 문의드립니다.';
    return '[모두의 카세트] ' + item.drugName + '(' + equipShort(item.equipment) + '·' + sizeLabel(item.size) + ') ' + verb;
  }

  function revealedHTML(key, t, req) {
    var item = t.item;
    var isChat = item.contactType === 'openchat';
    var phone = String(item.contactValue).replace(/[^0-9+]/g, '');
    var href = isChat ? item.contactValue : 'tel:' + phone;
    var smsHref = 'sms:' + phone + '?body=' + encodeURIComponent(smsDraft(item));
    var mainBtn = isChat
      ? '<a class="btn btn-primary" href="' + escAttr(href) + '" target="_blank" rel="noopener">오픈카톡 열기</a>'
      : '<a class="btn btn-primary" href="' + escAttr(href) + '"><svg aria-hidden="true"><use href="#i-phone"/></svg>전화 걸기</a>' +
        '<a class="btn btn-sms" href="' + escAttr(smsHref) + '"><svg aria-hidden="true"><use href="#i-sms"/></svg>문자 보내기</a>';
    var copyLabel = isChat ? '링크 복사' : '번호 복사';
    var actionsClass = isChat ? 'contact-actions' : 'contact-actions contact-actions-phone';
    return '<div class="revealed-box">' +
      '<div class="revealed-head"><span class="ok-circle"><svg aria-hidden="true"><use href="#i-check"/></svg></span>연락처가 열렸어요' +
      '<span class="approved-chip">작성자 승인 완료</span></div>' +
      '<div class="contact-card">' +
      '<span class="contact-type">' + (isChat ? '<svg aria-hidden="true"><use href="#i-chat"/></svg>오픈카톡 링크' : '<svg aria-hidden="true"><use href="#i-phone"/></svg>전화번호') + '</span>' +
      '<span class="contact-value">' + esc(item.contactValue) + '</span>' +
      '<div class="' + actionsClass + '">' + mainBtn +
      '<button type="button" class="btn btn-ghost btn-icon-only" data-action="copy-contact" data-key="' + escAttr(key) + '"><svg aria-hidden="true"><use href="#i-copy"/></svg>' + copyLabel + '</button>' +
      '</div>' +
      '</div>' +
      (req.memo ? '<div class="req-memo"><b>내가 남긴 메모</b><br>' + esc(req.memo) + '</div>' : '') +
      '<p class="demo-note">' + (REMOTE ? '※ 작성자 승인이 확인된 분에게만 이 화면에서 보여요. 다른 곳으로 옮겨 적지 마세요.' : '※ 예시 데이터라 실제 연락처가 아니에요. 작성자 승인이 확인되어 이 화면에서만 보여요.') + '</p>' +
      '</div>';
  }

  function requestAreaHTML(key) {
    var t = targetOf(key);
    if (!t.item) return '';
    if (ui.reqOpenKey === key) return requestFormHTML(key);
    var req = state.requests[key];
    if (req) {
      var st = req.status || 'pending';
      if (st === 'approved') {
        // 공용 DB 모드: 승인됐어도 거래가 끝나면 서버가 연락처를 닫습니다(RLS)
        if (REMOTE && !t.item.contactValue) {
          return '<div class="locked-box">' +
            '<span class="lock-circle"><svg aria-hidden="true"><use href="#i-lock"/></svg></span>' +
            '<strong>거래가 끝나 연락처가 닫혔어요</strong>' +
            '<p>승인했던 요청이지만 매물이 거래 완료 또는 등록 취소 상태라 연락처가 더 이상 보이지 않아요. 다시 거래 중이 되면 열려요.</p>' +
            '</div>';
        }
        return revealedHTML(key, t, req);
      }
      if (st === 'rejected') return rejectedHTML(key, req);
      return pendingHTML(key, req);
    }
    return lockedBoxHTML(key);
  }

  function findMemoInput(key) {
    return $all('textarea[data-memo-key]').find(function (t) { return t.dataset.memoKey === key; });
  }

  /* ---------- 상세 시트 ---------- */
  function renderDetail() {
    var l = state.listings.find(function (x) { return x.id === ui.detailId; });
    if (!l) { closeSheet(); return; }
    var closed = isClosed(l);
    var isDone = l.status === 'done';
    var isCancelled = l.status === 'cancelled';
    var isWanted = l.tradeType === 'wanted';
    var photos = l.photos || [];
    if (ui.detailPhotoIdx >= photos.length) ui.detailPhotoIdx = 0;

    var hero = photos.length
      ? '<img src="' + escAttr(photos[ui.detailPhotoIdx]) + '" alt="' + escAttr(l.drugName) + ' 사진">'
      : cassetteArt(l.equipment, l.size);
    var photoStrip = '';
    if (photos.length > 1) {
      photoStrip = '<div class="photo-strip">' + photos.map(function (p, i) {
        return '<button type="button" class="photo-thumb' + (i === ui.detailPhotoIdx ? ' is-active' : '') + '" data-action="pick-photo" data-idx="' + i + '" aria-label="사진 ' + (i + 1) + ' 보기">' +
          '<img src="' + escAttr(p) + '" alt=""></button>';
      }).join('') + '</div>';
    }

    var badges = [
      '<span class="badge equip-badge equip-' + l.equipment + '">' + equipLabel(l.equipment) + '</span>',
      '<span class="badge size-badge">' + esc(sizeLabel(l.size)) + '</span>',
      '<span class="badge trade-' + l.tradeType + '">' + tradeLabel(l.tradeType) + '</span>',
      '<span class="badge status-badge st-' + (l.status || 'active') + '">' + statusLabel(l.status) + '</span>'
    ];
    if (!isWanted && l.purpose === 'specific') badges.push('<span class="badge specific-badge">전용(깎음)</span>');
    if (l.mine) badges.push('<span class="badge mine-badge">내가 올림</span>');

    var cells = [];
    cells.push('<div class="info-cell"><dt>장비</dt><dd>' + equipLabel(l.equipment) + '</dd></div>');
    cells.push('<div class="info-cell"><dt>카세트 크기</dt><dd>' + esc(sizeLabel(l.size)) + '<small>' + (l.size === 'unknown' ? '사진으로 확인이 필요해요' : '표시된 규격') + '</small></dd></div>');

    if (isWanted) {
      cells.push('<div class="info-cell"><dt>거래 유형</dt><dd>구해요<small>구매 희망</small></dd></div>');
      cells.push('<div class="info-cell"><dt>희망 구매가</dt><dd>' + (l.price ? '<span class="price-big">' + won(l.price) + '원</span>' : '<span class="free-big">가격 협의</span>') + '</dd></div>');
      cells.push('<div class="info-cell"><dt>지역</dt><dd>' + esc(l.region) + '</dd></div>');
      cells.push('<div class="info-cell"><dt>택배 거래</dt><dd>' + (l.shipping ? '가능해요' : '직거래만 해요') + '</dd></div>');
    } else {
      cells.push('<div class="info-cell"><dt>상태</dt><dd>' + esc(l.condition) + '<small>' + esc(condHint(l.condition).split('· ')[1] || '') + '</small></dd></div>');
      cells.push('<div class="info-cell"><dt>거래 유형</dt><dd>' + tradeLabel(l.tradeType) + '</dd></div>');
      if (l.tradeType === 'swap') {
        cells.push('<div class="info-cell wide"><dt>교환 희망 약품</dt><dd>' + esc(l.wantDrug || '협의') + '</dd></div>');
      } else if (l.tradeType === 'sell') {
        cells.push('<div class="info-cell wide"><dt>희망가</dt><dd><span class="price-big">' + won(l.price) + '원</span></dd></div>');
      } else {
        cells.push('<div class="info-cell wide"><dt>거래</dt><dd><span class="free-big">무료 나눔</span></dd></div>');
      }
      cells.push('<div class="info-cell"><dt>세척 상태</dt><dd>' + esc(l.cleaning || '세척 필요') + '</dd></div>');
      cells.push('<div class="info-cell"><dt>용도</dt><dd>' + esc(purposeLabel(l.purpose)) + '</dd></div>');
      if (dimsText(l)) cells.push('<div class="info-cell wide"><dt>실측 (가로 × 세로 × 높이)</dt><dd>' + esc(dimsText(l)) + '</dd></div>');
      cells.push('<div class="info-cell wide"><dt>호환성 확인 상태</dt><dd><span class="compat-text ' + compatClass(l.compat) + '">' + esc(l.compat || '미확인') + '</span><small>' + compatShort(l.compat) + '</small></dd></div>');
      cells.push('<div class="info-cell"><dt>지역</dt><dd>' + esc(l.region) + '</dd></div>');
      cells.push('<div class="info-cell"><dt>택배 거래</dt><dd>' + (l.shipping ? '가능해요' : '직거래만 해요') + '</dd></div>');
    }

    var statusBtns = ['active', 'reserved', 'done', 'cancelled'].map(function (stName) {
      return '<button type="button" class="status-opt" data-action="set-status" data-id="' + escAttr(l.id) + '" data-status="' + stName + '" aria-pressed="' + ((l.status || 'active') === stName ? 'true' : 'false') + '">' + statusLabel(stName) + '</button>';
    }).join('');
    var statusControl = '<div class="status-control">' +
      '<span class="status-control-label">거래 상태 변경</span>' +
      '<div class="status-opts" role="group" aria-label="거래 상태 변경">' + statusBtns + '</div>' +
      '</div>';

    var actionArea = '';
    if (l.mine) {
      actionArea = '<div class="revealed-box owner-box">' +
        '<div class="revealed-head owner-head"><span class="ok-circle owner-circle"><svg aria-hidden="true"><use href="#i-check"/></svg></span>내가 올린 카세트예요</div>' +
        '<div class="contact-card owner-card">' +
        '<span class="contact-type owner-type">' + (l.contactType === 'openchat' ? '<svg aria-hidden="true"><use href="#i-chat"/></svg>오픈카톡 링크' : '<svg aria-hidden="true"><use href="#i-phone"/></svg>전화번호') + ' (저장된 연락처)</span>' +
        '<span class="contact-value">' + esc(l.contactValue) + '</span>' +
        '</div>' +
        '<p class="demo-note owner-note">이 연락처는 <b>요청을 보낸 분이 있고 내가 승인한 경우에만</b> 열려요. 목록에는 보이지 않아요.</p>' +
        '</div>' +
        statusControl +
        '<div class="mine-bar" style="margin-top:10px">' +
        '<button type="button" class="btn btn-ghost" data-action="edit-listing" data-id="' + escAttr(l.id) + '">수정</button>' +
        '<button type="button" class="btn btn-ghost" data-action="toggle-done" data-id="' + escAttr(l.id) + '">' + (closed ? '거래중으로' : '거래완료') + '</button>' +
        '<button type="button" class="btn btn-ghost btn-danger-text" data-action="delete-listing" data-id="' + escAttr(l.id) + '">삭제</button>' +
        '</div>';
    } else if (closed) {
      actionArea = '<div class="locked-box">' +
        '<span class="lock-circle"><svg aria-hidden="true"><use href="#i-' + (isCancelled ? 'lock' : 'check') + '"/></svg></span>' +
        '<strong>' + (isCancelled ? '등록이 취소된 카세트예요' : '거래가 끝난 카세트예요') + '</strong>' +
        '<p>' + (isCancelled
          ? '등록 취소된 카세트는 연락처가 열리지 않아요. 목록에서 비슷한 카세트를 찾아보세요.'
          : '거래완료로 표시된 카세트는 연락처가 열리지 않아요. 목록에서 비슷한 카세트를 찾아보세요.') + '</p>' +
        '</div>';
    } else {
      actionArea = '<div class="contact-area">' + requestAreaHTML('listing:' + l.id) + '</div>';
    }

    var reportRow = '<div class="report-row">' +
      '<button type="button" class="report-link report-danger" data-action="open-report" data-id="' + escAttr(l.id) + '" data-mode="report">허위·불일치 신고</button>' +
      '<button type="button" class="report-link" data-action="open-report" data-id="' + escAttr(l.id) + '" data-mode="ask">운영자 문의</button>' +
      '</div>';

    $('#detailBody').innerHTML =
      '<div class="detail-hero equip-' + l.equipment + '">' + hero + '</div>' +
      photoStrip +
      '<h3 class="detail-title">' + esc(l.drugName) + '</h3>' +
      '<p class="detail-ingredient">' + esc(l.ingredient || '성분 정보 없음') + (l.code ? ' · 보험코드 ' + esc(l.code) : '') + '</p>' +
      '<div class="detail-badges">' + badges.join('') + '</div>' +
      '<dl class="info-grid">' + cells.join('') + '</dl>' +
      (l.memo ? '<div class="memo-box"><span class="memo-label">' + (isWanted ? '구하는 분 한마디' : '작성자 한마디') + '</span>' + esc(l.memo) + '</div>' : '') +
      actionArea + reportRow;
  }

  function openDetail(id) {
    ui.detailId = id;
    ui.detailPhotoIdx = 0;
    renderDetail();
    openSheet('detail');
    var body = $('#detailBody');
    if (body) body.scrollTop = 0;
  }

  /* ---------- 요청(찾는 글) 시트 ---------- */
  function renderRequestSheet() {
    var ctx = ui.wantCtx;
    if (!ctx) { closeSheet(); return; }
    var w = state.listings.find(function (x) { return x.id === ctx.wantId; });
    var m = state.listings.find(function (x) { return x.id === ctx.mineId; });
    if (!w || !m) { closeSheet(); return; }
    var key = 'listing:' + w.id;
    var reverse = m.tradeType === 'wanted';   // 내 구해요 ↔ 상대가 내놓은 매물
    $('#requestHeading').textContent = reverse ? requestLabel(w.tradeType) : matchActionLabel(m.tradeType);

    var mFirst = m.photos && m.photos[0];
    var mInner = mFirst ? '<img src="' + escAttr(mFirst) + '" alt="">' : cassetteArt(m.equipment, m.size);
    var wInner = cassetteArt(w.equipment, w.size);

    $('#requestBody').innerHTML =
      '<div class="req-context">' +
      '<div class="ctx-card equip-' + m.equipment + '">' +
      '<div class="thumb equip-' + m.equipment + '">' + mInner + '</div>' +
      '<div><span class="ctx-label">' + (reverse ? '내가 찾는 약' : '내 카세트') + '</span><strong>' + esc(m.drugName) + (reverse ? ' 구해요' : '') + '</strong>' +
      '<small>' + equipLabel(m.equipment) + ' · ' + esc(sizeLabel(m.size)) + ' · ' + tradeLabel(m.tradeType) + (m.tradeType !== 'wanted' ? ' · 상태 ' + esc(m.condition) : '') + '</small></div>' +
      '</div>' +
      '<div class="ctx-arrow" aria-hidden="true"><svg><use href="#i-swap"/></svg></div>' +
      '<div class="ctx-card equip-' + w.equipment + '">' +
      '<div class="thumb equip-' + w.equipment + '">' + wInner + '</div>' +
      '<div><span class="ctx-label">' + (reverse ? '내놓은 카세트' : '구하는 약사님') + '</span><strong>' + esc(w.drugName) + (reverse ? '' : ' 구해요') + '</strong>' +
      '<small>' + equipLabel(w.equipment) + ' · ' + esc(sizeLabel(w.size)) + ' · ' + esc(w.region) + ' · ' + (w.shipping ? '택배 가능' : '직거래만') + '</small></div>' +
      '</div>' +
      '</div>' +
      (w.memo ? '<p class="want-note" style="margin-bottom:12px"><b>' + (reverse ? '매물 올린 약사님 한마디' : '구하는 약사님 한마디') + '</b><br>' + esc(w.memo) + '</p>' : '') +
      '<div class="contact-area">' + requestAreaHTML(key) + '</div>';
  }

  function openWantRequest(wantId, mineId) {
    ui.wantCtx = { wantId: wantId, mineId: mineId };
    renderRequestSheet();
    openSheet('request');
    var body = $('#requestBody');
    if (body) body.scrollTop = 0;
  }

  function rerenderActiveSheet() {
    if (ui.sheet === 'detail') renderDetail();
    else if (ui.sheet === 'request') renderRequestSheet();
  }

  /* 시트 안에서는 .sheet-body만 스크롤해서 원하는 요소를 화면 가운데로 옮깁니다.
     (scrollIntoView를 쓰면 시트 바깥쪽까지 스크롤되어 시트가 위로 밀리는 문제가 있어 직접 계산) */
  function scrollInsideSheet(el, align) {
    if (!el) return;
    var scroller = el.closest ? el.closest('.sheet-body') : null;
    if (!scroller) { el.scrollIntoView({ block: align || 'center' }); return; }
    var er = el.getBoundingClientRect();
    var sr = scroller.getBoundingClientRect();
    var delta = er.top - sr.top;
    var target = align === 'start'
      ? scroller.scrollTop + delta - 10
      : scroller.scrollTop + delta - (sr.height - er.height) / 2;
    scroller.scrollTop = Math.max(0, target);
  }

  function scrollPendingIntoView() {
    window.requestAnimationFrame(function () {
      scrollInsideSheet($('#detailSheet:not([hidden]) .pending-box, #requestSheet:not([hidden]) .pending-box'));
    });
  }

  /* ---------- 등록/수정 폼 ---------- */
  var form = $('#listingForm');

  function renderSizeOptions(equip, selected) {
    var wrap = $('#sizeOptions');
    wrap.classList.toggle('equip-yupam', equip === 'yupam');
    wrap.classList.toggle('equip-jvm', equip === 'jvm');
    wrap.innerHTML = (SEED.sizes[equip] || []).map(function (s) {
      return '<label class="size-opt"><input type="radio" name="size" value="' + s + '"' + (s === selected ? ' checked' : '') + '><span>' + esc(sizeLabel(s)) + '</span></label>';
    }).join('');
  }

  function radioVal(name) {
    var el = form.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : null;
  }
  function selectedEquipment() { return radioVal('equipment') || 'jvm'; }
  function selectedSize() { return radioVal('size'); }
  function selectedTrade() { return radioVal('tradeType') || 'swap'; }
  function selectedContactType() { return radioVal('contactType') || 'openchat'; }

  function updateTradeBlocks() {
    var t = selectedTrade();
    $('#blockSwap').hidden = t !== 'swap';
    $('#blockSell').hidden = t !== 'sell';
    $('#blockWanted').hidden = t !== 'wanted';
    $('#blockFree').hidden = t !== 'free';
    $('#tradeHint').textContent = tradeHints()[t];
    $('#cassetteDetailFields').hidden = t === 'wanted';
    var dimsField = $('#dimsField');
    if (dimsField) dimsField.hidden = t === 'wanted';
  }
  function updateCondHint() {
    $('#condHint').textContent = condHint(radioVal('condition') || '상');
  }
  function updateCompatHint() {
    $('#compatHint').textContent = compatHintText(radioVal('compat') || '미확인');
  }
  function updateMemoCount() {
    var v = $('#fMemo').value || '';
    $('#memoCount').textContent = v.length + ' / 120';
  }
  function applyContactTypeUI(type) {
    var inp = $('#fContact');
    if (type === 'openchat') {
      inp.placeholder = 'https://open.kakao.com/o/내링크';
      inp.setAttribute('inputmode', 'url');
    } else {
      inp.placeholder = '예) 010-0000-0000';
      inp.setAttribute('inputmode', 'tel');
    }
  }

  function renderPhotoGrid() {
    var grid = $('#photoGrid');
    var photos = ui.formPhotos;
    if (!photos.length) {
      grid.hidden = true;
      grid.innerHTML = '';
    } else {
      grid.hidden = false;
      grid.innerHTML = photos.map(function (p, i) {
        return '<div class="photo-item"><img src="' + escAttr(p) + '" alt="올린 사진 ' + (i + 1) + '">' +
          '<button type="button" class="photo-remove" data-action="remove-form-photo" data-idx="' + i + '" aria-label="사진 ' + (i + 1) + ' 지우기">×</button></div>';
      }).join('');
    }
    var drop = $('#photoDrop');
    drop.hidden = photos.length >= 3;
    $('#photoDropText').textContent = photos.length ? '사진 추가하기 (' + photos.length + '/3)' : '사진 올리기 (최대 3장)';
  }

  function clearErrors() {
    $all('[data-err]', form).forEach(function (el) { el.hidden = true; el.textContent = ''; });
    $all('.field.has-error', form).forEach(function (el) { el.classList.remove('has-error'); });
  }

  function hideFieldError(name) {
    var el = form.querySelector('[data-err="' + name + '"]');
    if (el) { el.hidden = true; el.textContent = ''; }
    if (el && el.closest('.field')) el.closest('.field').classList.remove('has-error');
  }

  function checkRadio(name, value, fallback) {
    var inputs = form.querySelectorAll('input[name="' + name + '"]');
    var found = null;
    Array.prototype.forEach.call(inputs, function (inp) { if (inp.value === value) found = inp; });
    if (found) found.checked = true;
    else if (fallback) {
      Array.prototype.forEach.call(inputs, function (inp) { if (inp.value === fallback) inp.checked = true; });
    }
  }

  function openForm(listingId) {
    ui.editingId = listingId || null;
    var l = listingId ? state.listings.find(function (x) { return x.id === listingId; }) : null;

    form.reset();
    clearErrors();
    resetAutoFill();

    var equip = l ? l.equipment : 'jvm';
    checkRadio('equipment', equip, 'jvm');
    renderSizeOptions(equip, l ? l.size : null);

    $('#fDrugName').value = l ? l.drugName : '';
    $('#fIngredient').value = l ? (l.ingredient || '') : '';
    $('#fCode').value = l ? (l.code || '') : '';

    checkRadio('condition', l ? (l.condition || '상') : '상', '상');
    checkRadio('cleaning', l ? (normalizeCleaning(l.cleaning) || '세척 완료') : '세척 완료', '세척 완료');
    checkRadio('purpose', l ? l.purpose : 'unknown', 'unknown');
    checkRadio('compat', l ? l.compat : '미확인', '미확인');

    var trade = l ? l.tradeType : 'swap';
    checkRadio('tradeType', trade, 'swap');
    $('#fWantDrug').value = l ? (l.wantDrug || '') : '';
    $('#fPrice').value = l && l.tradeType === 'sell' && l.price ? won(l.price) : '';
    $('#fBuyPrice').value = l && l.tradeType === 'wanted' && l.price ? won(l.price) : '';
    $('#fRegion').value = l ? l.region : '대구 남구';
    $('#fShipping').checked = l ? !!l.shipping : true;
    $('#fDimW').value = l && l.dimW ? String(l.dimW) : '';
    $('#fDimD').value = l && l.dimD ? String(l.dimD) : '';
    $('#fDimH').value = l && l.dimH ? String(l.dimH) : '';
    $('#fAgree').checked = false;
    $('#moreFields').open = !!(l && (l.ingredient || l.code || l.dimW || l.dimD || l.dimH));

    ui.formPhotos = l && Array.isArray(l.photos) ? l.photos.slice() : [];
    $('#fPhoto').value = '';
    renderPhotoGrid();

    var ctype = l ? l.contactType : 'openchat';
    checkRadio('contactType', ctype, 'openchat');
    applyContactTypeUI(ctype);
    $('#fContact').value = l ? l.contactValue : '';
    $('#fMemo').value = l ? (l.memo || '') : '';

    updateCondHint();
    updateCompatHint();
    updateTradeBlocks();
    updateMemoCount();

    $('#formTitle').textContent = l ? '카세트 수정하기' : '카세트 올리기';
    $('#formSubmitBtn').textContent = l ? '수정 저장' : '올리기';

    openSheet('form');
    form.scrollTop = 0;
  }

  function validateForm() {
    var errs = {};
    var equip = radioVal('equipment');
    var size = selectedSize();
    var drugName = $('#fDrugName').value.trim();
    var trade = selectedTrade();
    var wantDrug = $('#fWantDrug').value.trim();
    var priceRaw = $('#fPrice').value.replace(/[^0-9]/g, '');
    var buyRaw = $('#fBuyPrice').value.replace(/[^0-9]/g, '');
    var region = $('#fRegion').value.trim();
    var dimW = $('#fDimW').value.replace(/[^0-9]/g, '');
    var dimD = $('#fDimD').value.replace(/[^0-9]/g, '');
    var dimH = $('#fDimH').value.replace(/[^0-9]/g, '');
    var ctype = selectedContactType();
    var contact = $('#fContact').value.trim();

    if (!equip) errs.equipment = '장비를 골라 주세요.';
    if (!size) errs.size = '카세트 크기를 골라 주세요. 모르면 "모름"을 골라 주세요.';
    if (!drugName) errs.drugName = '약품명을 적어 주세요.';
    if (trade === 'swap' && !wantDrug) errs.wantDrug = '교환하고 싶은 약품을 적어 주세요. 없으면 "협의"라고 적어 주세요.';
    if (trade === 'sell') {
      var p = Number(priceRaw);
      if (!priceRaw) errs.price = '희망가를 적어 주세요.';
      else if (!(p > 0) || p > 9999999) errs.price = '희망가를 숫자로 정확히 적어 주세요.';
    }
    if (trade === 'wanted' && buyRaw && Number(buyRaw) > 9999999) {
      errs.buyPrice = '희망 구매가를 숫자로 정확히 적어 주세요.';
    }
    if (!region) errs.region = '지역을 적어 주세요. 예) 대구 남구 대명동';
    if (trade !== 'wanted' && (dimW || dimD || dimH)) {
      var dimVals = [dimW, dimD, dimH];
      if (dimVals.some(function (v) { return !v; })) errs.dims = '실측은 가로·세로·높이 세 값을 모두 적어 주세요. (비우려면 셋 다 비워 주세요)';
      else if (dimVals.some(function (v) { var n = Number(v); return !(n >= 1 && n <= 999); })) errs.dims = '실측은 1~999 mm 사이 숫자로 적어 주세요.';
    }
    if (!$('#fAgree').checked) errs.agree = '의약품·잔류 의약품 거래·동봉 금지 확인에 체크해 주세요.';
    if (!contact) {
      errs.contactValue = ctype === 'openchat' ? '오픈카톡 링크를 적어 주세요.' : '전화번호를 적어 주세요.';
    } else if (ctype === 'openchat' && !/^https?:\/\/\S+\.\S+/.test(contact)) {
      errs.contactValue = '오픈카톡 링크를 https:// 로 시작하게 적어 주세요.';
    } else if (ctype === 'phone' && !/^[0-9+\-\s()]{8,20}$/.test(contact)) {
      errs.contactValue = '전화번호를 숫자와 - 로 정확히 적어 주세요. 예) 010-0000-0000';
    }
    return errs;
  }

  function showErrors(errs) {
    clearErrors();
    var firstField = null;
    Object.keys(errs).forEach(function (k) {
      var el = form.querySelector('[data-err="' + k + '"]');
      if (!el) return;
      el.textContent = errs[k];
      el.hidden = false;
      var f = el.closest('.field');
      if (f) {
        f.classList.add('has-error');
        if (!firstField) firstField = f;
      }
    });
    if (firstField) {
      var hiddenDetails = firstField.closest('details');
      if (hiddenDetails && !hiddenDetails.open) hiddenDetails.open = true;
      scrollInsideSheet(firstField);
      var focusable = firstField.querySelector('input:not([type="radio"]):not([type="checkbox"]):not([type="file"]), textarea');
      if (focusable) focusable.focus({ preventScroll: true });
    }
  }

  function submitForm() {
    var errs = validateForm();
    if (Object.keys(errs).length) {
      showErrors(errs);
      toast('필수 항목을 확인해 주세요');
      return;
    }
    var trade = selectedTrade();
    var isWanted = trade === 'wanted';
    var priceRaw = $('#fPrice').value.replace(/[^0-9]/g, '');
    var buyRaw = $('#fBuyPrice').value.replace(/[^0-9]/g, '');
    var data = {
      equipment: selectedEquipment(),
      size: selectedSize(),
      drugName: $('#fDrugName').value.trim(),
      ingredient: $('#fIngredient').value.trim(),
      code: $('#fCode').value.trim(),
      condition: isWanted ? '' : (radioVal('condition') || '상'),
      cleaning: isWanted ? '' : (radioVal('cleaning') || '세척 완료'),
      purpose: isWanted ? '' : (radioVal('purpose') || 'unknown'),
      compat: isWanted ? '' : (radioVal('compat') || '미확인'),
      dimW: (isWanted || !$('#fDimW').value.trim()) ? null : Number($('#fDimW').value.replace(/[^0-9]/g, '')),
      dimD: (isWanted || !$('#fDimD').value.trim()) ? null : Number($('#fDimD').value.replace(/[^0-9]/g, '')),
      dimH: (isWanted || !$('#fDimH').value.trim()) ? null : Number($('#fDimH').value.replace(/[^0-9]/g, '')),
      tradeType: trade,
      price: trade === 'sell' ? Number(priceRaw) : (isWanted && buyRaw ? Number(buyRaw) : null),
      wantDrug: trade === 'swap' ? $('#fWantDrug').value.trim() : '',
      region: $('#fRegion').value.trim(),
      shipping: $('#fShipping').checked,
      photos: ui.formPhotos.slice(),
      contactType: selectedContactType(),
      contactValue: $('#fContact').value.trim(),
      memo: $('#fMemo').value.trim()
    };

    var editingId = ui.editingId;
    if (REMOTE) { submitFormRemote(data, editingId); return; }
    var saved;
    if (editingId) {
      var existing = state.listings.find(function (x) { return x.id === editingId; });
      if (!existing) { closeSheet(); return; }
      Object.assign(existing, data);
      saved = existing;
    } else {
      saved = Object.assign({
        id: 'my-' + Date.now().toString(36),
        mine: true,
        status: 'active',
        createdAt: new Date().toISOString()
      }, data);
      state.listings.unshift(saved);
    }

    if (!saveState()) {
      if (!editingId) {
        var idx = state.listings.indexOf(saved);
        if (idx !== -1) state.listings.splice(idx, 1);
      }
      toast('사진 용량이 커서 저장하지 못했어요. 사진을 줄이거나 빼고 다시 시도해 주세요.');
      return;
    }

    closeSheet();
    if (editingId) {
      toast('수정해서 저장했어요');
    } else {
      var found = matchesForListing(saved.id).length;
      var wanted = saved.tradeType === 'wanted';
      toast(found
        ? (wanted ? '찾는 약을 올렸어요! 잘 맞는 매물이 ' + found + '건 있어요' : '카세트를 올렸어요! 잘 맞는 구해요 글이 ' + found + '건 있어요')
        : (wanted ? '찾는 약을 올렸어요' : '카세트를 올렸어요'));
      resetFilters(true);
      ui.equip = 'all';
      ui.view = 'list';
    }
    renderAll();
    window.scrollTo(0, 0);
  }

  /* ---------- 사진 처리 ---------- */
  function processPhoto(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type)) { reject(new Error('type')); return; }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('read')); };
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var max = 900;
          var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          if (w > max || h > max) {
            var r = Math.min(max / w, max / h);
            w = Math.max(1, Math.round(w * r));
            h = Math.max(1, Math.round(h * r));
          }
          var c = document.createElement('canvas');
          c.width = w; c.height = h;
          var ctx = c.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          try {
            resolve(c.toDataURL('image/jpeg', 0.72));
          } catch (e) { reject(e); }
        };
        img.onerror = function () { reject(new Error('image')); };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ---------- 토스트 / 확인 대화상자 ---------- */
  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  var confirmCb = null;
  function openConfirm(opts) {
    $('#dialogTitle').textContent = opts.title;
    $('#dialogDesc').textContent = opts.desc;
    $('#dialogOk').textContent = opts.okText || '확인';
    $('#dialogOk').className = 'btn ' + (opts.danger === false ? 'btn-primary' : 'btn-danger');
    confirmCb = opts.onOk || null;
    $('#dialogBackdrop').hidden = false;
    $('#dialogCancel').focus();
  }
  function closeConfirm() {
    $('#dialogBackdrop').hidden = true;
    confirmCb = null;
  }

  /* ---------- 요청 · 승인 동작들 ---------- */
  function startRequest(key) {
    ui.reqOpenKey = key;
    rerenderActiveSheet();
    var ta = findMemoInput(key);
    if (ta) {
      scrollInsideSheet(ta);
      ta.focus({ preventScroll: true });
    }
  }

  function submitRequest(key) {
    var memoEl = findMemoInput(key);
    var memo = memoEl ? memoEl.value.trim().slice(0, 160) : '';
    if (REMOTE) {
      var existing = state.requests[key];
      // 거절 뒤 다시 요청이면 기존 요청을 지우고 새 요청(pending)으로 올립니다
      DB.submitRequest(key.slice(8), memo, existing && existing.id).then(function () {
        ui.reqOpenKey = null;
        return refreshRemote();
      }).then(function () {
        renderAll();
        rerenderActiveSheet();
        toast('요청을 보냈어요. 작성자가 승인하면 연락처가 열려요.');
        scrollPendingIntoView();
      }).catch(function (e) { toast(remoteErr(e)); });
      return;
    }
    state.requests[key] = { memo: memo, at: new Date().toISOString(), status: 'pending' };
    saveState();
    ui.reqOpenKey = null;
    renderAll();
    rerenderActiveSheet();
    toast('요청을 접수했어요. 작성자가 승인하면 연락처가 열려요.');
    scrollPendingIntoView();
  }

  function retryRequest(key) {
    if (!REMOTE) {
      delete state.requests[key];
      saveState();
    }
    ui.reqOpenKey = key;
    renderAll();
    rerenderActiveSheet();
    var ta = findMemoInput(key);
    if (ta) ta.focus({ preventScroll: true });
  }

  function findInboxRequest(key) {
    if (key.indexOf('req:') === 0) {
      var rid = key.slice(4);
      return state.inboxRequests.find(function (x) { return x.id === rid; }) || null;
    }
    return state.requests[key] || null;
  }

  function changeRequestStatusRemote(key, status, okMsg) {
    var r = findInboxRequest(key);
    if (!r || !r.id) return;
    DB.setRequestStatus(r.id, status).then(function () {
      return refreshRemote();
    }).then(function () {
      rerenderActiveSheet();
      toast(okMsg);
    }).catch(function (e) { toast(remoteErr(e)); });
  }

  function approveRequest(key) {
    if (REMOTE) { changeRequestStatusRemote(key, 'approved', '연락처 공개를 승인했어요. 요청자에게 연락처가 열렸어요.'); return; }
    var r = state.requests[key];
    if (!r) return;
    r.status = 'approved';
    r.approvedAt = new Date().toISOString();
    saveState();
    renderAll();
    rerenderActiveSheet();
    toast('연락처 공개를 승인했어요. 요청자에게 연락처가 열렸어요.');
  }

  function rejectRequest(key) {
    if (REMOTE) { changeRequestStatusRemote(key, 'rejected', '요청을 거절했어요. 연락처는 열리지 않아요.'); return; }
    var r = state.requests[key];
    if (!r) return;
    r.status = 'rejected';
    r.rejectedAt = new Date().toISOString();
    saveState();
    renderAll();
    rerenderActiveSheet();
    toast('요청을 거절했어요. 연락처는 열리지 않아요.');
  }

  function revokeRequest(key) {
    if (REMOTE) { changeRequestStatusRemote(key, 'pending', '승인을 취소했어요. 요청자는 다시 승인 대기가 돼요.'); return; }
    var r = state.requests[key];
    if (!r) return;
    r.status = 'pending';
    delete r.approvedAt;
    saveState();
    renderAll();
    rerenderActiveSheet();
    toast('승인을 취소했어요. 요청자는 다시 승인 대기가 돼요.');
  }

  function openInbox(key) {
    closeSheet();
    ui.inboxFocus = key;
    setView('inbox');
    renderInbox();
    setTimeout(function () {
      var card = $('.inbox-card.is-focus');
      if (card) card.scrollIntoView({ block: 'center' });
    }, 60);
  }

  function viewTargetAsRequester(key) {
    var t = targetOf(key);
    if (!t.item) return;
    ui.inboxFocus = null;
    closeSheet();
    openDetail(t.item.id);
  }

  /* ---------- 카세트 관리 ---------- */
  function setStatus(id, status) {
    var l = state.listings.find(function (x) { return x.id === id; });
    if (!l || !STATUS_LABEL[status]) return;
    if (REMOTE) {
      DB.setListingStatus(id, status).then(function () {
        return refreshRemote();
      }).then(function () {
        if (ui.sheet === 'detail' && ui.detailId === id) renderDetail();
        toast('거래 상태를 "' + statusLabel(status) + '"(으)로 바꿨어요');
      }).catch(function (e) { toast(remoteErr(e)); });
      return;
    }
    l.status = status;
    saveState();
    renderAll();
    if (ui.sheet === 'detail' && ui.detailId === id) renderDetail();
    toast('거래 상태를 "' + statusLabel(status) + '"(으)로 바꿨어요');
  }

  function toggleDone(id) {
    var l = state.listings.find(function (x) { return x.id === id; });
    if (!l) return;
    if (REMOTE) {
      var nextStatus = l.status === 'done' ? 'active' : 'done';
      DB.setListingStatus(id, nextStatus).then(function () {
        return refreshRemote();
      }).then(function () {
        rerenderActiveSheet();
        toast(nextStatus === 'done' ? '거래완료로 표시했어요' : '다시 거래 중으로 바꿨어요');
      }).catch(function (e) { toast(remoteErr(e)); });
      return;
    }
    l.status = l.status === 'done' ? 'active' : 'done';
    saveState();
    renderAll();
    rerenderActiveSheet();
    toast(l.status === 'done' ? '거래완료로 표시했어요' : '다시 거래 중으로 바꿨어요');
  }

  /* ---------- 신고 / 운영자 문의 ---------- */
  function renderReportSheet() {
    var l = state.listings.find(function (x) { return x.id === ui.reportId; });
    if (!l) { closeSheet(); return; }
    var isAsk = ui.reportMode === 'ask';
    $('#reportHeading').textContent = isAsk ? '운영자 문의' : '허위·불일치 신고';
    var reasons = isAsk
      ? ['서비스 이용 문의', '등록·수정 문제', '기타 문의']
      : ['허위·과장 정보', '사진·규격 불일치', '의약품 거래·동봉 의심', '기타 신고'];
    var reasonHtml = reasons.map(function (r, i) {
      return '<label class="report-reason"><input type="radio" name="reportReason" value="' + escAttr(r) + '"' + (i === 0 ? ' checked' : '') + '><span>' + esc(r) + '</span></label>';
    }).join('');
    $('#reportBody').innerHTML =
      '<div class="request-form report-form">' +
      '<div class="rf-title"><svg aria-hidden="true"><use href="#i-chat"/></svg>' + (isAsk ? '운영자에게 문의하기' : '허위·불일치 신고하기') + '</div>' +
      '<p class="rf-sub">대상: <b>' + esc(l.drugName) + '</b> · ' + equipLabel(l.equipment) + ' ' + esc(sizeLabel(l.size)) + ' · ' + esc(l.region) + '</p>' +
      '<div class="report-reasons" role="radiogroup" aria-label="사유 선택">' + reasonHtml + '</div>' +
      '<label for="reportMemo">' + (isAsk ? '문의 내용 (선택)' : '신고 내용 (선택)') + '</label>' +
      '<textarea id="reportMemo" maxlength="200" placeholder="' + (isAsk ? '예) 상태 변경이 저장되지 않아요.' : '예) 라벨에 적힌 규격과 설명이 달라요.') + '"></textarea>' +
      '<div class="rf-actions">' +
      '<button type="button" class="btn btn-ghost" data-action="close-sheet">취소</button>' +
      '<button type="button" class="btn btn-primary" data-action="submit-report" data-id="' + escAttr(l.id) + '">' + (isAsk ? '문의 접수' : '신고 접수') + '</button>' +
      '</div>' +
      '<p class="rf-note">' + (REMOTE ? '접수한 내용은 운영자만 확인해요. 다른 사람에게는 보이지 않아요.' : '지금은 베타 데모라 실제로 전송되지 않고, 이 기기에만 기록돼요. 정식 오픈 때 운영자에게 전달되도록 준비 중이에요.') + '</p>' +
      '</div>';
  }

  function submitReport(id) {
    var l = state.listings.find(function (x) { return x.id === id; });
    if (!l) { closeSheet(); return; }
    var checked = document.querySelector('#reportBody input[name="reportReason"]:checked');
    var reason = checked ? checked.value : '기타';
    var memoEl = $('#reportMemo');
    var memo = memoEl ? memoEl.value.trim().slice(0, 200) : '';
    var isAsk = ui.reportMode === 'ask';
    if (REMOTE) {
      DB.createReport({ listing_id: id, kind: ui.reportMode || 'report', reason: reason, memo: memo }).then(function () {
        closeSheet();
        openDetail(id);
        toast(isAsk ? '운영자 문의를 접수했어요' : '신고를 접수했어요');
      }).catch(function (e) { toast(remoteErr(e)); });
      return;
    }
    if (!Array.isArray(state.reports)) state.reports = [];
    state.reports.push({ id: 'r-' + Date.now().toString(36), listingId: id, mode: ui.reportMode || 'report', reason: reason, memo: memo, at: new Date().toISOString() });
    saveState();
    closeSheet();
    openDetail(id);
    toast(isAsk ? '운영자 문의를 접수했어요 (베타 데모 · 실제 전송 전)' : '신고를 접수했어요 (베타 데모 · 실제 전송 전)');
  }

  function deleteListing(id) {
    var l = state.listings.find(function (x) { return x.id === id; });
    if (!l) return;
    openConfirm({
      title: '이 카세트를 삭제할까요?',
      desc: '"' + l.drugName + '" (' + equipShort(l.equipment) + ' ' + sizeLabel(l.size) + ') 카세트를 목록에서 지워요. 되돌릴 수 없어요.',
      okText: '삭제하기',
      danger: true,
      onOk: function () {
        if (REMOTE) {
          DB.deleteListing(id, l.photoPaths || []).then(function () {
            return refreshRemote();
          }).then(function () {
            if (ui.sheet === 'detail' && ui.detailId === id) closeSheet();
            renderAll();
            toast('삭제했어요');
          }).catch(function (e) { toast(remoteErr(e)); });
          return;
        }
        state.listings = state.listings.filter(function (x) { return x.id !== id; });
        delete state.requests['listing:' + id];
        saveState();
        if (ui.sheet === 'detail' && ui.detailId === id) closeSheet();
        renderAll();
        toast('삭제했어요');
      }
    });
  }

  function requestReset() {
    openConfirm({
      title: '예시 데이터를 처음 상태로 되돌릴까요?',
      desc: '내가 올린 카세트, 수정한 내용, 요청·승인 기록이 모두 사라지고 처음 예시 데이터 13건으로 돌아가요.',
      okText: '되돌리기',
      danger: true,
      onOk: function () {
        state = freshState();
        saveState();
        ui.equip = 'all'; ui.trade = 'all'; ui.size = 'all'; ui.ship = false; ui.direct = false; ui.mine = false; ui.query = '';
        ui.inboxFocus = null;
        $('#searchInput').value = '';
        closeSheet();
        renderAll();
        toast('예시 데이터를 처음 상태로 되돌렸어요');
      }
    });
  }

  function resetFilters(silent) {
    ui.trade = 'all';
    ui.size = 'all';
    ui.ship = false;
    ui.direct = false;
    ui.mine = false;
    ui.query = '';
    $('#searchInput').value = '';
    if (!silent) renderAll();
  }

  function copyContact(key) {
    var t = targetOf(key);
    if (!t.item) return;
    var text = t.item.contactValue;
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast('복사했어요'); }
      catch (e) { toast('복사하지 못했어요. 길게 눌러 복사해 주세요'); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('복사했어요'); }, fallback);
    } else {
      fallback();
    }
  }

  /* ---------- 베타 인증 ---------- */
  function renderBetaSheet() {
    var verified = !!(state.beta && state.beta.verified);
    var body = $('#betaBody');
    var account = '';
    if (REMOTE) {
      var u = DB.getUser();
      account = '<div class="cassette-auth-account">' + esc(DB.groupName) + ' 그룹 · 로그인됨' +
        '<b>' + esc((u && u.email) || '이메일 정보 없음') + '</b>' +
        '<span>초대 인증: ' + (verified ? '완료' : '아직 안 함') + '</span></div>' +
        '<button type="button" class="btn btn-ghost btn-block" data-action="sign-out" style="margin-bottom:12px">로그아웃</button>';
    }
    if (verified) {
      body.innerHTML = account + '<div class="beta-done">' +
        '<span class="beta-done-icon"><svg aria-hidden="true"><use href="#i-check"/></svg></span>' +
        '<strong>베타 인증이 완료됐어요</strong>' +
        '<p>' + (REMOTE ? esc(DB.groupName) + ' 그룹 베타 회원이에요. 다른 기기에서도 같은 이메일로 로그인하면 이어져요.' : '대구 남구약사회 회원용 베타로 둘러보고 있어요. 인증한 기기에서는 다음에도 인증된 상태로 보여요.') + '</p>' +
        '<button type="button" class="btn btn-primary btn-block" data-action="close-sheet">둘러보기</button>' +
        '</div>';
      return;
    }
    body.innerHTML = account +
      '<div class="beta-intro">' +
      '<span class="beta-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3l7 3v5.5c0 4.2-2.9 7.4-7 9.5-4.1-2.1-7-5.3-7-9.5V6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="m9 12 2.2 2.2L15.5 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' +
      '<div><strong>대구 남구약사회 회원 초대 코드</strong>' +
      '<p>초대받은 멤버에게 받은 6자리 코드를 적어 주세요. 인증하지 않아도 미리보기는 바로 볼 수 있어요.</p></div>' +
      '</div>' +
      '<form id="betaForm" class="beta-form" novalidate>' +
      '<label class="field-label" for="betaCode">초대 코드</label>' +
      '<input id="betaCode" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="6" placeholder="예) NAMGU" aria-describedby="betaError">' +
      '<p class="field-error" id="betaError" hidden></p>' +
      '<button type="submit" class="btn btn-primary btn-block">인증하기</button>' +
      '</form>' +
      '<button type="button" class="btn btn-ghost btn-block beta-skip" data-action="close-sheet">미리보기 건너뛰기</button>' +
      '<p class="beta-demo-note">' + (REMOTE ? '초대 코드는 운영자에게 받아 적어 주세요. (대소문자 구분 없음)' : '예시 코드는 <b>NAMGU</b> 또는 <b>261226</b>예요. (대소문자 구분 없음)') + '</p>';
  }

  function submitBeta() {
    var input = $('#betaCode');
    var err = $('#betaError');
    var code = (input && input.value ? input.value : '').trim().toUpperCase();
    if (REMOTE) {
      if (!code) {
        if (err) { err.textContent = '초대 코드를 입력해 주세요.'; err.hidden = false; }
        if (input) input.focus();
        return;
      }
      if (err) err.hidden = true;
      DB.verifyInviteCode(code).then(function (ok) {
        if (ok) {
          return refreshRemote().then(function () {
            renderBetaBadge();
            renderBetaSheet();
            toast('베타 인증이 완료됐어요');
          });
        }
        if (err) { err.textContent = '코드가 맞지 않아요. 초대 코드를 다시 확인해 주세요.'; err.hidden = false; }
        if (input) input.focus();
      }).catch(function (e) { toast(remoteErr(e)); });
      return;
    }
    if (SEED.betaCodes.indexOf(code) !== -1) {
      state.beta = { verified: true, code: code, at: new Date().toISOString() };
      saveState();
      renderBetaBadge();
      renderBetaSheet();
      toast('베타 인증이 완료됐어요');
    } else {
      if (err) {
        err.textContent = code ? '코드가 맞지 않아요. 예시 코드를 확인해 주세요.' : '초대 코드를 입력해 주세요.';
        err.hidden = false;
      }
      if (input) input.focus();
    }
  }

  /* ---------- 동작 처리 ---------- */
  function handleAction(el) {
    var a = el.dataset.action;
    var id = el.dataset.id;
    var key = el.dataset.key;
    switch (a) {
      case 'open-detail': openDetail(id); break;
      case 'open-new': closeSheet(); openForm(null); break;
      case 'close-sheet': closeSheet(); break;
      case 'edit-listing': closeSheet(); openForm(id); break;
      case 'toggle-done': toggleDone(id); break;
      case 'delete-listing': deleteListing(id); break;
      case 'reset-filters': resetFilters(); break;
      case 'set-status': setStatus(id, el.dataset.status); break;
      case 'open-size-guide': ui.guideReturn = (ui.sheet === 'form') ? 'form' : null; openSheet('guide'); break;
      case 'open-report': ui.reportId = id; ui.reportMode = el.dataset.mode || 'report'; renderReportSheet(); openSheet('report'); break;
      case 'submit-report': submitReport(id); break;
      case 'reset-demo': requestReset(); break;
      case 'start-request': startRequest(key); break;
      case 'cancel-request': ui.reqOpenKey = null; rerenderActiveSheet(); break;
      case 'submit-request': submitRequest(key); break;
      case 'retry-request': retryRequest(key); break;
      case 'copy-contact': copyContact(key); break;
      case 'open-want-request': openWantRequest(el.dataset.want, el.dataset.mine); break;
      case 'open-inbox': openInbox(key); break;
      case 'approve-request': approveRequest(key); break;
      case 'reject-request': rejectRequest(key); break;
      case 'revoke-request': revokeRequest(key); break;
      case 'view-target': viewTargetAsRequester(key); break;
      case 'go-list': setView('list'); break;
      case 'go-inbox': setView('inbox'); break;
      case 'open-beta': renderBetaSheet(); openSheet('beta'); break;
      case 'sign-out':
        if (REMOTE && DB) {
          DB.signOut().then(function () {
            applyRemoteData(null);
            renderAll();
            DB.showLoginGate({});
          });
        }
        break;
      case 'pick-photo': ui.detailPhotoIdx = Number(el.dataset.idx) || 0; renderDetail(); break;
      case 'remove-form-photo':
        ui.formPhotos.splice(Number(el.dataset.idx), 1);
        renderPhotoGrid();
        break;
      default: break;
    }
  }

  /* ---------- 약품명 자동완성 (심평원 공개 의약품 마스터 약품명 목록) ----------
     - 입력창에 포커스하거나 글자를 입력할 때 data/drug_names.json 을 한 번만 지연 로딩합니다.
     - 앞부분 일치 → 부분 일치 순으로 최대 20개, 목록은 숫자 자연 정렬(10 → 20 → 40 → 80)입니다.
     - 목록에 없는 약품명이나 '협의' 같은 자유 입력도 그대로 저장됩니다. (값을 강제로 바꾸지 않음) */
  var DRUG_AC_MAX = 20;
  var drugIndex = null;        // [{ n: 원문, k: 공백 제거 소문자 }]
  var drugNamesPromise = null;
  var drugNamesFailed = false;
  var drugAc = { listEl: null, input: null, items: [], active: -1, suppress: false, lastPickAt: 0 };

  function drugNamesSrc() {
    var meta = document.querySelector('meta[name="drug-names-src"]');
    return (meta && meta.getAttribute('content')) || './data/drug_names.json';
  }

  /* 성분명 · 보험코드(9자리) — data/drug_meta.json (drug_names.json 과 같은 순서)
     { v: 1, count, ingredients: [성분 표], ing_idx: [성분 인덱스], codes: [보험코드 9자리] } */
  var drugMetaIndex = null;    // [{ ing, code }] — drugIndex 와 같은 인덱스
  var drugIndexByName = null;  // 약품명 → 인덱스
  var drugMetaPromise = null;
  var drugMetaFailed = false;
  var formAuto = { ing: false, code: false };   // 지금 입력칸 값이 자동으로 채운 것인지

  function drugMetaSrc() {
    var meta = document.querySelector('meta[name="drug-meta-src"]');
    if (meta && meta.getAttribute('content')) return meta.getAttribute('content');
    return drugNamesSrc().replace(/drug_names\.json(\?.*)?$/, 'drug_meta.json');
  }

  function loadDrugMeta() {
    if (drugMetaIndex) return Promise.resolve(drugMetaIndex);
    if (drugMetaPromise) return drugMetaPromise;
    if (location.protocol === 'file:') { drugMetaFailed = true; return Promise.resolve(null); }
    drugMetaPromise = fetch(drugMetaSrc(), { cache: 'force-cache' })
      .then(function (res) {
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : '?'));
        return res.json();
      })
      .then(function (m) {
        if (!m || m.v !== 1 || !Array.isArray(m.ingredients) || !Array.isArray(m.ing_idx) || !Array.isArray(m.codes)) {
          throw new Error('bad drug meta');
        }
        if (!drugIndex || m.codes.length !== drugIndex.length || m.ing_idx.length !== drugIndex.length) {
          throw new Error('drug meta length mismatch');
        }
        var list = [];
        for (var i = 0; i < m.codes.length; i++) {
          list.push({ ing: String(m.ingredients[m.ing_idx[i]] || ''), code: String(m.codes[i] || '') });
        }
        drugMetaIndex = list;
        drugMetaFailed = false;
        return drugMetaIndex;
      })
      .catch(function () {
        drugMetaFailed = true;
        drugMetaPromise = null;
        return null;
      });
    return drugMetaPromise;
  }

  function updateAutoFillMark() {
    var on = !!(formAuto.ing || formAuto.code);
    var badge = $('#autoFillBadge');
    if (badge) badge.hidden = !on;
  }

  function resetAutoFill() {
    formAuto.ing = false;
    formAuto.code = false;
    updateAutoFillMark();
  }

  // 약품명을 목록에서 고르면 성분·보험코드를 채웁니다 (원하는 교환 약품명 칸에서는 부르지 않음)
  function applyDrugMeta(name) {
    var input = $('#fDrugName');
    if (!input || input.value !== name) return;
    if (!drugMetaIndex) {
      if (drugMetaFailed) return;
      loadDrugMeta().then(function () {
        if ($('#fDrugName') && $('#fDrugName').value === name) applyDrugMeta(name);
      });
      return;
    }
    var i = drugIndexByName ? drugIndexByName[name] : -1;
    if (i === undefined || i < 0 || !drugMetaIndex[i]) return;
    var pair = drugMetaIndex[i];
    var ingEl = $('#fIngredient');
    var codeEl = $('#fCode');
    if (!ingEl || !codeEl) return;
    if (pair.ing) {
      ingEl.value = pair.ing;
      formAuto.ing = true;
    } else if (formAuto.ing || !ingEl.value.trim()) {
      ingEl.value = '';          // 새 약품에 성분 정보가 없으면 이전 자동 값·빈 값은 비워 둡니다
      formAuto.ing = false;
    }
    if (pair.code) {
      codeEl.value = pair.code;
      formAuto.code = true;
    } else if (formAuto.code || !codeEl.value.trim()) {
      codeEl.value = '';
      formAuto.code = false;
    }
    updateAutoFillMark();
  }

  function acNorm(s) { return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ''); }

  function loadDrugNames() {
    if (drugIndex) return Promise.resolve(drugIndex);
    if (drugNamesPromise) return drugNamesPromise;
    if (location.protocol === 'file:') {
      // 파일로 바로 열면 브라우저가 JSON 읽기를 막으므로 시도하지 않습니다 (직접 입력은 그대로 가능)
      drugNamesFailed = true;
      return Promise.resolve(null);
    }
    drugNamesPromise = fetch(drugNamesSrc(), { cache: 'force-cache' })
      .then(function (res) {
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : '?'));
        return res.json();
      })
      .then(function (arr) {
        var names = (Array.isArray(arr) ? arr : []).filter(function (n) { return typeof n === 'string' && n; });
        drugIndex = names.map(function (n) { return { n: n, k: acNorm(n) }; });
        drugIndexByName = {};
        for (var di = 0; di < names.length; di++) drugIndexByName[names[di]] = di;
        drugNamesFailed = false;
        loadDrugMeta();            // 성분·보험코드는 뒤따라 조용히 불러 둡니다
        return drugIndex;
      })
      .catch(function () {
        drugNamesFailed = true;
        drugNamesPromise = null;
        return null;
      });
    return drugNamesPromise;
  }

  function drugSearch(q) {
    var key = acNorm(q);
    if (!key || !drugIndex) return [];
    var pre = [], mid = [];
    for (var i = 0; i < drugIndex.length; i++) {
      if (pre.length >= DRUG_AC_MAX && mid.length >= DRUG_AC_MAX) break;
      var it = drugIndex[i];
      var at = it.k.indexOf(key);
      if (at === 0) { if (pre.length < DRUG_AC_MAX) pre.push(it.n); }
      else if (at > 0) { if (mid.length < DRUG_AC_MAX) mid.push(it.n); }
    }
    return pre.concat(mid).slice(0, DRUG_AC_MAX);
  }

  function acHighlight(name, key) {
    var lower = name.toLowerCase();
    var at = lower.indexOf(key);
    if (at !== -1) {
      return esc(name.slice(0, at)) + '<b>' + esc(name.slice(at, at + key.length)) + '</b>' + esc(name.slice(at + key.length));
    }
    // 원문에 공백이 있어 '공백 빼고' 일치한 경우: 정규화 위치를 원문 위치로 되돌립니다
    var map = [], normed = '';
    for (var i = 0; i < name.length; i++) {
      var ch = name.charAt(i);
      if (/\s/.test(ch)) continue;
      normed += ch.toLowerCase();
      map.push(i);
    }
    var p = normed.indexOf(key);
    if (p === -1) return esc(name);
    var s = map[p], e = map[p + key.length - 1] + 1;
    return esc(name.slice(0, s)) + '<b>' + esc(name.slice(s, e)) + '</b>' + esc(name.slice(e));
  }

  function acEnsureList() {
    if (drugAc.listEl) return drugAc.listEl;
    var ul = document.createElement('ul');
    ul.id = 'drugAcList';
    ul.className = 'ac-list';
    ul.setAttribute('role', 'listbox');
    ul.setAttribute('aria-label', '약품명 추천 목록');
    ul.hidden = true;
    document.body.appendChild(ul);
    // 손가락으로 눌러도 입력창 포커스(키보드)가 풀리지 않게 pointerdown에서 바로 고릅니다
    ul.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      var li = e.target && e.target.closest ? e.target.closest('.ac-item') : null;
      if (!li || li.getAttribute('data-pick') !== '1') return;
      e.preventDefault();
      acPick(li.getAttribute('data-value') || '');
    });
    drugAc.listEl = ul;
    return ul;
  }

  function acClose() {
    if (drugAc.listEl) drugAc.listEl.hidden = true;
    drugAc.items = [];
    drugAc.active = -1;
    if (drugAc.input) drugAc.input.setAttribute('aria-expanded', 'false');
  }

  function acPosition() {
    var ul = drugAc.listEl, input = drugAc.input;
    if (!ul || ul.hidden || !input) return;
    var r = input.getBoundingClientRect();
    var vh = window.innerHeight || document.documentElement.clientHeight;
    var vw = window.innerWidth || document.documentElement.clientWidth;
    if (!r.width || !r.height || r.bottom < 0 || r.top > vh || input.closest('[hidden]')) { acClose(); return; }
    var gap = 6, edge = 8;
    var width = Math.min(r.width, vw - edge * 2);
    var left = Math.min(Math.max(r.left, edge), Math.max(edge, vw - edge - width));
    var below = vh - r.bottom - gap - edge;
    var above = r.top - gap - edge;
    var openUp = below < 200 && above > below;
    var room = openUp ? above : below;
    var maxH = Math.min(380, Math.max(140, room));
    ul.style.width = width + 'px';
    ul.style.left = left + 'px';
    ul.style.maxHeight = maxH + 'px';
    if (openUp) {
      ul.style.top = 'auto';
      ul.style.bottom = Math.max(edge, vh - r.top + gap) + 'px';
    } else {
      ul.style.bottom = 'auto';
      ul.style.top = Math.max(edge, r.bottom + gap) + 'px';
    }
  }

  function acRenderNote(text) {
    var ul = acEnsureList();
    var input = drugAc.input;
    drugAc.items = [];
    drugAc.active = -1;
    ul.innerHTML = '<li class="ac-item is-note">' + esc(text) + '</li>';
    ul.hidden = false;
    if (input) input.setAttribute('aria-expanded', 'true');
    acPosition();
  }

  function acRender() {
    var input = drugAc.input;
    if (!input) return;
    var q = input.value.trim();
    if (drugAc.suppress || !q || input.closest('[hidden]')) { acClose(); return; }
    if (!drugIndex) {
      if (drugNamesFailed) {
        acRenderNote(location.protocol === 'file:'
          ? '약품 자동완성은 웹 주소로 열었을 때 사용할 수 있어요. 직접 입력해 주세요.'
          : '약품 목록을 불러오지 못했어요. 직접 입력해 주세요.');
        return;
      }
      acRenderNote('약품 목록을 불러오는 중…');
      loadDrugNames().then(function () {
        if (drugAc.input === input && document.activeElement === input && input.value.trim()) acRender();
      });
      return;
    }
    var hits = drugSearch(q);
    if (!hits.length) {
      acRenderNote('일치하는 약품명이 없어요. 그대로 입력해도 저장돼요.');
      return;
    }
    var key = acNorm(q);
    var ul = acEnsureList();
    drugAc.items = hits;
    drugAc.active = -1;
    ul.innerHTML = hits.map(function (name) {
      return '<li class="ac-item" role="option" aria-selected="false" data-pick="1" data-value="' + escAttr(name) + '">' + acHighlight(name, key) + '</li>';
    }).join('');
    ul.scrollTop = 0;
    ul.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    acPosition();
  }

  function acSetActive(idx) {
    var ul = drugAc.listEl;
    if (!ul || ul.hidden) return;
    var nodes = ul.querySelectorAll('.ac-item[data-pick="1"]');
    if (!nodes.length) return;
    var n = nodes.length;
    drugAc.active = ((idx % n) + n) % n;
    for (var i = 0; i < n; i++) {
      var on = i === drugAc.active;
      nodes[i].classList.toggle('is-active', on);
      nodes[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    if (nodes[drugAc.active].scrollIntoView) nodes[drugAc.active].scrollIntoView({ block: 'nearest' });
  }

  function acPick(value) {
    var input = drugAc.input;
    if (!input || !value) return;
    drugAc.lastPickAt = Date.now();
    drugAc.suppress = true;
    input.value = value;
    try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (err) { /* 무시 */ }
    drugAc.suppress = false;
    acClose();
    // 내 카세트의 약품명을 고른 경우에만 성분·보험코드를 자동으로 채웁니다
    if (input.id === 'fDrugName') applyDrugMeta(value);
  }

  function acOnFocus(input) {
    drugAc.input = input;
    // 데이터만 미리 불러오고, 목록은 글자가 있을 때만 보여 줍니다
    if (!drugIndex && !drugNamesFailed) {
      loadDrugNames().then(function () {
        if (drugAc.input === input && document.activeElement === input && input.value.trim()) acRender();
      });
    } else if (input.value.trim()) {
      acRender();
    }
  }

  function acOnInput(input) {
    if (drugAc.suppress) return;
    drugAc.input = input;
    acRender();
  }

  function acOnKeydown(input, e) {
    if (drugAc.input !== input || e.isComposing) return;
    var open = drugAc.listEl && !drugAc.listEl.hidden;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (open && drugAc.items.length) acSetActive(drugAc.active + 1);
      else if (!open) acRender();
    } else if (e.key === 'ArrowUp') {
      if (open && drugAc.items.length) { e.preventDefault(); acSetActive(drugAc.active - 1); }
    } else if (e.key === 'Enter') {
      if (open && drugAc.active >= 0 && drugAc.items[drugAc.active]) {
        e.preventDefault();
        acPick(drugAc.items[drugAc.active]);
      }
    } else if (e.key === 'Escape') {
      if (open) { e.preventDefault(); e.stopPropagation(); acClose(); }
    }
  }

  function initDrugAutocomplete() {
    $all('input[data-drug-ac]', form).forEach(function (input) {
      input.setAttribute('role', 'combobox');
      input.setAttribute('aria-autocomplete', 'list');
      input.setAttribute('aria-expanded', 'false');
      input.addEventListener('focus', function () { acOnFocus(input); });
      input.addEventListener('input', function () { acOnInput(input); });
      input.addEventListener('click', function () {
        if (drugAc.input === input && drugAc.listEl && drugAc.listEl.hidden && input.value.trim() && Date.now() - drugAc.lastPickAt > 400) acRender();
      });
      input.addEventListener('keydown', function (e) { acOnKeydown(input, e); });
      input.addEventListener('blur', function () {
        window.setTimeout(function () {
          if (document.activeElement === input) return;
          if (drugAc.input === input) acClose();
        }, 140);
      });
    });
    document.addEventListener('pointerdown', function (e) {
      if (!drugAc.listEl || drugAc.listEl.hidden) return;
      if (e.target === drugAc.input || drugAc.listEl.contains(e.target)) return;
      acClose();
    }, true);
    var reposition = function (e) {
      if (drugAc.listEl && !drugAc.listEl.hidden) {
        if (e && e.target === drugAc.listEl) return; // 목록 안 스크롤은 다시 계산하지 않음
        acPosition();
      }
    };
    window.addEventListener('scroll', reposition, true);
    window.addEventListener('resize', reposition);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', reposition);
      window.visualViewport.addEventListener('scroll', reposition);
    }
    form.addEventListener('change', function () { reposition(); });
  }

  /* ---------- 이벤트 연결 ---------- */
  document.addEventListener('click', function (e) {
    var actionEl = e.target.closest('[data-action]');
    if (actionEl) {
      e.preventDefault();
      handleAction(actionEl);
      return;
    }
    var viewTab = e.target.closest('.view-tab');
    if (viewTab) {
      setView(viewTab.dataset.view);
      return;
    }
    var equipTab = e.target.closest('.equip-tab');
    if (equipTab) {
      ui.equip = equipTab.dataset.equip;
      renderAll();
      return;
    }
    var tradeChip = e.target.closest('#tradeChips .chip');
    if (tradeChip) {
      ui.trade = tradeChip.dataset.trade;
      renderAll();
      return;
    }
    var sizeChip = e.target.closest('#sizeChips .chip');
    if (sizeChip) {
      ui.size = sizeChip.dataset.size;
      renderAll();
      return;
    }
    if (e.target.closest('#shipChip')) {
      ui.ship = !ui.ship;
      renderAll();
      return;
    }
    if (e.target.closest('#directChip')) {
      ui.direct = !ui.direct;
      renderAll();
      return;
    }
    if (e.target.closest('#mineChip')) {
      ui.mine = !ui.mine;
      renderAll();
      return;
    }
    if (e.target.closest('#searchClear')) {
      ui.query = '';
      $('#searchInput').value = '';
      renderList();
      syncFilterUI();
      $('#searchInput').focus();
      return;
    }
  });

  document.addEventListener('submit', function (e) {
    if (e.target && e.target.id === 'betaForm') {
      e.preventDefault();
      submitBeta();
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'betaCode') {
      e.target.value = e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 6);
      var err = $('#betaError');
      if (err) err.hidden = true;
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (!$('#dialogBackdrop').hidden) { closeConfirm(); return; }
      var isheet = $('#installSheet');
      if (isheet && !isheet.hidden) { closeInstallGuide(); return; }
      if (ui.sheet) { closeSheet(); return; }
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('.card-main[role="button"]')) {
      e.preventDefault();
      openDetail(e.target.dataset.id);
    }
  });

  $('#sheetBackdrop').addEventListener('click', closeSheet);
  $('#dialogCancel').addEventListener('click', closeConfirm);
  $('#dialogOk').addEventListener('click', function () {
    var cb = confirmCb;
    closeConfirm();
    if (cb) cb();
  });
  $('#dialogBackdrop').addEventListener('click', function (e) {
    if (e.target === $('#dialogBackdrop')) closeConfirm();
  });

  var searchTimer = null;
  $('#searchInput').addEventListener('input', function (e) {
    ui.query = e.target.value;
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      renderList();
      syncFilterUI();
    }, 60);
  });

  /* 폼 이벤트 */
  form.addEventListener('change', function (e) {
    var t = e.target;
    if (t.name === 'equipment') {
      var cur = selectedSize();
      var list = SEED.sizes[t.value] || [];
      renderSizeOptions(t.value, list.indexOf(cur) !== -1 ? cur : null);
      hideFieldError('equipment');
      hideFieldError('size');
    } else if (t.name === 'size') {
      hideFieldError('size');
    } else if (t.id === 'fAgree') {
      hideFieldError('agree');
    } else if (t.name === 'condition') {
      updateCondHint();
    } else if (t.name === 'compat') {
      updateCompatHint();
    } else if (t.name === 'tradeType') {
      updateTradeBlocks();
      hideFieldError('tradeType');
    } else if (t.name === 'contactType') {
      applyContactTypeUI(t.value);
      $('#fContact').value = '';
      hideFieldError('contactValue');
    } else if (t.id === 'fPhoto') {
      var files = Array.prototype.slice.call(t.files || []);
      if (!files.length) return;
      var room = 3 - ui.formPhotos.length;
      if (room <= 0) { toast('사진은 최대 3장까지 올릴 수 있어요'); t.value = ''; return; }
      var chosen = files.slice(0, room);
      var hadError = false;
      var chain = Promise.resolve();
      chosen.forEach(function (file) {
        chain = chain.then(function () {
          return processPhoto(file).then(function (dataUrl) {
            if (ui.formPhotos.length < 3) ui.formPhotos.push(dataUrl);
          }, function () { hadError = true; });
        });
      });
      chain.then(function () {
        t.value = '';
        renderPhotoGrid();
        if (hadError) toast('사진 한 장을 불러오지 못했어요. 다른 사진으로 다시 시도해 주세요.');
        if (files.length > room) toast('사진은 최대 3장까지 올릴 수 있어서 앞의 ' + room + '장만 담았어요');
      });
    }
  });

  form.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'fPrice') {
      var digits = t.value.replace(/[^0-9]/g, '').slice(0, 7);
      t.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
      hideFieldError('price');
    } else if (t.id === 'fBuyPrice') {
      var d2 = t.value.replace(/[^0-9]/g, '').slice(0, 7);
      t.value = d2 ? Number(d2).toLocaleString('ko-KR') : '';
      hideFieldError('buyPrice');
    } else if (t.id === 'fDrugName') {
      hideFieldError('drugName');
      var hit = SEED.drugs.find(function (d) { return norm(d.name) === norm(t.value); });
      if (hit) {
        if (!$('#fIngredient').value.trim()) $('#fIngredient').value = hit.ingredient;
        if (!$('#fCode').value.trim()) $('#fCode').value = hit.code;
      }
    } else if (t.id === 'fWantDrug') {
      hideFieldError('wantDrug');
    } else if (t.id === 'fIngredient') {
      formAuto.ing = false;      // 직접 고치면 자동 입력 표시를 뗍니다
      updateAutoFillMark();
    } else if (t.id === 'fCode') {
      formAuto.code = false;
      updateAutoFillMark();
    } else if (t.id === 'fRegion') {
      hideFieldError('region');
    } else if (t.id === 'fDimW' || t.id === 'fDimD' || t.id === 'fDimH') {
      t.value = t.value.replace(/[^0-9]/g, '').slice(0, 4);
      hideFieldError('dims');
    } else if (t.id === 'fAgree') {
      hideFieldError('agree');
    } else if (t.id === 'fContact') {
      hideFieldError('contactValue');
    } else if (t.id === 'fMemo') {
      updateMemoCount();
    }
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    submitForm();
  });

  /* ---------- Supabase 공용 DB 모드 (js/config.js 값이 채워졌을 때만 동작) ---------- */
  function remoteErr(e) {
    return (e && e.message) ? e.message : '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';
  }

  function toDbPayload(data) {
    return {
      trade_type: data.tradeType,
      equipment: data.equipment,
      size: data.size,
      drug_name: data.drugName,
      ingredient: data.ingredient || '',
      code: data.code || '',
      condition: data.condition || '',
      cleaning: data.cleaning || '',
      purpose: data.purpose || '',
      compat: data.compat || '',
      dim_w: data.dimW, dim_d: data.dimD, dim_h: data.dimH,
      price: data.price,
      want_drug: data.wantDrug || '',
      region: data.region,
      shipping: !!data.shipping,
      memo: data.memo || ''
    };
  }

  function fromRow(row, uid, contactMap, urlMap) {
    var paths = Array.isArray(row.photo_urls) ? row.photo_urls.slice() : [];
    var photos = paths.map(function (p) { return (urlMap && urlMap[p]) || p; });
    var l = {
      id: row.id,
      owner_id: row.owner_id,
      mine: row.owner_id === uid,
      status: row.status || 'active',
      equipment: row.equipment,
      size: row.size,
      drugName: row.drug_name,
      ingredient: row.ingredient || '',
      code: row.code || '',
      condition: row.condition || '',
      cleaning: row.cleaning || '',
      purpose: row.purpose || '',
      compat: row.compat || '',
      dimW: row.dim_w, dimD: row.dim_d, dimH: row.dim_h,
      tradeType: row.trade_type,
      price: row.price,
      wantDrug: row.want_drug || '',
      region: row.region,
      shipping: !!row.shipping,
      photos: photos,
      photoPaths: paths,
      memo: row.memo || '',
      createdAt: row.created_at,
      contactType: '',
      contactValue: ''
    };
    var c = contactMap && contactMap[l.id];
    if (c) { l.contactType = c.contact_type; l.contactValue = c.contact_value; }
    return l;
  }

  function applyRemoteData(data) {
    if (!data || !data.signedIn) {
      state.listings = [];
      state.requests = {};
      state.inboxRequests = [];
      state.profile = null;
      state.beta = { verified: false };
      return;
    }
    var uid = data.user.id;
    var contactMap = {};
    (data.contacts || []).forEach(function (c) { contactMap[c.listing_id] = c; });
    state.profile = data.profile || null;
    // 인증 판단: user_memberships 의 이 그룹 행 1순위 → profiles.group_code·invite_verified 폴백은 어댑터가 계산
    state.beta = {
      verified: (typeof data.verified === 'boolean') ? data.verified : !!(data.profile && data.profile.invite_verified),
      source: data.verifiedSource || 'profile'
    };
    state.listings = (data.listings || []).map(function (row) { return fromRow(row, uid, contactMap, data.photoUrlMap); });
    state.requests = {};
    (data.myRequests || []).forEach(function (r) {
      state.requests['listing:' + r.listing_id] = {
        id: r.id, memo: r.memo || '', at: r.created_at, status: r.status, approvedAt: r.responded_at || null
      };
    });
    state.inboxRequests = (data.incomingRequests || []).map(function (r) {
      return { id: r.id, listingId: r.listing_id, memo: r.memo || '', at: r.created_at, status: r.status, approvedAt: r.responded_at || null };
    });
  }

  function refreshRemote() {
    if (!REMOTE) return Promise.resolve(null);
    return DB.loadWorkspace().then(function (data) {
      applyRemoteData(data);
      renderAll();
      if (ui.sheet === 'detail') renderDetail();
      return data;
    });
  }

  function bootRemote() {
    return DB.init().then(function (res) {
      if (res && res.signedIn) {
        DB.hideLoginGate();
        return refreshRemote().catch(function (e) { toast(remoteErr(e)); });
      }
      applyRemoteData(null);
      renderAll();
      DB.showLoginGate({ error: (res && res.error) || '' });
    }).catch(function (e) {
      applyRemoteData(null);
      renderAll();
      DB.showLoginGate({ error: remoteErr(e) });
    });
  }

  function submitFormRemote(data, editingId) {
    var btn = $('#formSubmitBtn');
    if (btn) btn.disabled = true;
    var payload = toDbPayload(data);
    var contact = { contact_type: data.contactType, contact_value: data.contactValue };
    var job = editingId
      ? DB.updateListing(editingId, payload, contact, data.photos)
      : DB.createListing(payload, contact, data.photos);
    job.then(function (created) {
      return refreshRemote().then(function () { return created; });
    }).then(function (created) {
      if (btn) btn.disabled = false;
      closeSheet();
      if (editingId) {
        toast('수정해서 저장했어요');
        return;
      }
      var id = created && created.id;
      var found = id ? matchesForListing(id).length : 0;
      var wanted = data.tradeType === 'wanted';
      toast(found
        ? (wanted ? '찾는 약을 올렸어요! 잘 맞는 매물이 ' + found + '건 있어요' : '카세트를 올렸어요! 잘 맞는 구해요 글이 ' + found + '건 있어요')
        : (wanted ? '찾는 약을 올렸어요' : '카세트를 올렸어요'));
      resetFilters(true);
      ui.equip = 'all';
      ui.view = 'list';
      renderAll();
      window.scrollTo(0, 0);
    }).catch(function (e) {
      if (btn) btn.disabled = false;
      toast(remoteErr(e));
    });
  }

  function applyRemoteChrome() {
    var badge = $('.demo-badge');
    if (badge) {
      badge.innerHTML = '<i></i>공용 연결됨';
      badge.title = '약사님들과 함께 보는 공용 데이터예요';
    }
    // 공용 연결(실전) 모드에서는 체험판 안내 문구와 '예시 데이터 되돌리기' 버튼을 숨기고 버전 표시만 남깁니다
    var footNote = $('#footerDemoNote');
    if (footNote) footNote.hidden = true;
    var footReset = $('#footerResetBtn');
    if (footReset) footReset.hidden = true;
    var banner = $('.beta-banner p');
    if (banner) {
      banner.innerHTML = '<strong>공용 베타</strong> · ' + esc(DB.groupName) + ' 약사님들과 실시간으로 함께 보고 있어요 · 연락처는 작성자 승인 후에 열려요';
    }
    var warn = $('.form-warn');
    if (warn) warn.textContent = '올린 내용은 ' + DB.groupName + ' 약사님 모두에게 보여요';
    var notice = $('.form-notice');
    if (notice) notice.textContent = '연락처는 요청 후 작성자가 승인한 분에게만 열려요.';
  }

  /* ---------- 앱 설치 버튼 + 브라우저별 안내 (2026-12-26) ----------
     - 이미 앱으로 설치해 연 상태(standalone)면 숨김 · × 로 닫으면 기억
     - 카톡 인앱 브라우저 → kakaotalk://web/openExternal 로 외부 브라우저 열기 시도 + 2단계 안내
     - beforeinstallprompt 를 주는 Chrome·삼성 인터넷·Edge → prompt() 원클릭 설치
     - iOS Safari → 공유(□↑) → 홈 화면에 추가 → 추가 안내
     - 그 외 → 브라우저 메뉴(⋮ → 홈 화면에 추가 / 앱 설치) 안내 */
  var INSTALL_DISMISS_KEY = STORAGE_KEY + '-install-dismissed';
  var installPrompt = null;    // beforeinstallprompt 이벤트
  var installDone = false;

  function isStandaloneMode() {
    try {
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
      if (navigator.standalone === true) return true;
    } catch (e) { /* 무시 */ }
    return false;
  }
  function isKakaoInApp() { return /KAKAOTALK/i.test(navigator.userAgent || ''); }
  function isIosDevice() {
    var ua = navigator.userAgent || '';
    if (/iP(hone|ad|od)/i.test(ua)) return true;
    return /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
  }
  function installDismissed() {
    try { return localStorage.getItem(INSTALL_DISMISS_KEY) === '1'; } catch (e) { return false; }
  }
  function syncInstallBar() {
    var bar = $('#installBar');
    if (!bar) return;
    bar.hidden = installDone || isStandaloneMode() || installDismissed();
  }

  function renderInstallGuide(kind) {
    var body = $('#installSheetBody');
    var title = $('#installSheetTitle');
    if (!body) return;
    if (kind === 'kakao') {
      if (title) title.textContent = '다른 브라우저로 열기';
      body.innerHTML =
        '<div class="install-guide">' +
        '<p class="install-guide-lead">카톡 안에서는 앱 설치가 안 돼요.<br>다른 브라우저(크롬·삼성 인터넷)로 열어야 설치할 수 있어요.</p>' +
        '<ol class="install-steps">' +
        '<li><span class="install-step-num">1</span><div><b>오른쪽 아래 ⋮</b><span class="install-step-desc">메뉴 버튼을 누르세요.</span></div></li>' +
        '<li><span class="install-step-num">2</span><div><b>다른 브라우저로 열기</b><span class="install-step-desc">크롬·삼성 인터넷을 고르세요.</span></div></li>' +
        '</ol>' +
        '<button type="button" class="btn btn-primary btn-block" id="installKakaoRetry">외부 브라우저로 다시 열기</button>' +
        '<button type="button" class="btn btn-ghost btn-block" data-install-close="1">닫기</button>' +
        '</div>';
      var retry = $('#installKakaoRetry');
      if (retry) retry.addEventListener('click', function () { openKakaoExternal(); });
    } else if (kind === 'ios') {
      if (title) title.textContent = '홈 화면에 앱 설치';
      body.innerHTML =
        '<div class="install-guide">' +
        '<p class="install-guide-lead">아이폰·아이패드 사파리에서는 아래 순서로 홈 화면에 추가하면 앱처럼 열려요.</p>' +
        '<ol class="install-steps">' +
        '<li><span class="install-step-num">1</span><div><b>아래 가운데 공유(□↑)</b><span class="install-step-desc">사파리 아래 가운데의 공유 버튼을 누르세요.</span></div></li>' +
        '<li><span class="install-step-num">2</span><div><b>홈 화면에 추가</b><span class="install-step-desc">목록에서 골라 주세요.</span></div></li>' +
        '<li><span class="install-step-num">3</span><div><b>추가</b><span class="install-step-desc">오른쪽 위 추가를 누르면 끝나요.</span></div></li>' +
        '</ol>' +
        '<button type="button" class="btn btn-primary btn-block" data-install-close="1">확인했어요</button>' +
        '</div>';
    } else {
      if (title) title.textContent = '앱으로 설치하기';
      body.innerHTML =
        '<div class="install-guide">' +
        '<p class="install-guide-lead">브라우저 메뉴에서 홈 화면에 추가하면 앱처럼 바로 열려요.</p>' +
        '<p class="install-menu-line"><b>⋮ → 홈 화면에 추가 / 앱 설치</b></p>' +
        '<button type="button" class="btn btn-primary btn-block" data-install-close="1">확인했어요</button>' +
        '</div>';
    }
  }

  function openInstallGuide(kind) {
    renderInstallGuide(kind);
    var sheet = $('#installSheet');
    var back = $('#installBackdrop');
    if (!sheet) return;
    sheet.hidden = false;
    if (back) back.hidden = false;
    document.body.classList.add('no-scroll');
  }

  function closeInstallGuide() {
    var sheet = $('#installSheet');
    var back = $('#installBackdrop');
    if (sheet) sheet.hidden = true;
    if (back) back.hidden = true;
    if (!ui.sheet) document.body.classList.remove('no-scroll');
  }

  function openKakaoExternal() {
    var url = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href);
    document.documentElement.setAttribute('data-kakao-external-url', url);
    try { window.location.href = url; } catch (e) { /* 아래 안내가 받쳐 줌 */ }
    // 외부 브라우저가 열리지 않으면 화면이 그대로 남아 있습니다 → 2단계 안내를 띄웁니다
    window.setTimeout(function () {
      if (document.visibilityState !== 'hidden') openInstallGuide('kakao');
    }, 900);
  }

  function onInstallClick() {
    if (isKakaoInApp()) { openKakaoExternal(); return; }
    if (installPrompt && typeof installPrompt.prompt === 'function') {
      var dp = installPrompt;
      installPrompt = null;
      try {
        dp.prompt();
        if (dp.userChoice && typeof dp.userChoice.then === 'function') {
          dp.userChoice.then(function (choice) {
            if (choice && choice.outcome === 'accepted') { installDone = true; syncInstallBar(); }
          }, function () { /* 무시 */ });
        }
      } catch (e) {
        openInstallGuide('other');
      }
      return;
    }
    if (isIosDevice()) { openInstallGuide('ios'); return; }
    openInstallGuide('other');
  }

  function initInstallUi() {
    var bar = $('#installBar');
    if (!bar) return;
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      installPrompt = e;
      syncInstallBar();
    });
    window.addEventListener('appinstalled', function () {
      installDone = true;
      installPrompt = null;
      syncInstallBar();
      closeInstallGuide();
    });
    var btn = $('#installBtn');
    if (btn) btn.addEventListener('click', onInstallClick);
    var closeBtn = $('#installBarClose');
    if (closeBtn) closeBtn.addEventListener('click', function () {
      try { localStorage.setItem(INSTALL_DISMISS_KEY, '1'); } catch (e) { /* 무시 */ }
      syncInstallBar();
    });
    var sheetClose = $('#installSheetClose');
    if (sheetClose) sheetClose.addEventListener('click', closeInstallGuide);
    var back = $('#installBackdrop');
    if (back) back.addEventListener('click', closeInstallGuide);
    var sheet = $('#installSheet');
    if (sheet) sheet.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('[data-install-close]')) closeInstallGuide();
    });
    syncInstallBar();
  }

  /* ---------- 초기화 ---------- */
  function init() {
    initDrugAutocomplete();
    initInstallUi();

    if (REMOTE) {
      applyRemoteChrome();
      DB.onAuthChange(function () {
        bootRemote();
      });
      bootRemote();
      // 다른 약사님이 올린 매물·승인 변경을 25초마다 조용히 다시 받아옵니다
      window.setInterval(function () {
        if (document.visibilityState === 'hidden') return;
        if (!DB.getUser()) return;
        var ae = document.activeElement;
        if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
        refreshRemote().catch(function () { /* 조용히 넘어감 */ });
      }, 25000);
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible' && DB.getUser()) {
          refreshRemote().catch(function () { /* 조용히 넘어감 */ });
        }
      });
      return;
    }

    syncFilterUI();
    renderAll();
  }

  init();

  /* 서비스 워커 (http/https 에서만) */
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* 조용히 무시 */ });
    });
  }
})();
