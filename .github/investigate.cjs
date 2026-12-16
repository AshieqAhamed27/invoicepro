const path = require('node:path');

// Only publish known filenames and fixed suggestions, never test inputs or error text.
const suggestions = new Map([
  ['customer_journey.test.js', 'Check registration, invoice creation and delivery mocks. Restore the failing response contract and keep external sends mocked.'],
  ['repair_regression.test.js', 'Compare the failed expectation with scheduling, tax or payment verification rules. Preserve signature checks and monetary rounding.'],
  ['schedule_retry.test.js', 'Check owner scoping and concurrent retries. If duplicates reproduce, make the scheduling update conditional and atomic.'],
  ['teamAutomation.test.js', 'Check the review lease and daily boundary. Keep task creation idempotent for each owner and cycle.'],
  ['teamHQ.test.js', 'Compare route data with the mocked GitHub responses. Preserve founder authorization and the fallback for missing reports.'],
  ['teamInsights.test.js', 'Check receipt deduplication and approval ownership. Keep simulated payments excluded and provider calls opt-in.'],
  ['teamMetrics.test.js', 'Confirm the test database is ready, then check signup windows, scoped aggregation variables and currency grouping.'],
  ['repair.test.js', 'Check revision matching and failed steps. Preserve owner approval and reject stale retries.']
]);

module.exports = async function* investigation(events) {
  const files = new Set();
  let failed = false;
  yield '## Backend investigation (one-at-a-time retry)\n\n';
  for await (const event of events) {
    if (event.type !== 'test:fail') continue;
    failed = true;
    const file = path.basename(event.data?.file || '');
    if (suggestions.has(file)) files.add(file);
  }
  if (!failed) {
    yield 'No test failure was reported on retry. Confirm the step completed and check for shared test state or timing issues. The initial run still failed.\n';
    return;
  }
  yield 'Compare the first run and retry. These are possible fixes for review. No changes were applied.\n\n';
  for (const file of files) {
    yield '- **' + file + '**: ' + suggestions.get(file) + ' Reproduce in invoicepro/backend with ' +
      '`node --test tests/' + file + '`.' + (file === 'teamMetrics.test.js' ? ' Set HQ_TEST_MONGO_PORT to a disposable local MongoDB port or this test skips.' : '') + '\n';
  }
  if (!files.size) yield 'No recognized failing test file. Review the failed step manually.\n';
  yield '\nKeep the original assertions and rerun the full suite before release.\n';
};
