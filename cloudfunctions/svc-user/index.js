const { createEntry } = require('./shared/entry');
const { ACTIONS } = require('./actions');

const entry = createEntry('svc-user', ACTIONS);

exports.main = entry.main;
