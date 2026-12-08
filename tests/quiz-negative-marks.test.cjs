const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('JS/quiz-admin-remote-loader.js', 'utf8');

// Load the production functions that decide a quiz's negative marks.
function load() {
  const extract = (name) => {
    const start = source.indexOf(`    function ${name}(`);
    assert.ok(start >= 0, name);
    const end = source.indexOf('\n    function ', start + 1);
    return source.slice(start, end < 0 ? undefined : end);
  };
  const names = ['createRemoteMeta', 'convertAdminQuiz', 'convertQuestion', 'firstNumber', 'toPositiveInt'];
  const context = vm.createContext({
    OPTION_KEYS: ['A', 'B', 'C', 'D', 'E'], config: { idPrefix: 'admin' },
    slugify: (v) => String(v), mapSubject: (v) => v, normalizeRemoteQuizFilePath: () => 'q.js',
    resolveRemoteUrl: () => 'https://example.test/q.js', appendCacheBust: (v) => v, forceHttpsUrl: (v) => v,
    getPreferredLanguage: () => 'hi', buildValidation: () => ({}), normalizeMedia: () => null,
    hasOptionContent: () => false, pickText: () => 'x', normalizeTextMap: () => ({}),
    optionLetterToIndex: () => 0, splitQuestionStemTextMap: () => ({}), normalizeDifficulty: () => 'Mixed',
  });
  vm.runInContext(names.map(extract).join('\n'), context);
  return context;
}

function marks(negativeMarks) {
  const c = load();
  const item = { title: 'T', slug: 't', subject: 'Maths', negativeMarks };
  const meta = c.createRemoteMeta(item);
  const quiz = c.convertAdminQuiz({ ...item, questions: [{ number: 1 }] }, meta);
  return [meta.negativeMarks, quiz.negativeMarks, quiz.questions[0].negativeMarks];
}

test('a quiz published with no negative marking deducts nothing', () => {
  assert.deepEqual(marks(0), [0, 0, 0]);
  assert.deepEqual(marks('0'), [0, 0, 0]);
  assert.deepEqual(marks('0.00'), [0, 0, 0]);
});

test('published negative marks are kept', () => {
  assert.deepEqual(marks(0.25), [0.25, 0.25, 0.25]);
  assert.deepEqual(marks(0.5), [0.5, 0.5, 0.5]);
  assert.deepEqual(marks(1), [1, 1, 1]);
});

test('a quiz with no negative value falls back to 0.25', () => {
  assert.deepEqual(marks(undefined), [0.25, 0.25, 0.25]);
  assert.deepEqual(marks(''), [0.25, 0.25, 0.25]);
});
