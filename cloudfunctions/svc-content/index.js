const { createEntry } = require('./shared/entry');
const { ACTIONS } = require('./actions');

const entry = createEntry('svc-content', ACTIONS);

exports.main = entry.main;
