/* ============================================================
   모두의 카세트 (대구 남구약사회) — Supabase 연결 설정
   ------------------------------------------------------------
   · SUPABASE_URL / SUPABASE_ANON_KEY 가 비어 있으면
     지금처럼 체험판(이 기기 저장 · 예시 데이터 13건)으로 동작합니다.
   · 두 값을 채우면 공용 DB 모드(이메일 로그인 · 회원들과 실시간 공유 ·
     작성자 승인 후 연락처 공개)로 자동으로 바뀝니다.
   · 값은 Supabase 대시보드 → Project Settings → API 에서 복사합니다.
       - Project URL          → SUPABASE_URL
       - Publishable key / anon public key → SUPABASE_ANON_KEY
   · ⚠ service_role(secret) 키는 절대 여기에 넣지 마세요.
   · 순서 안내: ../cassette-swap/supabase/SETUP_KO.md
   ============================================================ */
window.CASSETTE_CONFIG = {
  // 예) 'https://abcd1234efgh.supabase.co'   (끝에 / 없이, 소문자 그대로)
  SUPABASE_URL: 'https://lbaczbkqgbydqqjrccjr.supabase.co',
  // 공개용 Publishable key (sb_publishable_…) 또는 anon key — 공개돼도 되는 키
  SUPABASE_ANON_KEY: 'sb_publishable_0Ib-pbFRaih59oW5fKcO-w_hLFEH81Y',

  // 이 앱이 속한 그룹 — 서버(profiles.group_code)와 같아야 해요
  GROUP_CODE: 'namgu',             // 'hubase' = 휴베이스 / 'namgu' = 대구 남구약사회
  GROUP_NAME: '대구 남구약사회',

  // 사진 저장소(비공개 버킷) — schema.sql 이 만드는 이름 그대로
  STORAGE_BUCKET: 'cassette-photos',

  // 통합 보기 스위치 — 서버 feature_flags 의 cross_group_browse 와 함께 켜야 동작
  CROSS_GROUP_BROWSE: false
};
