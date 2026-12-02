// 作品の詳細（buildTitleStats / buildTitleVolumeGrid）と写真で確認・登録の手順（getPhotoImportStep）
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadClient, plain } = require('./helpers/gasHarness');

const client = loadClient(['Common.html', 'title/Title.html', 'library/PhotoImport.html', 'library/Library.html']);

const rows = [
  { volume: '1', read: '読了' },
  { volume: '2', read: '読書中' },
  { volume: '4', read: '未読' },
  { volume: '特装版', read: '未読' }
];

test('buildTitleStats: 所持・抜け・積読（未読の冊数）・次の巻', () => {
  assert.deepEqual(plain(client.buildTitleStats(rows, '連載中')), [
    { label: '所持', value: '4冊' },
    { label: '抜け', value: '1巻', tone: 'warning' },
    { label: '積読', value: '2冊', tone: '' },
    { label: '次の巻', value: '5巻' }
  ]);
});

test('buildTitleStats: 完結済は全巻所持かどうか、本がなければ抜けは「-」', () => {
  const complete = plain(client.buildTitleStats([{ volume: '1', read: '読了' }, { volume: '2', read: '読了' }], '完結済'));
  assert.deepEqual(complete[1], { label: '抜け', value: '0巻', tone: 'ok' });
  assert.deepEqual(complete[2], { label: '積読', value: '0冊', tone: 'ok' });
  assert.deepEqual(complete[3], { label: '完結済', value: '全巻所持', tone: 'ok' });

  const empty = plain(client.buildTitleStats([], '連載中'));
  assert.deepEqual(empty[1], { label: '抜け', value: '-', tone: '' });
  assert.deepEqual(empty[3], { label: '次の巻', value: '1巻' });
});

test('buildTitleVolumeGrid: 1 巻から最大巻まで並べ、読書状況・未所持・欲しい巻を区別する', () => {
  assert.deepEqual(plain(client.buildTitleVolumeGrid(rows, ['3', '6'])), [
    { label: '1', state: 'read', wished: false, id: '' },
    { label: '2', state: 'reading', wished: false, id: '' },
    { label: '3', state: 'wish', wished: true, id: '' },
    { label: '4', state: 'unread', wished: false, id: '' },
    { label: '5', state: 'missing', wished: false, id: '' },
    { label: '6', state: 'wish', wished: true, id: '' },
    { label: '特装版', state: 'unread', wished: false, id: '' }
  ]);
});

test('buildTitleVolumeGrid: 所持していて欲しい巻にもある巻は所持の色で wished、0 埋めの巻もまとめる', () => {
  assert.deepEqual(plain(client.buildTitleVolumeGrid([{ id: 'L2', volume: '02', read: '読了' }], ['2'])), [
    { label: '1', state: 'missing', wished: false, id: '' },
    { label: '2', state: 'read', wished: true, id: 'L2' }
  ]);
  assert.deepEqual(plain(client.buildTitleVolumeGrid([], [])), []);
});

test('buildTitleVolumeGrid: 小数の巻（5.5 など）は数の順に間へ入れ、最大巻より後の小数も並べる', () => {
  const owned = ['1', '2', '3', '2.5', '3.5', '特装版'].map(v => ({ id: 'L' + v, volume: v, read: '未読' }));
  assert.deepEqual(plain(client.buildTitleVolumeGrid(owned, ['1.5'])).map(c => `${c.label}:${c.state}`), [
    '1:unread', '1.5:wish', '2:unread', '2.5:unread', '3:unread', '3.5:unread', '特装版:unread'
  ]);
});

test('pickVolumesToMarkRead: 選んだ巻まで（巻の順）の、まだ読了でない巻', () => {
  const owned = [
    { id: 'L1', volume: '1', read: '読了' },
    { id: 'L2', volume: '2', read: '読書中' },
    { id: 'L3', volume: '3', read: '未読' },
    { id: 'L10', volume: '10', read: '未読' },
    { id: 'LX', volume: '特装版', read: '未読' }
  ];
  assert.deepEqual(plain(client.pickVolumesToMarkRead(owned, '3')), ['L2', 'L3']);
  assert.deepEqual(plain(client.pickVolumesToMarkRead(owned, '10')), ['L2', 'L3', 'L10']);
  assert.deepEqual(plain(client.pickVolumesToMarkRead(owned, '特装版')), ['L2', 'L3', 'L10', 'LX']);
  assert.deepEqual(plain(client.pickVolumesToMarkRead(owned, '1')), []);
});

test('shouldApplyAddedPhotoTitle: 未照合の行と、同じ種別で別種別の作品に当たっている行に当てはめる', () => {
  const titles = [{ id: 'T1', type: '漫画' }, { id: 'T9', type: '' }];
  const added = { id: 'T5', type: 'ラノベ' };
  const row = (titleId, recognizedType, recognizedTitle = '陰の実力者') => ({ titleId, recognizedType, recognizedTitle });
  assert.equal(client.shouldApplyAddedPhotoTitle(row('', ''), '陰の実力者', added, titles), true);
  assert.equal(client.shouldApplyAddedPhotoTitle(row('T1', 'ラノベ'), '陰の実力者', added, titles), true);
  assert.equal(client.shouldApplyAddedPhotoTitle(row('T1', '漫画'), '陰の実力者', added, titles), false);
  assert.equal(client.shouldApplyAddedPhotoTitle(row('T1', ''), '陰の実力者', added, titles), false);
  assert.equal(client.shouldApplyAddedPhotoTitle(row('T9', 'ラノベ'), '陰の実力者', added, titles), false);
  assert.equal(client.shouldApplyAddedPhotoTitle(row('', '', '別作品'), '陰の実力者', added, titles), false);
});

test('applyRegisteredPhotoRow: 登録した行を所持済み・未読にし、[読了にする] の対象に含める', () => {
  const keys = new Set();
  const statuses = { 'T1|1': '未読', 'T1|2': '読了' };
  const row = { titleId: 'T1', volume: ' 3 ', checked: true, markRead: false };
  client.applyRegisteredPhotoRow(row, keys, statuses);
  assert.deepEqual(Array.from(keys), ['T1|3']);
  assert.equal(statuses['T1|3'], '未読');
  assert.deepEqual([row.checked, row.markRead], [false, true]);

  // 登録後の [読了にする] の対象: 登録した巻と、もともと所持していた未読の巻
  const picked = client.pickPhotoReadKeys([
    { key: 'T1|1', owned: true, markRead: true },
    { key: 'T1|2', owned: true, markRead: true },
    { key: 'T1|3', owned: true, markRead: row.markRead }
  ], statuses);
  assert.deepEqual(Array.from(picked), ['T1|1', 'T1|3']);
});

test('pickPhotoReadLabels: 読了にした巻の表示名（同じ巻は 1 つ、一覧にない巻は除く）', () => {
  const labels = client.pickPhotoReadLabels([
    { key: 'T1|1', label: '作品A 1巻' },
    { key: 'T1|1', label: '作品A 1巻' },
    { key: 'T2|3', label: '作品B 3巻' },
    { key: '', label: '未照合 2巻' }
  ], ['T2|3', 'T1|1', 'T9|1']);
  assert.deepEqual(Array.from(labels), ['作品B 3巻', '作品A 1巻']);
});

test('getPhotoImportStep: 写真を選ぶ → 所持を確認 → 未所持を登録 → 完了', () => {
  assert.equal(client.getPhotoImportStep({ reviewing: false, mode: 'check', hasResult: false }), 1);
  assert.equal(client.getPhotoImportStep({ reviewing: true, mode: 'check', hasResult: false }), 2);
  assert.equal(client.getPhotoImportStep({ reviewing: true, mode: 'register', hasResult: true }), 3);
  assert.equal(client.getPhotoImportStep({ reviewing: false, mode: 'check', hasResult: true }), 4);
});

test('pickPhotoReadKeys: 所持済みで読了でなく、外していない巻（同じ巻は 1 つ）', () => {
  const statuses = { 'T1|1': '未読', 'T1|2': '読了', 'T1|3': '読書中' };
  const keys = client.pickPhotoReadKeys([
    { key: 'T1|1', owned: true, markRead: true },
    { key: 'T1|1', owned: true, markRead: true },
    { key: 'T1|2', owned: true, markRead: true },
    { key: 'T1|3', owned: true, markRead: false },
    { key: 'T1|4', owned: false, markRead: true }
  ], statuses);
  assert.deepEqual(Array.from(keys), ['T1|1']);
});

test('checkVolumeRename: 1 巻だけ・変わっていない・同じ作品の巻と重なるときはメッセージ', () => {
  const owned = [{ id: 'L1', volume: '1' }, { id: 'L2', volume: '2' }, { id: 'L3', volume: '外伝' }];
  assert.equal(client.checkVolumeRename(owned, 'L2', '2.5'), '');
  assert.equal(client.checkVolumeRename(owned, 'L2', ' 上 '), '');
  assert.equal(client.checkVolumeRename(owned, 'L2', '2'), '巻数が変わっていません');
  assert.match(client.checkVolumeRename(owned, 'L2', '1'), /1 の巻が既に登録されています/);
  assert.match(client.checkVolumeRename(owned, 'L2', '外伝'), /既に登録されています/);
  assert.match(client.checkVolumeRename(owned, 'L2', '3-4'), /1 巻だけ/);
  assert.match(client.checkVolumeRename(owned, 'L2', ''), /巻数を入力/);
});

test('appendVolumeToInput: 巻の追加の欄に巻を「, 」でつなぐ（同じ巻は足さない）', () => {
  assert.equal(client.appendVolumeToInput('', '3'), '3');
  assert.equal(client.appendVolumeToInput('3', '5'), '3, 5');
  assert.equal(client.appendVolumeToInput('3,5', '3'), '3, 5');
  assert.equal(client.appendVolumeToInput('1-2', ''), '1-2');
});
