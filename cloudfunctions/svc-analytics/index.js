const { createEntry } = require('./shared/entry');
const { ACTIONS } = require('./actions');

const entry = createEntry('svc-analytics', ACTIONS);

exports.main = entry.main;
