/**
 * 디지털 디딤돌 — 학생 의견 받는 창구 (구글 스프레드시트 + Apps Script)
 *
 * 공개 주소(GitHub Pages)에서 학생이 보낸
 *   ① '해결됐어요 / 아직 안 돼요'(막힌 단계, 적은 내용)
 *   ② 안내 요청·안내 제안
 *   ③ 만족도 조사
 * 를 이 스프레드시트의 탭 3개에 한 줄씩 쌓습니다.
 * 이름·학번은 받지 않습니다. IP 주소 등 학생 정보도 남지 않습니다.
 *
 * 설치 방법은 같은 폴더의 '설정방법.md'를 보세요.
 */

// ── 설정 ─────────────────────────────────────────────
// 새 '아직 안 돼요'·안내 요청이 오면 이 스크립트 주인(교수님) 메일로 알림을 보낼지
var NOTIFY_BY_EMAIL = true;
// 하루에 받을 최대 건수(장난으로 많이 보내는 것을 막기 위함)
var DAILY_LIMIT = 500;
// 사이트 주소(알림 메일의 바로가기용)
var SITE_URL = 'https://rlaqud99.github.io/digitaldidimdol/';
// ────────────────────────────────────────────────────

var TABS = {
  result:  { name: '아직 안 돼요·해결됐어요', head: ['받은 시각', '결과', '안내 제목', '막힌 단계', '학생이 적은 내용', '기기', '안내 id'] },
  request: { name: '안내 요청·제안',         head: ['받은 시각', '어디서', '내용 종류', '학생이 적은 내용', '기기'] },
  survey:  { name: '만족도 조사',            head: ['받은 시각', '학기', '1번', '2번', '3번', '4번', '5번', '평균', '하고 싶은 말', '기기'] }
};

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var tab = TABS[d.kind];
    if (!tab) return reply_('unknown kind');
    if (!underDailyLimit_()) return reply_('daily limit');

    var sheet = sheetFor_(d.kind, d);
    var now = new Date();
    var row;
    if (d.kind === 'result') {
      row = [now, d.solved ? '해결됐어요' : '아직 안 돼요', clean_(d.guideTitle, 120),
             d.stuckStep ? d.stuckStep + '단계' : '', clean_(d.comment, 500), clean_(d.device, 20), clean_(d.guide, 60)];
    } else if (d.kind === 'request') {
      row = [now, clean_(d.from || '안내 요청', 30), clean_(d.topic, 40), clean_(d.text, 800), clean_(d.device, 20)];
    } else {
      var a = (d.answers || []).slice(0, 5).map(function (x) { return Number(x) || ''; });
      while (a.length < 5) a.push('');
      var nums = a.filter(function (x) { return x !== ''; });
      var avg = nums.length ? Math.round(nums.reduce(function (s, x) { return s + x; }, 0) / nums.length * 10) / 10 : '';
      row = [now, clean_(d.term, 20)].concat(a).concat([avg, clean_(d.comment, 800), clean_(d.device, 20)]);
    }
    sheet.appendRow(row);

    if (NOTIFY_BY_EMAIL && ((d.kind === 'result' && !d.solved) || d.kind === 'request')) notify_(d);
    return reply_('ok');
  } catch (err) {
    return reply_('error');
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

// 브라우저에서 웹 앱 주소를 열면 창구가 켜져 있는지 보여 줍니다
function doGet() {
  return reply_('디지털 디딤돌 학생 의견 창구가 켜져 있어요.');
}

function sheetFor_(kind, d) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tab = TABS[kind];
  var sh = ss.getSheetByName(tab.name);
  if (!sh) {
    sh = ss.insertSheet(tab.name);
    var head = tab.head.slice();
    if (kind === 'survey' && d.questions) {
      for (var i = 0; i < 5 && i < d.questions.length; i++) head[2 + i] = (i + 1) + '. ' + d.questions[i];
    }
    sh.appendRow(head);
    sh.getRange(1, 1, 1, head.length).setFontWeight('bold').setBackground('#EEF2FF');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm');
  }
  return sh;
}

// 글자 수 제한 + 수식으로 해석되지 않게(=, +, -, @ 로 시작하면 앞에 ' 붙임)
function clean_(v, max) {
  var s = String(v == null ? '' : v).slice(0, max);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function underDailyLimit_() {
  var props = PropertiesService.getScriptProperties();
  var key = 'count-' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  var n = Number(props.getProperty(key) || 0);
  if (n >= DAILY_LIMIT) return false;
  props.setProperty(key, String(n + 1));
  return true;
}

function notify_(d) {
  try {
    var to = Session.getEffectiveUser().getEmail();
    if (!to) return;
    var subject, body;
    if (d.kind === 'result') {
      subject = '[디지털 디딤돌] 아직 안 돼요 – ' + clean_(d.guideTitle, 60);
      body = '안내: ' + clean_(d.guideTitle, 120) + '\n'
           + '막힌 단계: ' + (d.stuckStep ? d.stuckStep + '단계' : '(고르지 않음)') + '\n'
           + '학생이 적은 내용: ' + (clean_(d.comment, 500) || '(없음)') + '\n'
           + '기기: ' + clean_(d.device, 20) + '\n\n'
           + '안내 바로가기: ' + SITE_URL + '#g-' + clean_(d.guide, 60) + '\n'
           + '전체 기록: ' + SpreadsheetApp.getActiveSpreadsheet().getUrl();
    } else {
      subject = '[디지털 디딤돌] 새 안내 요청 – ' + clean_(d.from || '안내 요청', 30);
      body = '어디서: ' + clean_(d.from || '안내 요청', 30) + '\n'
           + '내용 종류: ' + (clean_(d.topic, 40) || '(고르지 않음)') + '\n'
           + '학생이 적은 내용: ' + clean_(d.text, 800) + '\n\n'
           + '전체 기록: ' + SpreadsheetApp.getActiveSpreadsheet().getUrl();
    }
    MailApp.sendEmail(to, subject, body);
  } catch (e) { /* 메일 한도 초과 등은 무시하고 시트 기록은 유지 */ }
}

function reply_(text) {
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.TEXT);
}

// (선택) 설치 직후 한 번 실행하면 탭 3개를 미리 만들고, 메일 보내기 권한도 함께 허용됩니다
function setup() {
  sheetFor_('result', {});
  sheetFor_('request', {});
  sheetFor_('survey', { questions: [
    '원하는 안내를 쉽게 찾을 수 있었다', '단계별 설명을 보고 혼자 따라 할 수 있었다',
    '글자와 화면 사진이 보기 편했다', '학교생활에 실제로 도움이 되었다', '다른 학생에게도 권하고 싶다'] });
  var first = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  if ((first.getName() === '시트1' || first.getName() === 'Sheet1') && first.getLastRow() === 0) SpreadsheetApp.getActiveSpreadsheet().deleteSheet(first);
  if (NOTIFY_BY_EMAIL) MailApp.getRemainingDailyQuota();
}
