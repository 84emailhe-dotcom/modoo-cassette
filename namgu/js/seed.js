/* ============================================================
   모두의 카세트 — 대구 남구약사회 회원용 예시 데이터 (둘러보기용)
   ※ 실제 약국·개인 연락처가 아닌 완전 가상의 예시입니다.
      (오픈카톡: example-* / 전화: 010-0000-000X)
   거래 유형: swap(교품) · sell(판매) · wanted(구해요) · free(나눔)
   ============================================================ */
(function () {
  'use strict';

  var SIZES = {
    jvm: ['S', 'L', 'L1', 'L2', 'L3', 'L4', 'unknown'],
    yupam: ['S', 'M', 'L', 'unknown']
  };

  /* 약국에서 자주 쓰는 약품 예시 (약품명 · 성분 · 보험코드) */
  var DRUGS = [
    { name: '리피토정 10mg', ingredient: '아토르바스타틴칼슘', code: '698003960' },
    { name: '리피토정 20mg', ingredient: '아토르바스타틴칼슘', code: '698003970' },
    { name: '크레스토정 10mg', ingredient: '로수바스타틴칼슘', code: '653303820' },
    { name: '크레스토정 20mg', ingredient: '로수바스타틴칼슘', code: '653303830' },
    { name: '아모잘탄정 5/50mg', ingredient: '암로디핀베실산염·로사르탄칼륨', code: '643302670' },
    { name: '엑스포지정 5/80mg', ingredient: '암로디핀베실산염·발사르탄', code: '669900250' },
    { name: '트윈스타정 40/5mg', ingredient: '텔미사르탄·암로디핀베실산염', code: '668003690' },
    { name: '로수젯정 10/10mg', ingredient: '로수바스타틴칼슘·에제티미브', code: '653306480' },
    { name: '글루코파지정 500mg', ingredient: '메트포르민염산염', code: '653700100' },
    { name: '자누비아정 100mg', ingredient: '시타글립틴인산염', code: '653401210' },
    { name: '올메텍정 20mg', ingredient: '올메사르탄메독소밀', code: '643904870' },
    { name: '리피로우정 10mg', ingredient: '로수바스타틴나트륨', code: '673501350' },
    { name: '리바로정 2mg', ingredient: '피타바스타틴칼슘', code: '668902270' },
    { name: '아스피린프로텍트정 100mg', ingredient: '아스피린', code: '645701580' },
    { name: '플라빅스정 75mg', ingredient: '클로피도그렐황산염', code: '645003000' },
    { name: '넥시움정 20mg', ingredient: '에스오메프라졸마그네슘', code: '646205610' }
  ];

  /* 세척 상태: 신품 / 세척 완료 / 세척 필요
     용도: specific(특정 약 전용·깎음) / general(범용) / unknown(모름)
     호환성 확인 상태: 확인 완료 / 판매자 확인 / 미확인 */

  var OPENCHAT = 'https://open.kakao.com/o/example-';

  /* 예시 카세트 13건 = 내가 올린 것 2건 + 다른 약사님 8건 + 구해요 3건 */
  var LISTINGS = [
    {
      id: 'ex-01', mine: true, status: 'active',
      equipment: 'jvm', size: 'L2',
      drugName: '리피토정 10mg', ingredient: '아토르바스타틴칼슘', code: '698003960',
      condition: '상', cleaning: '세척 완료', purpose: 'specific', compat: '확인 완료',
      tradeType: 'swap', price: null, wantDrug: '크레스토정 10mg',
      region: '대구 남구 대명동', shipping: true,
      photos: [],
      contactType: 'openchat', contactValue: OPENCHAT + 'jvm01',
      memo: '라벨 제거하고 초음파세척까지 했어요. 박스에 보관 중입니다.',
      createdAt: '2026-12-24T09:10:00+09:00'
    },
    {
      id: 'ex-02', mine: true, status: 'active',
      equipment: 'yupam', size: 'M',
      drugName: '아모잘탄정 5/50mg', ingredient: '암로디핀베실산염·로사르탄칼륨', code: '643302670',
      condition: '상', cleaning: '세척 완료', purpose: 'specific', compat: '판매자 확인',
      tradeType: 'swap', price: null, wantDrug: '트윈스타정 40/5mg',
      region: '대구 남구 봉덕동', shipping: true,
      photos: [],
      contactType: 'openchat', contactValue: OPENCHAT + 'yupam02',
      memo: '한 달 정도만 사용했고 상태 깨끗해요.',
      createdAt: '2026-12-23T18:20:00+09:00'
    },
    {
      id: 'ex-03', mine: false, status: 'active',
      equipment: 'jvm', size: 'L',
      drugName: '크레스토정 10mg', ingredient: '로수바스타틴칼슘', code: '653303820',
      condition: '상', cleaning: '세척 완료', purpose: 'specific', compat: '확인 완료',
      tradeType: 'sell', price: 12000, wantDrug: '',
      region: '대구 남구 이천동', shipping: true,
      photos: [],
      contactType: 'phone', contactValue: '010-0000-0003',
      memo: '카세트만 판매합니다. 라벨은 깨끗하게 제거했어요.',
      createdAt: '2026-12-24T14:05:00+09:00'
    },
    {
      id: 'ex-04', mine: false, status: 'active',
      equipment: 'jvm', size: 'L1',
      drugName: '아모잘탄정 5/50mg', ingredient: '암로디핀베실산염·로사르탄칼륨', code: '643302670',
      condition: '중', cleaning: '세척 완료', purpose: 'specific', compat: '미확인',
      tradeType: 'swap', price: null, wantDrug: '트윈스타정 40/5mg',
      region: '대구 남구 대명동', shipping: false,
      photos: [],
      contactType: 'openchat', contactValue: OPENCHAT + 'jvm04',
      memo: '사용감은 조금 있지만 결합에는 문제없어요.',
      createdAt: '2026-12-23T11:30:00+09:00'
    },
    {
      id: 'ex-05', mine: false, status: 'active',
      equipment: 'jvm', size: 'S',
      drugName: '글루코파지정 500mg', ingredient: '메트포르민염산염', code: '653700100',
      condition: '상', cleaning: '세척 완료', purpose: 'general', compat: '판매자 확인',
      tradeType: 'free', price: null, wantDrug: '',
      region: '대구 남구 봉덕동', shipping: true,
      photos: [],
      contactType: 'openchat', contactValue: OPENCHAT + 'jvm05',
      memo: '여분 3개가 생겨서 필요한 분께 나눔해요.',
      createdAt: '2026-12-22T16:40:00+09:00'
    },
    {
      id: 'ex-06', mine: false, status: 'active',
      equipment: 'jvm', size: 'L3',
      drugName: '로수젯정 10/10mg', ingredient: '로수바스타틴칼슘·에제티미브', code: '653306480',
      condition: '상', cleaning: '신품', purpose: 'specific', compat: '확인 완료',
      tradeType: 'sell', price: 15000, wantDrug: '',
      region: '대구 수성구 범어동', shipping: true,
      photos: [],
      contactType: 'phone', contactValue: '010-0000-0006',
      memo: '거의 새것입니다. 사진 더 필요하시면 보내드릴게요.',
      createdAt: '2026-12-21T10:15:00+09:00'
    },
    {
      id: 'ex-07', mine: false, status: 'active',
      equipment: 'jvm', size: 'unknown',
      drugName: '엑스포지정 5/80mg', ingredient: '암로디핀베실산염·발사르탄', code: '669900250',
      condition: '중', cleaning: '세척 필요', purpose: 'unknown', compat: '미확인',
      tradeType: 'swap', price: null, wantDrug: '아모잘탄정 5/50mg',
      region: '대구 달서구 상인동', shipping: false,
      photos: [],
      contactType: 'openchat', contactValue: OPENCHAT + 'jvm07',
      memo: '크기 표시가 없어서 직접 재어 봐야 해요. 사진 보내드릴게요.',
      createdAt: '2026-12-20T13:25:00+09:00'
    },
    {
      id: 'ex-08', mine: false, status: 'active',
      equipment: 'yupam', size: 'M',
      drugName: '트윈스타정 40/5mg', ingredient: '텔미사르탄·암로디핀베실산염', code: '668003690',
      condition: '상', cleaning: '세척 완료', purpose: 'specific', compat: '확인 완료',
      tradeType: 'swap', price: null, wantDrug: '아모잘탄정 5/50mg',
      region: '대구 남구 이천동', shipping: true,
      photos: [],
      contactType: 'openchat', contactValue: OPENCHAT + 'yupam08',
      memo: '상태 좋아요. 교환 원하시면 라벨·바닥면 사진 먼저 보내드릴게요.',
      createdAt: '2026-12-24T08:50:00+09:00'
    },
    {
      id: 'ex-09', mine: false, status: 'active',
      equipment: 'yupam', size: 'S',
      drugName: '자누비아정 100mg', ingredient: '시타글립틴인산염', code: '653401210',
      condition: '상', cleaning: '세척 완료', purpose: 'specific', compat: '판매자 확인',
      tradeType: 'sell', price: 10000, wantDrug: '',
      region: '대구 남구 대명동', shipping: true,
      photos: [],
      contactType: 'phone', contactValue: '010-0000-0009',
      memo: '구매 후 두 번 사용했어요.',
      createdAt: '2026-12-22T09:30:00+09:00'
    },
    {
      id: 'ex-10', mine: false, status: 'active',
      equipment: 'yupam', size: 'L',
      drugName: '올메텍정 20mg', ingredient: '올메사르탄메독소밀', code: '643904870',
      condition: '중', cleaning: '세척 필요', purpose: 'general', compat: '미확인',
      tradeType: 'free', price: null, wantDrug: '',
      region: '대구 남구 봉덕동', shipping: true,
      photos: [],
      contactType: 'openchat', contactValue: OPENCHAT + 'yupam10',
      memo: '필요하신 분께 무료로 드립니다. 세척은 직접 해 주세요.',
      createdAt: '2026-12-19T17:45:00+09:00'
    },

    /* ---------- 구해요(구매 희망) 예시 3건 ---------- */
    {
      id: 'w-01', mine: false, status: 'active',
      equipment: 'jvm', size: 'L2',
      drugName: '리피토정 10mg', ingredient: '아토르바스타틴칼슘', code: '',
      condition: '', cleaning: '', purpose: '', compat: '',
      tradeType: 'wanted', price: null, wantDrug: '',
      region: '대구 남구 대명동', shipping: true,
      photos: [],
      contactType: 'openchat', contactValue: OPENCHAT + 'want01',
      memo: '크레스토정 10mg으로 교환 원해요. 택배 가능해요.',
      createdAt: '2026-12-24T10:20:00+09:00'
    },
    {
      id: 'w-02', mine: false, status: 'active',
      equipment: 'yupam', size: 'M',
      drugName: '아모잘탄정 5/50mg', ingredient: '암로디핀베실산염·로사르탄칼륨', code: '',
      condition: '', cleaning: '', purpose: '', compat: '',
      tradeType: 'wanted', price: 9000, wantDrug: '',
      region: '대구 남구 봉덕동', shipping: true,
      photos: [],
      contactType: 'phone', contactValue: '010-0000-0012',
      memo: '트윈스타정 40/5mg과 교환도 가능해요. 편하게 제안 주세요.',
      createdAt: '2026-12-24T15:00:00+09:00'
    },
    {
      id: 'w-03', mine: false, status: 'active',
      equipment: 'jvm', size: 'L4',
      drugName: '자누비아정 100mg', ingredient: '시타글립틴인산염', code: '',
      condition: '', cleaning: '', purpose: '', compat: '',
      tradeType: 'wanted', price: 12000, wantDrug: '',
      region: '대구 남구 이천동', shipping: true,
      photos: [],
      contactType: 'openchat', contactValue: OPENCHAT + 'want03',
      memo: '급하게 구해요. 상태 좋은 카세트면 바로 구매할게요.',
      createdAt: '2026-12-23T09:45:00+09:00'
    }
  ];

  window.CASSETTE_SEED = {
    sizes: SIZES,
    drugs: DRUGS,
    listings: LISTINGS,
    betaCodes: ['NAMGU', '261226']
  };
})();
