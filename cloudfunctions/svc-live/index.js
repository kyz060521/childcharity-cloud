const { createEntry } = require('./shared/entry');
const { ACTIONS } = require('./actions');

const entry = createEntry('svc-live', ACTIONS);

exports.main = entry.main;
