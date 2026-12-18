// Sample data for demo mode. Every person, epic and story here is made up.
// Shapes match Jira Server's /rest/api/2/search results, so the page runs the
// same code on demo and live data.
(function () {
  const DAY = 864e5;
  const now = Date.now();
  const ago = (d, h = 0) => new Date(now - d * DAY - h * 36e5).toISOString().replace('Z', '+0000');
  const inDays = (d) => new Date(now + d * DAY).toISOString().slice(0, 10);

  const ME = { name: 'demo.pm', key: 'demo.pm', displayName: 'You (demo)' };
  const P = {
    ana: { name: 'aperez', displayName: 'Ana Perez' },
    ben: { name: 'bokafor', displayName: 'Ben Okafor' },
    chen: { name: 'cwei', displayName: 'Chen Wei' },
    dev: { name: 'dpatel', displayName: 'Dev Patel' },
    eli: { name: 'eklein', displayName: 'Eli Klein' },
    fay: { name: 'fmorgan', displayName: 'Fay Morgan' },
  };

  const ST = {
    todo: { name: 'To Do', statusCategory: { key: 'new', name: 'To Do' } },
    ready: { name: 'Ready for Dev', statusCategory: { key: 'new', name: 'To Do' } },
    prog: { name: 'In Progress', statusCategory: { key: 'indeterminate', name: 'In Progress' } },
    review: { name: 'In Review', statusCategory: { key: 'indeterminate', name: 'In Progress' } },
    done: { name: 'Done', statusCategory: { key: 'done', name: 'Done' } },
  };

  const GOOD_DESC = 'As an admin I want to configure the data source so that downstream reports reflect the right accounts. Includes validation and error states.';
  const GOOD_AC = '* Given a valid connection, data appears within 5 minutes\n* Invalid credentials show an inline error\n* Audit log records the change';

  let id = 1000;
  function issue(key, type, summary, f = {}) {
    return {
      id: String(++id),
      key,
      fields: Object.assign({
        summary,
        issuetype: { name: type },
        status: ST.todo,
        assignee: null,
        reporter: P.ana,
        priority: { name: 'Medium' },
        created: ago(40),
        updated: ago(3),
        duedate: null,
        description: GOOD_DESC,
        customfield_10002: 3,
        customfield_10006: null,
        customfield_10007: null,
        customfield_10701: GOOD_AC,
        customfield_15115: null,
        comment: { comments: [], total: 0 },
      }, f),
    };
  }

  const epics = [
    issue('NXS-101', 'Epic', 'Unified account hierarchy for Nexus admin', {
      status: ST.prog, assignee: P.ben, duedate: inDays(9), updated: ago(1),
      customfield_10007: 'Account hierarchy', customfield_15115: 'Admins can model parent/child accounts; 3 pilot customers migrated.',
    }),
    issue('NXS-102', 'Epic', 'Nexus data connectors: Salesforce v2', {
      status: ST.prog, assignee: P.chen, duedate: inDays(30), updated: ago(2),
      customfield_10007: 'SFDC connector v2', customfield_15115: 'Bi-directional sync GA with <1% error rate.',
    }),
    issue('NXS-103', 'Epic', 'Role-based dashboards for frontline managers', {
      status: ST.prog, assignee: P.dev, duedate: inDays(-4), updated: ago(6),
      customfield_10007: 'Frontline dashboards', customfield_15115: null,
    }),
    issue('NXS-104', 'Epic', 'Nexus onboarding checklist', {
      status: ST.todo, assignee: null, duedate: null, updated: ago(12), description: 'TBD',
      customfield_10007: 'Onboarding checklist',
    }),
    issue('NXS-105', 'Epic', 'Alerting rules engine (phase 1)', {
      status: ST.prog, assignee: P.eli, duedate: inDays(45), updated: ago(0, 5),
      customfield_10007: 'Alerting P1', customfield_15115: 'Rules evaluate in <30s p95; 10 rule templates shipped.',
    }),
    issue('NXS-106', 'Epic', 'Audit log export', {
      status: ST.review, assignee: P.fay, duedate: inDays(5), updated: ago(1),
      customfield_10007: 'Audit export', customfield_15115: 'CSV + API export of 90 days of audit events.',
    }),
  ];
  const PM_KEYS = ['NXS-101', 'NXS-103', 'NXS-104', 'NXS-105'];
  const WATCH_KEYS = ['NXS-101', 'NXS-102', 'NXS-105', 'NXS-106'];

  // [status, assignee, points, overrides]
  function kids(epic, n0, list) {
    return list.map(([summary, st, who, pts, extra], i) =>
      issue(`NXS-${n0 + i}`, 'Story', summary, Object.assign({
        status: ST[st], assignee: who ? P[who] : null, customfield_10002: pts,
        customfield_10006: epic, updated: ago((i % 5) + 1),
      }, extra || {})));
  }

  const children = [].concat(
    kids('NXS-101', 201, [
      ['Hierarchy data model + migration', 'done', 'ben', 8],
      ['Admin UI: tree view of accounts', 'done', 'ana', 5],
      ['Inherit permissions from parent', 'review', 'ben', 5],
      ['Bulk move accounts between parents', 'prog', 'chen', 3],
      ['Pilot migration runbook', 'todo', null, null, { customfield_10701: null, description: '' }],
      ['Hierarchy in report filters', 'todo', 'dev', 5],
    ]),
    kids('NXS-102', 221, [
      ['OAuth 2 connection flow', 'done', 'chen', 5],
      ['Field mapping UI', 'done', 'chen', 8],
      ['Incremental sync scheduler', 'prog', 'eli', 8],
      ['Write-back of case status', 'prog', 'chen', 5],
      ['Sync error dashboard', 'todo', 'fay', 3],
      ['Rate-limit backoff', 'todo', null, 2],
      ['Connector docs', 'todo', null, null, { customfield_10701: 'TBD' }],
    ]),
    kids('NXS-103', 241, [
      ['Manager role definition', 'done', 'dev', 3],
      ['Team scorecard widget', 'prog', 'dev', 8],
      ['Coaching queue widget', 'todo', 'ana', null, { customfield_10701: null }],
      ['Mobile layout for dashboards', 'todo', null, null, { description: 'Change me', customfield_10701: null }],
      ['Export dashboard to PDF', 'todo', null, 5],
    ]),
    // NXS-104 has no stories yet
    kids('NXS-105', 261, [
      ['Rule DSL parser', 'done', 'eli', 8],
      ['Threshold rule type', 'done', 'eli', 5],
      ['Anomaly rule type', 'prog', 'fay', 8],
      ['Rule templates library', 'todo', 'eli', 5],
      ['Notification channels (email, Slack)', 'todo', null, null],
      ['Rule evaluation metrics', 'todo', 'fay', 3],
      ['Rule editor UX', 'todo', null, 5, { customfield_10701: null }],
      ['Load test: 10k rules', 'todo', null, 3],
    ]),
    kids('NXS-106', 281, [
      ['Audit event schema', 'done', 'fay', 3],
      ['CSV export job', 'done', 'fay', 5],
      ['Export API endpoint', 'review', 'ben', 5],
      ['Retention setting (90 days)', 'done', 'ben', 2],
    ]),
  );

  const mentions = [
    issue('NXS-204', 'Story', 'Bulk move accounts between parents', {
      status: ST.prog, assignee: P.chen, updated: ago(0, 3), customfield_10006: 'NXS-101',
      comment: { total: 2, comments: [
        { author: P.chen, created: ago(2), body: 'Started on the API side.' },
        { author: P.chen, created: ago(0, 3), body: '[~demo.pm] should moving a parent also move its open alerts? Need a call before I finish the API.' },
      ] },
    }),
    issue('NXS-103', 'Epic', 'Role-based dashboards for frontline managers', {
      status: ST.prog, assignee: P.dev, updated: ago(1),
      comment: { total: 1, comments: [
        { author: P.dev, created: ago(1), body: '[~demo.pm] we will miss the due date by ~2 weeks, can you update the plan and let stakeholders know?' },
      ] },
    }),
    issue('NXS-224', 'Story', 'Write-back of case status', {
      status: ST.prog, assignee: P.chen, updated: ago(4), customfield_10006: 'NXS-102',
      comment: { total: 2, comments: [
        { author: P.eli, created: ago(5), body: 'FYI [~demo.pm], legal wants a review of which fields we write back.' },
        { author: ME, created: ago(4), body: 'Thanks, I set up a review with legal for Thursday.' },
      ] },
    }),
    issue('NXS-265', 'Story', 'Notification channels (email, Slack)', {
      status: ST.todo, assignee: null, updated: ago(2), customfield_10006: 'NXS-105',
      comment: { total: 1, comments: [
        { author: P.fay, created: ago(2), body: '[~demo.pm] are Teams notifications in scope for phase 1? Needed before estimating.' },
      ] },
    }),
  ];

  const assigned = [
    issue('NXS-310', 'Task', 'Write release notes for Account hierarchy beta', {
      status: ST.todo, assignee: ME, duedate: inDays(3), updated: ago(2),
    }),
    issue('NXS-311', 'Task', 'Pricing input for Alerting packaging', {
      status: ST.prog, assignee: ME, duedate: inDays(-1), updated: ago(5),
    }),
  ];

  window.NEXUS_DEMO = { me: ME, epics, pmKeys: PM_KEYS, watchKeys: WATCH_KEYS, children, mentions, assigned };
})();
