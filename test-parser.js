// 실행: node test-parser.js
const { parse, parseBest } = require('./parser.js');
const TODAY = '2026-12-10'; // 목요일
const VIEW = '2026-12-10';
let fail = 0;
function t(input, exp, view) {
  const got = parse(input, view || VIEW, TODAY);
  const ok = Object.keys(exp).every(k => got[k] === exp[k]);
  if (!ok) { fail++; console.log('FAIL', JSON.stringify(input), '\n  기대', JSON.stringify(exp), '\n  결과', JSON.stringify(got)); }
}
t('오늘 할일 자재 발주 확인', { type: 'add', date: '2026-12-10', text: '자재 발주 확인' });
t('오늘 할 일 자재 발주 확인.', { type: 'add', date: '2026-12-10', text: '자재 발주 확인' });
t('내일 할일 현장 사진 정리', { type: 'add', date: '2026-12-11', text: '현장 사진 정리' });
t('모레 할일 거푸집 점검', { type: 'add', date: '2026-12-12', text: '거푸집 점검' });
t('내일모레 할일 거푸집 점검', { type: 'add', date: '2026-12-12' });
t('12월 15일 할일 안전교육', { type: 'add', date: '2026-12-15', text: '안전교육' });
t('1월 5일 할일 신년 회의', { type: 'add', date: '2027-01-05' });
t('15일 할일 레미콘 타설', { type: 'add', date: '2026-12-15', text: '레미콘 타설' });
t('다음주 월요일 할일 감리 미팅', { type: 'add', date: '2026-12-14', text: '감리 미팅' });
t('금요일 할일 주간 보고', { type: 'add', date: '2026-12-11' });
t('할일 내일 현장 사진', { type: 'add', date: '2026-12-11', text: '현장 사진' });
t('내일의 할일은 도면 출력', { type: 'add', date: '2026-12-11', text: '도면 출력' });
t('도면 출력 추가해줘', { type: 'add', date: VIEW, text: '도면 출력', list: null });
t('할일 3번 국도 현장 확인', { type: 'add', text: '3번 국도 현장 확인' });
t('오늘 할일 3번 완료', { type: 'complete', date: '2026-12-10', n: 3 });
t('3번 완료', { type: 'complete', date: '2026-12-13', n: 3 }, '2026-12-13');
t('3번 완료했어', { type: 'complete', n: 3 });
t('삼번 끝', { type: 'complete', n: 3 });
t('세 번째 완료', { type: 'complete', n: 3 });
t('12번 완료', { type: 'complete', n: 12 });
t('십이번 완료', { type: 'complete', n: 12 });
t('3번 취소', { type: 'uncomplete', n: 3 });
t('3번 완료 취소', { type: 'uncomplete', n: 3 });
t('3번 삭제', { type: 'delete', n: 3 });
t('3번 지워줘', { type: 'delete', n: 3 });
t('내일 2번 삭제', { type: 'delete', date: '2026-12-11', n: 2 });
t('3번 뭐야', { type: 'unknown' });
t('내일', { type: 'show', date: '2026-12-11' });
t('어제 보여줘', { type: 'show', date: '2026-12-09' });
t('', { type: 'unknown' });
// 수정
t('3번 수정 거푸집 점검', { type: 'edit', n: 3, text: '거푸집 점검' });
t('3번을 거푸집 점검으로 바꿔줘', { type: 'edit', n: 3, text: '거푸집 점검' });
t('오늘 할일 2번 내용 변경 도면 출력 10부', { type: 'edit', n: 2, list: 'todo', text: '도면 출력 10부' });
// 자재 목록
t('자재 철근 D13 50본', { type: 'add', list: 'mat', text: '철근 D13 50본', dateSaid: null });
t('구매 신청 합판 12T 30장', { type: 'add', list: 'mat', text: '합판 12T 30장' });
t('자재 내일 레미콘 25-24-150 30루베', { type: 'add', list: 'mat', dateSaid: '2026-12-11', text: '레미콘 25-24-150 30루베' });
t('내일 자재 안전망', { type: 'add', list: 'mat', dateSaid: '2026-12-11', text: '안전망' });
t('자재 3번 완료', { type: 'complete', list: 'mat', n: 3 });
t('자재 2번 삭제', { type: 'delete', list: 'mat', n: 2 });
t('자재 목록 보여줘', { type: 'show', list: 'mat' });
t('오늘 할일 자재 발주 확인', { type: 'add', list: 'todo', text: '자재 발주 확인' });
t('자재발주 확인', { type: 'add', list: null, text: '자재발주 확인' });
t('3번 완료', { type: 'complete', list: null });
// 감독관 지적 케이스
t('이번 거 삭제해줘', { type: 'add' });
t('이번 거 완료', { type: 'add' });
t('사번 확인', { type: 'add', text: '사번 확인' });
t('한번 확인 필요', { type: 'add' });
t('이번 완료', { type: 'complete', n: 2 });
t('내일 할일 보여줘', { type: 'show', date: '2026-12-11', list: 'todo' });
t('할일 보여줘', { type: 'show', list: 'todo' });
t('오늘 할일 목록', { type: 'show', list: 'todo' });
t('오늘의할일 도면', { type: 'add', text: '도면', date: '2026-12-10' });
t('3번 끝났습니다', { type: 'complete', n: 3 });
t('오늘 3번 완료', { type: 'complete', dateSaid: '2026-12-10', list: null });
// 2차: 음성 인식 변형·안전·용역
t('1번완료', { type: 'complete', n: 1 });
t('1번 완료', { type: 'complete', n: 1 });
t('일번 완료', { type: 'complete', n: 1 });
t('일본 완료', { type: 'complete', n: 1 });
t('1분 완료', { type: 'complete', n: 1 });
t('2본 삭제', { type: 'delete', n: 2 });
t('일 번 완료', { type: 'complete', n: 1 });
t('1번 완료요', { type: 'complete', n: 1 });
t('50본 철근 추가', { type: 'add' });
t('3번 안전', { type: 'safety', n: 3 });
t('3번 안전 표시해줘', { type: 'safety', n: 3 });
t('3번 안전 해제', { type: 'unsafety', n: 3 });
t('오늘 안전업무 비계 점검', { type: 'add', safety: true, text: '비계 점검', date: '2026-12-10' });
t('안전업무 내일 할일 TBM', { type: 'add', safety: true, text: 'TBM', date: '2026-12-11', list: 'todo' });
t('안전점검 일지 작성', { type: 'add', text: '안전점검 일지 작성', safety: undefined });
t('오늘 용역 김철수 박영희', { type: 'crew', date: '2026-12-10' });
t('용역 김철수, 이영희 추가', { type: 'crew' });
{ const c = parse('용역 김철수 박영희', VIEW, TODAY); if (c.names.join('|') !== '김철수|박영희') { fail++; console.log('FAIL names', c.names); } }
{ const c = parseBest(['일본 왕료', '1번 완료'], VIEW, TODAY); if (c.type !== 'complete' || c.n !== 1) { fail++; console.log('FAIL parseBest', c); } }
{ const c = parseBest(['내일 할일 도면 출력', '내일 할 일 도면 출력'], VIEW, TODAY); if (c.type !== 'add' || c.heard !== '내일 할일 도면 출력') { fail++; console.log('FAIL parseBest add', c); } }
t('3번 중요', { type: 'important', n: 3 });
t('3번 중요 표시', { type: 'important', n: 3 });
t('3번 중요 해제', { type: 'unimportant', n: 3 });
t('내일 중요 할일 견적서 제출', { type: 'add', important: true, text: '견적서 제출', date: '2026-12-11' });
t('중요 안전업무 크레인 작업 허가', { type: 'add', important: true, safety: true, text: '크레인 작업 허가' });
t('중요한 회의 자료', { type: 'add', important: undefined, text: '중요한 회의 자료' });
// 세부 작업
t('3번 세부작업 거푸집 확인', { type: 'sub', n: 3, text: '거푸집 확인' });
t('3번 세부 도면 검토', { type: 'sub', n: 3, text: '도면 검토' });
t('3번에 하위 작업으로 도면 검토 추가', { type: 'sub', n: 3, text: '도면 검토' });
t('3번 세부 1 완료', { type: 'subdone', n: 3, sub: 1 });
t('3번 세부 2번 완료', { type: 'subdone', n: 3, sub: 2 });
t('3번 세부 1 취소', { type: 'subundo', n: 3, sub: 1 });
t('3번 세부 1 삭제', { type: 'subdel', n: 3, sub: 1 });
t('자재 2번 세부 결속선 추가', { type: 'sub', list: 'mat', n: 2, text: '결속선' });
t('3번 완료', { type: 'complete', n: 3 });
// 3차 감독관 지적
t('용역 업체에 연락', { type: 'add', text: '용역 업체에 연락' });
t('용역 단가 확인', { type: 'add', text: '용역 단가 확인' });
t('출역 인원 확인', { type: 'add', text: '출역 인원 확인' });
t('인부 3명 추가 요청', { type: 'add' });
t('오늘 용역 김철수하고 박영희', { type: 'crew' });
{ const c = parse('용역 김와수', VIEW, TODAY); if (c.type !== 'crew' || c.names[0] !== '김와수') { fail++; console.log('FAIL 김와수', c); } }
{ const c = parse('오늘 용역 김철수하고 박영희', VIEW, TODAY); if (c.names.join('|') !== '김철수|박영희') { fail++; console.log('FAIL 하고', c.names); } }
t('오늘 중요 자재 발주', { type: 'add', list: null, important: true, text: '자재 발주' });
t('자재 발주 확인', { type: 'add', list: null, text: '자재 발주 확인' });
t('자재 입고 검수', { type: 'add', list: null });
{ const c = parseBest(['용역업체 연락', '용역 업체 연락'], VIEW, TODAY); if (c.type !== 'add') { fail++; console.log('FAIL pb1', c); } }
{ const c = parseBest(['거푸집 3번 완료 확인', '3번 완료'], VIEW, TODAY); if (c.type !== 'add') { fail++; console.log('FAIL pb2', c); } }
{ const c = parseBest(['일본 왕료', '1번 완료'], VIEW, TODAY); if (c.type !== 'complete') { fail++; console.log('FAIL pb3', c); } }
t('3번 세부 완료', { type: 'unknown' });
t('3번 세부 0 완료', { type: 'unknown' });
{ const c = parse('용역 김철수 씨', VIEW, TODAY); if (c.type !== 'crew' || c.names.join() !== '김철수') { fail++; console.log('FAIL 씨', c); } }
t('3번 내일 목록에 추가', { type: 'copynext', n: 3 });
t('3번 내일도 추가', { type: 'copynext', n: 3 });
t('삼번 내일에 추가해줘', { type: 'copynext', n: 3 });
t('내일 할일 3번 도면 추가', { type: 'add' });
t('나중에 할일 창고 정리', { type: 'add', list: 'later', text: '창고 정리' });
t('나중 할일: 안전업무 소화기 점검', { type: 'add', list: 'later', text: '소화기 점검', safety: true });
t('나중에 할일', { type: 'unknown' });
t('3번 나중에', { type: 'later', n: 3 });
t('3번 나중에 할일로', { type: 'later', n: 3 });
t('삼번 나중에 할일로 옮겨줘', { type: 'later', n: 3 });
t('3번 나중으로 미뤄', { type: 'later', n: 3 });
t('나중에 청소', { type: 'add', text: '나중에 청소' });
{ const c = parse('안전용역 김철수 박영희', VIEW, TODAY); if (c.type !== 'crew' || c.safe !== true || c.names.join() !== '김철수,박영희') { fail++; console.log('FAIL 안전용역', c); } }
{ const c = parse('오늘 안전 용역 김철수', VIEW, TODAY); if (c.type !== 'crew' || c.safe !== true) { fail++; console.log('FAIL 안전 용역', c); } }
{ const c = parse('용역 김철수', VIEW, TODAY); if (c.type !== 'crew' || c.safe) { fail++; console.log('FAIL 일반 용역', c); } }
t('용역 김철수 안전', { type: 'add' });
t('안전 용역 교육', { type: 'add' });
t('내일 나중에 할일 청소', { type: 'add', list: 'later', text: '청소' });
t('나중에 할 일 목록 보여줘', { type: 'show', laterShow: true });
t('나중에 할일 보기', { type: 'show' });
t('구분선', { type: 'divider' });
t('구분 선', { type: 'divider' });
t('구분선.', { type: 'divider' });
t('구분선 설치', { type: 'add', text: '구분선 설치' });
t('오늘 할일 구분선 도색', { type: 'add', text: '구분선 도색' });
console.log(fail ? `\n${fail}개 실패` : '모두 통과');
process.exit(fail ? 1 : 0);
