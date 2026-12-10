// 실행: node test-parser.js
const { parse } = require('./parser.js');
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
console.log(fail ? `\n${fail}개 실패` : '모두 통과');
process.exit(fail ? 1 : 0);
