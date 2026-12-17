// mockup.json fixtures for the schema / generator tests (not shipped).

/** Text that tries every way out of an HTML text node, attribute, style or URL (AC-safe). */
export const HOSTILE = '<script>alert(1)</script>"><img src=x onerror=alert(1)></style>javascript:url(http://127.0.0.1:9/x)&oacute;\u{2028}ż\'';

/**
 * A valid document that uses every component type at least once and fills every string field
 * through t(defaultText) - t = () => HOSTILE puts hostile text into all of them.
 */
export function fullMockup(t = (s) => s) {
  return {
    version: 1,
    title: t('Shop admin'),
    language: 'en',
    theme: { accent: '#3366CC', font: 'sans', radius: 's', breakpoint: 900 },
    screens: [
      {
        id: 'orders',
        title: t('Orders'),
        widths: ['desktop', 'mobile'],
        height: { mobile: 1200 },
        root: {
          type: 'stack',
          id: 'page',
          style: { direction: 'row', gap: 0, mobile: { direction: 'column' } },
          children: [
            {
              type: 'sidebar',
              id: 'side',
              title: t('Menu'),
              style: { width: 240 },
              children: [{ type: 'nav', items: [{ label: t('Orders'), to: { screen: 'orders' } }, { label: t('Order detail'), to: { screen: 'detail', state: 'default' } }], active: 0 }],
            },
            {
              type: 'section',
              id: 'content',
              title: t('All orders'),
              children: [
                {
                  type: 'header',
                  title: t('Orders header'),
                  children: [
                    { type: 'button', label: t('New order'), variant: 'primary', to: { screen: 'detail' } },
                    { type: 'badge', label: t('Beta'), tone: 'accent' },
                  ],
                },
                { type: 'breadcrumbs', items: [{ label: t('Home') }, { label: t('Orders') }] },
                { type: 'tabs', items: [{ label: t('Open') }, { label: t('Closed'), to: { screen: 'orders', state: 'empty' } }], active: 0 },
                {
                  type: 'grid',
                  id: 'filters',
                  style: { columns: ['2fr', '1fr', 200], gap: 'm', mobile: { columns: 1 } },
                  children: [
                    { type: 'input', label: t('Search'), placeholder: t('Order number'), required: true },
                    { type: 'select', label: t('Status'), options: [t('Any'), t('Paid')], value: t('Any') },
                    { type: 'choice', label: t('Only mine'), variant: 'switch', checked: true },
                  ],
                },
                { type: 'table', id: 'orders-table', columns: [t('Number'), t('Customer'), t('Total')], rows: [[t('1001'), t('Ann'), t('10.00')]], selectable: true, style: { minHeight: 320 } },
                { type: 'text', text: t('Showing recent orders\nsecond line'), variant: 'muted' },
              ],
            },
          ],
        },
        states: [
          { id: 'default', kind: 'default', title: t('Default') },
          { id: 'empty', kind: 'empty', title: t('No orders'), replace: { 'orders-table': { type: 'empty', title: t('No orders yet'), text: t('Create the first order'), action: t('New order') } } },
          { id: 'busy', kind: 'loading', widths: ['desktop'], replace: { 'orders-table': { type: 'loading', variant: 'skeleton', lines: 4 } } },
          { id: 'failed', kind: 'error', replace: { 'orders-table': { type: 'error', title: t('Could not load'), text: t('Try again later'), action: t('Retry') } } },
          {
            id: 'saved',
            kind: 'custom',
            title: t('Saved toast'),
            replace: { filters: null, 'orders-table': { type: 'alert', id: 'orders-table', text: t('Order saved'), tone: 'success', toast: true } },
          },
        ],
      },
      {
        id: 'detail',
        title: t('Order detail'),
        widths: ['desktop'],
        notApplicable: { empty: t('An order always has items'), loading: t('Opened from the loaded list'), error: t('Opened from the loaded list') },
        root: {
          type: 'card',
          id: 'detail-card',
          title: t('Order 1001'),
          style: { maxWidth: '80%', padding: 24, aspectRatio: '16:9', background: 'surface', border: 'thin', borderColor: '#ABC' },
          children: [
            { type: 'heading', text: t('Order 1001'), level: 1 },
            { type: 'image', label: t('Product photo') },
            { type: 'textarea', label: t('Note'), value: t('Leave at the door'), error: t('Too short'), disabled: true },
            { type: 'list', items: [{ label: t('Item A'), meta: t('2 x 5.00'), to: { screen: 'orders' } }, { label: t('Item B') }] },
            { type: 'alert', text: t('Payment pending'), tone: 'warning' },
            { type: 'loading', variant: 'spinner' },
          ],
        },
        states: [
          { id: 'default', kind: 'default' },
          {
            id: 'confirm',
            kind: 'custom',
            title: t('Confirm cancel'),
            replace: {
              'detail-card': {
                type: 'modal',
                id: 'detail-card',
                title: t('Cancel the order?'),
                children: [{ type: 'button', label: t('Cancel order'), variant: 'danger' }, { type: 'button', label: t('Keep it'), variant: 'link', to: { screen: 'detail' } }],
              },
            },
          },
        ],
      },
    ],
  };
}

/**
 * A valid document within LIMITS.maxBytes (compact) whose saved,
 * pretty-printed file is over FILE_MAX_BYTES - 20 screens, each a chain of nested stacks down to the
 * depth limit with the rest of the node budget as tiny text leaves at the deepest level (indentation
 * makes each leaf about 9x longer).
 */
export function deepMockup({ screens = 20, depth = 11, leaves = 289 } = {}) {
  const screen = (i) => {
    let node = { type: 'stack', children: Array.from({ length: leaves }, () => ({ type: 'text', text: 'x' })) };
    for (let k = 1; k < depth; k++) node = { type: 'stack', children: [node] };
    return { id: `s${i}`, title: `Screen ${i}`, widths: ['desktop'], root: node, states: [{ id: 'default', kind: 'default' }] };
  };
  return { version: 1, title: 'Deep', language: 'en', screens: Array.from({ length: screens }, (_, i) => screen(i)) };
}

/**
 * The largest mockup_write result: 20 screens x 8 states (ids of 40 characters, 160 PNGs) and
 * every container with explicit dimensions (desktop and mobile) - far more dimension rows than one
 * tool result holds.
 */
export function wideMockup({ nodes = 40 } = {}) {
  const id = (prefix, i) => `${prefix}${i}`.padEnd(40, 'x');
  const dims = { width: '100%', minWidth: '50%', maxWidth: '100%', height: 400, minHeight: 300, padding: 200, margin: 200, gap: 200 };
  const screen = (i) => ({
    id: id('s', i),
    title: `Screen ${i}`,
    widths: ['desktop'],
    root: { type: 'stack', children: Array.from({ length: nodes }, () => ({ type: 'stack', style: { ...dims, mobile: { ...dims } } })) },
    states: Array.from({ length: 8 }, (_, k) => ({ id: id(`st${i}-`, k), kind: k ? 'custom' : 'default' })),
  });
  return { version: 1, title: 'Wide', language: 'en', screens: Array.from({ length: 20 }, (_, i) => screen(i)) };
}

/** A small valid document (one screen, not a data screen). */
export function smallMockup() {
  return {
    version: 1,
    title: 'Sign in',
    language: 'en',
    screens: [
      {
        id: 'login',
        title: 'Sign in',
        widths: ['desktop'],
        root: {
          type: 'card',
          id: 'form',
          title: 'Sign in',
          style: { maxWidth: 400 },
          children: [
            { type: 'input', label: 'E-mail', placeholder: 'name@example.com' },
            { type: 'button', label: 'Sign in', to: { screen: 'login' } },
          ],
        },
        states: [
          { id: 'default', kind: 'default' },
          { id: 'failed', kind: 'error', title: 'Wrong password', replace: { form: { type: 'alert', text: 'Wrong e-mail or password', tone: 'danger' } } },
        ],
      },
    ],
  };
}
