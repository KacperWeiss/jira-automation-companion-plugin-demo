// The app window. It asks the local server for the state once a second and shows it. Everything that
// needs no thinking (the example, switching screens, computer / phone) happens here at once; only
// "propose", "build" and "change" go to Claude. Text is always set as text, never as HTML.
'use strict';

const TEXT = {
  en: {
    homeTitle: 'What would you like to see?',
    homeLead: 'Describe an app in plain words and get a mockup you can click through.',
    describeTitle: 'Describe your own app',
    describeLabel: 'What should it do, and for whom?',
    describePlaceholder: 'For example: customers of a bike repair shop book a repair, see the price and get a message when the bike is ready.',
    ideas: ['Booking tennis courts', 'Ordering lunch at the office', 'Reporting a broken street lamp'],
    propose: 'Suggest the screens',
    proposeHint: 'First you get a list of screens. Nothing is built before you agree.',
    exampleTitle: 'See a finished example',
    exampleText: 'Booking a visit at a hair salon: six screens, ready at once.',
    openExample: 'Open the example',
    savedTitle: 'Your mockups',
    jiraTitle: 'Start from a Jira issue',
    jiraText: 'Optional. Claude reads one issue and suggests its screens. The demo never changes anything in Jira.',
    issueLabel: 'Issue key or link',
    jiraConnect: 'Connect Jira',
    jiraSettings: 'Jira settings',
    jiraAddress: 'Jira address',
    jiraEmail: 'Atlassian account e-mail (only for addresses with atlassian.net)',
    jiraSave: 'Save and check',
    jiraClose: 'Close',
    jiraChecking: 'Checking the connection',
    jiraReading: 'Reading the issue',
    jiraUser: (name) => `Connected as ${name}.`,
    tokenFound: 'The token was found in the environment variable JIRA_PAT. It is sent only to this address and is never shown.',
    tokenMissing: 'There is no token yet. Double-click "Jira token - Windows" in the demo folder, then start the demo or Claude Code again.',
    broken: 'cannot be opened',
    proposalKicker: 'Suggested screens',
    proposalLead: 'Each screen also has the versions people usually forget, such as an empty list or an error.',
    assumptionsTitle: 'What was assumed',
    build: 'Build it',
    reviseLabel: 'Or say what to change in the list',
    revise: 'Change the list',
    changeLabel: 'What should change?',
    changePlaceholder: 'For example: add customer reviews to the stylists',
    change: 'Change the mockup',
    desktop: 'Computer',
    mobile: 'Phone',
    clickHint: 'Click the buttons in the mockup to move between screens.',
    fullVersion: 'The full version goes on from here: a specification in Confluence, Jira issues and the order of work.',
    stop: 'Stop',
    toStart: 'Back to start',
    toProposal: 'Back to the suggested screens',
    starting: 'Claude is getting ready',
    connected: 'Claude is ready',
    working: 'Claude is working',
    notListening: 'Claude is not listening',
    offline: 'The session is closed',
    doing: { propose: 'Choosing the screens', build: 'Building the mockup', change: 'Changing the mockup' },
    seconds: (n) => `${n} s`,
    usual: { propose: 'Usually takes less than half a minute.', build: 'Usually takes about a minute, longer for many screens.', change: 'Usually takes about a minute.' },
    slow: 'This takes longer than usual. Look at the Claude Code window: it may be waiting for your permission.',
    queuedTitle: 'Claude does not know about your request yet',
    queued: 'Type /jira-companion-demo:app in Claude Code. The request waits here.',
    offlineText: 'Claude Code was closed, so this window no longer works. Start claude again and type /jira-companion-demo:app. Your mockups are saved.',
    keyTitle: 'Connect Claude with your API key (experimental)',
    keyText: 'The example and your saved mockups work without it. New mockups are made by Claude and paid from your Claude Console account, usually well under one dollar each.',
    keyLabel: 'API key',
    useKey: 'Use this key',
    keySafe: 'The key stays in the memory of this program until you close the window. It is never saved and is sent only to Anthropic.',
    keyWhere: 'Where do I get a key?',
    forgetKey: 'Forget the key',
    needsKey: 'No API key yet',
    cost: (last, total) => `Last request about ${last}, together ${total}`,
    // With an API key there is no Claude Code to look at.
    api: {
      slow: 'This takes longer than usual. You can wait or stop it.',
      offline: 'The demo is closed',
      offlineText: 'The demo program was closed, so this window no longer works. Start the demo again. Your mockups are saved.',
    },
    problems: {
      cancelled: 'You stopped this request.',
      unanswered: 'Claude ended this request without an answer. Try again, or look at the Claude Code window.',
      'key-invalid': 'This API key was not accepted. Enter it again.',
      'no-credit': 'Your Claude Console account has no credit left or has reached its limit.',
      'rate-limited': 'Too many requests at once for this key. Wait a minute and try again.',
      overloaded: 'Claude is overloaded right now. Try again in a moment.',
      offline: 'No connection to Claude. Check the internet connection and try again.',
      refused: 'Claude declined this request. Describe the app in other words.',
      'too-big': 'This mockup became too large. Ask for fewer screens.',
      'not-built': 'Claude did not manage to build a correct mockup. Try again or describe it more simply.',
      'no-mockup': 'This mockup cannot be opened. Its file may have been changed or removed.',
      'api-failed': 'The request did not work.',
      failed: 'That did not work. Try again.',
    },
    errors: {
      busy: 'Claude is still working on the previous request.',
      'no-mockup': 'This mockup cannot be opened. Its file may have been changed or removed.',
      'example-unusable': 'The saved copy of the example is damaged. Remove its folder and try again.',
      'too-long': 'This text is too long.',
      'jira-not-set': 'Connect Jira first.',
      'jira-no-token': 'The address is saved, but there is no token yet.',
      'jira-bad-address': 'This is not a usable address. It starts with https://, for example https://your-company.atlassian.net',
      'jira-bad-email': 'Jira Cloud needs the e-mail of your Atlassian account.',
      'jira-bad-key': 'Give the key of an issue, such as ABC-123, or its link from the connected Jira.',
      'jira-sign-in': 'Jira did not accept the token or the e-mail.',
      'jira-no-access': 'Your Jira account may not see this.',
      'jira-not-found': 'There is no such issue, or your account cannot see it.',
      'jira-unreachable': 'Jira cannot be reached. Check the address, the internet connection and the VPN.',
      'jira-odd-answer': 'This address does not answer like Jira. Check it, including a part such as /jira at its end.',
      'jira-failed': 'Jira had a problem. Try again in a moment.',
      'no-key': 'Enter your API key on the start page first.',
      other: 'That did not work. Try again.',
    },
  },
  pl: {
    homeTitle: 'Co chcesz zobaczyć?',
    homeLead: 'Opisz aplikację zwykłymi słowami, a dostaniesz makietę, którą można przeklikać.',
    describeTitle: 'Opisz własną aplikację',
    describeLabel: 'Co ma robić i dla kogo?',
    describePlaceholder: 'Na przykład: klienci serwisu rowerowego umawiają naprawę, widzą cenę i dostają wiadomość, gdy rower jest gotowy.',
    ideas: ['Rezerwacja kortów tenisowych', 'Zamawianie obiadów w biurze', 'Zgłoszenie zepsutej latarni'],
    propose: 'Zaproponuj ekrany',
    proposeHint: 'Najpierw zobaczysz listę ekranów. Nic nie powstanie bez Twojej zgody.',
    exampleTitle: 'Zobacz gotowy przykład',
    exampleText: 'Umawianie wizyty u fryzjera: sześć ekranów, dostępne od razu.',
    openExample: 'Otwórz przykład',
    savedTitle: 'Twoje makiety',
    jiraTitle: 'Zacznij od zadania w Jirze',
    jiraText: 'Opcjonalnie. Claude czyta jedno zadanie i proponuje do niego ekrany. Demo niczego w Jirze nie zmienia.',
    issueLabel: 'Numer zadania albo link',
    jiraConnect: 'Połącz z Jirą',
    jiraSettings: 'Ustawienia Jiry',
    jiraAddress: 'Adres Jiry',
    jiraEmail: 'E-mail konta Atlassian (tylko przy adresach z atlassian.net)',
    jiraSave: 'Zapisz i sprawdź',
    jiraClose: 'Zamknij',
    jiraChecking: 'Sprawdzam połączenie',
    jiraReading: 'Czytam zadanie',
    jiraUser: (name) => `Połączono jako ${name}.`,
    tokenFound: 'Token został znaleziony w zmiennej środowiskowej JIRA_PAT. Trafia tylko pod ten adres i nigdzie go nie widać.',
    tokenMissing: 'Nie ma jeszcze tokenu. Kliknij dwukrotnie „Jira token - Windows” w folderze demo, a potem uruchom demo albo Claude Code ponownie.',
    broken: 'nie da się otworzyć',
    proposalKicker: 'Proponowane ekrany',
    proposalLead: 'Każdy ekran ma też wersje, o których łatwo zapomnieć, na przykład pustą listę albo błąd.',
    assumptionsTitle: 'Co zostało założone',
    build: 'Zbuduj',
    reviseLabel: 'Albo napisz, co zmienić na liście',
    revise: 'Zmień listę',
    changeLabel: 'Co zmienić?',
    changePlaceholder: 'Na przykład: dodaj opinie klientów przy fryzjerach',
    change: 'Zmień makietę',
    desktop: 'Komputer',
    mobile: 'Telefon',
    clickHint: 'Klikaj przyciski w makiecie, żeby przechodzić między ekranami.',
    fullVersion: 'Pełna wersja idzie dalej: tworzy specyfikację w Confluence, zadania w Jirze i kolejność prac.',
    stop: 'Przerwij',
    toStart: 'Wróć na start',
    toProposal: 'Wróć do proponowanych ekranów',
    starting: 'Claude się przygotowuje',
    connected: 'Claude jest gotowy',
    working: 'Claude pracuje',
    notListening: 'Claude nie słucha',
    offline: 'Sesja jest zamknięta',
    doing: { propose: 'Dobieram ekrany', build: 'Buduję makietę', change: 'Zmieniam makietę' },
    seconds: (n) => `${n} s`,
    usual: { propose: 'Zwykle trwa to mniej niż pół minuty.', build: 'Zwykle trwa to około minuty, przy wielu ekranach dłużej.', change: 'Zwykle trwa to około minuty.' },
    slow: 'To trwa dłużej niż zwykle. Zajrzyj do okna Claude Code: może czekać na Twoją zgodę.',
    queuedTitle: 'Claude jeszcze nie wie o Twojej prośbie',
    queued: 'Wpisz /jira-companion-demo:app w Claude Code. Prośba tu poczeka.',
    offlineText: 'Claude Code został zamknięty, więc to okno już nie działa. Uruchom claude ponownie i wpisz /jira-companion-demo:app. Twoje makiety są zapisane.',
    keyTitle: 'Połącz Claude swoim kluczem API (funkcja eksperymentalna)',
    keyText: 'Przykład i zapisane makiety działają bez klucza. Nowe makiety tworzy Claude, a koszt pokrywa Twoje konto Claude Console, zwykle znacznie poniżej dolara za makietę.',
    keyLabel: 'Klucz API',
    useKey: 'Użyj tego klucza',
    keySafe: 'Klucz zostaje w pamięci tego programu do zamknięcia okna. Nie jest nigdzie zapisywany i trafia tylko do Anthropic.',
    keyWhere: 'Skąd wziąć klucz?',
    forgetKey: 'Zapomnij klucz',
    needsKey: 'Brak klucza API',
    cost: (last, total) => `Ostatnia prośba około ${last}, razem ${total}`,
    api: {
      slow: 'To trwa dłużej niż zwykle. Możesz poczekać albo przerwać.',
      offline: 'Demo jest zamknięte',
      offlineText: 'Program demo został zamknięty, więc to okno już nie działa. Uruchom demo ponownie. Twoje makiety są zapisane.',
    },
    problems: {
      cancelled: 'Ta prośba została przerwana.',
      unanswered: 'Claude zakończył tę prośbę bez odpowiedzi. Spróbuj ponownie albo zajrzyj do okna Claude Code.',
      'key-invalid': 'Ten klucz API nie został przyjęty. Wpisz go ponownie.',
      'no-credit': 'Na Twoim koncie Claude Console skończyły się środki albo osiągnięto limit.',
      'rate-limited': 'Za dużo próśb naraz dla tego klucza. Odczekaj minutę i spróbuj ponownie.',
      overloaded: 'Claude jest teraz przeciążony. Spróbuj ponownie za chwilę.',
      offline: 'Brak połączenia z Claude. Sprawdź internet i spróbuj ponownie.',
      refused: 'Claude odmówił wykonania tej prośby. Opisz aplikację innymi słowami.',
      'too-big': 'Ta makieta zrobiła się za duża. Poproś o mniej ekranów.',
      'not-built': 'Nie udało się zbudować poprawnej makiety. Spróbuj ponownie albo opisz ją prościej.',
      'no-mockup': 'Tej makiety nie da się otworzyć. Jej plik mógł zostać zmieniony albo usunięty.',
      'api-failed': 'Prośba się nie powiodła.',
      failed: 'Nie udało się. Spróbuj ponownie.',
    },
    errors: {
      busy: 'Claude pracuje jeszcze nad poprzednią prośbą.',
      'no-mockup': 'Tej makiety nie da się otworzyć. Jej plik mógł zostać zmieniony albo usunięty.',
      'example-unusable': 'Zapisana kopia przykładu jest uszkodzona. Usuń jej folder i spróbuj ponownie.',
      'too-long': 'Ten tekst jest za długi.',
      'jira-not-set': 'Najpierw połącz się z Jirą.',
      'jira-no-token': 'Adres jest zapisany, ale nie ma jeszcze tokenu.',
      'jira-bad-address': 'Tego adresu nie da się użyć. Zaczyna się od https://, na przykład https://twoja-firma.atlassian.net',
      'jira-bad-email': 'Jira Cloud wymaga adresu e-mail Twojego konta Atlassian.',
      'jira-bad-key': 'Podaj numer zadania, na przykład ABC-123, albo link z połączonej Jiry.',
      'jira-sign-in': 'Jira nie przyjęła tokenu albo adresu e-mail.',
      'jira-no-access': 'Twoje konto w Jirze nie ma do tego dostępu.',
      'jira-not-found': 'Nie ma takiego zadania albo Twoje konto go nie widzi.',
      'jira-unreachable': 'Nie można połączyć się z Jirą. Sprawdź adres, internet i VPN.',
      'jira-odd-answer': 'Ten adres nie odpowiada jak Jira. Sprawdź go, także część na końcu, na przykład /jira.',
      'jira-failed': 'Jira ma chwilowy problem. Spróbuj ponownie za chwilę.',
      'no-key': 'Najpierw wpisz klucz API na stronie startowej.',
      other: 'Nie udało się. Spróbuj ponownie.',
    },
  },
};
const SLOW_SECONDS = { propose: 60, build: 180, change: 120 };
const PHONE = { width: 390, height: 844 };
const DESKTOP_WIDTH = 1280;

const $ = (id) => document.getElementById(id);
let language;
let state;
let view = 'home';
let mockup; // the open mockup: { slug, title, screens }
let changed; // its last change, to reload the preview
let page; // the page shown in the preview
let width = 'desktop';
let seen; // ids already reacted to: { proposal, result }
let failures = 0;
let errorTimer;
let jiraOpen = false; // the settings form is shown
let jiraNote; // the result of the last check: { user } | { code } | { checking } | { reading }

const t = () => TEXT[language];
/** A text that differs when the window works with an API key. */
const byMode = (name) => (state.mode === 'api' && t().api[name]) || t()[name];
const needsKey = () => state.mode === 'api' && !state.hasKey;
const money = (usd) => new Intl.NumberFormat(language, { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' }).format(usd > 0 ? Math.max(usd, 0.01) : 0);

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

async function call(path, body) {
  const res = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const data = res.headers.get('Content-Type')?.startsWith('application/json') ? await res.json() : {};
  if (!res.ok) throw Object.assign(new Error('refused'), { code: data.error ?? 'other' });
  return data;
}

function showError(code) {
  $('error-text').textContent = t().errors[code] ?? t().problems[code] ?? t().errors.other;
  $('error').hidden = false;
  clearTimeout(errorTimer);
  errorTimer = setTimeout(() => { $('error').hidden = true; }, 8000);
}

/** Runs an action of the user; a refusal is shown, never swallowed. */
async function act(action) {
  $('error').hidden = true;
  try {
    await action();
    await poll();
  } catch (err) {
    showError(err.code);
  }
}

// --- what the window shows -------------------------------------------------------------------

function show(name) {
  view = name;
  for (const v of ['home', 'proposal', 'mockup']) $(`view-${v}`).hidden = v !== name;
  $('home').hidden = name === 'home';
  if (name === 'mockup') fitFrame();
}

function setLanguage(value) {
  language = value;
  sessionStorage.setItem('language', value);
  document.documentElement.lang = value;
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = t()[node.dataset.t];
  for (const b of document.querySelectorAll('[data-language]')) b.setAttribute('aria-pressed', String(b.dataset.language === value));
  $('description').placeholder = t().describePlaceholder;
  $('change-text').placeholder = t().changePlaceholder;
  $('ideas').replaceChildren(...t().ideas.map((idea) => {
    const b = el('button', idea);
    b.type = 'button';
    b.addEventListener('click', () => { $('description').value = idea; $('description').focus(); });
    return b;
  }));
}

function renderStatus() {
  const offline = failures >= 3;
  const { listening, started, request } = state;
  const waiting = request?.state === 'queued' && !listening;
  $('status').className = `status ${offline || (started && !listening) ? 'is-off' : listening && !needsKey() ? 'is-on' : ''}`;
  $('status-text').textContent = offline ? byMode('offline') : needsKey() ? t().needsKey : request && !waiting ? t().working : listening ? t().connected : started ? t().notListening : t().starting;

  $('banner').hidden = !offline && !request;
  $('banner').classList.toggle('is-warning', offline || waiting);
  $('banner-spinner').hidden = offline || waiting;
  $('cancel').hidden = offline || !request;
  if (offline) {
    $('banner-title').textContent = byMode('offline');
    $('banner-detail').textContent = byMode('offlineText');
  } else if (request) {
    const slow = request.seconds > SLOW_SECONDS[request.action];
    $('banner-title').textContent = waiting ? t().queuedTitle : `${request.progress ?? t().doing[request.action]} - ${t().seconds(request.seconds)}`;
    $('banner-detail').textContent = waiting ? t().queued : slow ? byMode('slow') : t().usual[request.action];
  }
  for (const b of document.querySelectorAll('.needs-claude')) b.disabled = offline || needsKey() || Boolean(request);
  if (jiraNote?.reading) $('issue-send').disabled = true; // until Jira has answered
  $('example').disabled = offline;
  $('key-form').hidden = !needsKey();
  $('key-send').disabled = offline;
  $('forget-key').hidden = offline || state.mode !== 'api' || !state.hasKey;
  $('cost').hidden = !state.cost.total;
  $('cost').textContent = t().cost(money(state.cost.last), money(state.cost.total));
}

/** Rebuilds a list only when its content changed, so focus and scrolling stay. */
function fill(node, key, build) {
  const now = JSON.stringify([language, key]);
  if (node.dataset.key === now) return false;
  node.dataset.key = now;
  node.replaceChildren(...build());
  return true;
}

function renderLog(node, messages) {
  const added = fill(node, messages.map((m) => m.id), () => messages.map((m) => el('li', m.code ? [t().problems[m.text] ?? t().problems.failed, m.detail].filter(Boolean).join(' ') : m.text, `from-${m.from}`)));
  if (added) node.lastElementChild?.scrollIntoView({ block: 'nearest' });
}

function renderJira() {
  const { url, hasToken } = state.jira;
  $('jira-issue').hidden = jiraOpen || !url;
  $('jira-connect').hidden = jiraOpen || Boolean(url);
  $('jira-settings').hidden = !jiraOpen;
  $('jira-token').textContent = hasToken ? t().tokenFound : t().tokenMissing;
  $('jira-save').disabled = Boolean(jiraNote?.checking);
  const note = $('jira-note');
  note.hidden = !jiraNote;
  if (!jiraNote) return;
  note.textContent = jiraNote.checking ? t().jiraChecking : jiraNote.reading ? t().jiraReading : jiraNote.user ? t().jiraUser(jiraNote.user) : t().errors[jiraNote.code] ?? t().errors.other;
  note.classList.toggle('is-bad', Boolean(jiraNote.code));
}

function openJiraSettings(open) {
  jiraOpen = open;
  jiraNote = undefined;
  if (open) {
    $('jira-url').value = state.jira.url ?? '';
    $('jira-email').value = state.jira.email ?? '';
  }
  renderJira();
}

function renderHome() {
  renderJira();
  $('to-proposal').hidden = !state.proposal;
  $('saved').hidden = !state.mockups.length;
  fill($('saved-list'), state.mockups, () => state.mockups.map((m) => {
    const b = el('button', m.reason ? `${m.slug} (${t().broken})` : m.title);
    b.type = 'button';
    b.disabled = Boolean(m.reason);
    b.addEventListener('click', () => act(() => openMockup(m.slug)));
    const li = el('li');
    li.append(b);
    return li;
  }));
  // Messages without a mockup: a question or a problem before anything was built.
  const general = state.messages.filter((m) => !m.slug);
  renderLog($('home-log'), general.slice(-6));
}

function renderProposal() {
  const { proposal } = state;
  if (!proposal) return;
  renderLog($('proposal-log'), state.messages.filter((m) => !m.slug).slice(-3));
  $('proposal-title').textContent = proposal.title;
  fill($('proposal-screens'), proposal.id, () => proposal.screens.map((s) => {
    const versions = el('div', undefined, 'versions');
    versions.append(...s.versions.map((v) => el('span', v)));
    const li = el('li');
    li.append(el('h2', s.title), el('p', s.purpose), versions);
    return li;
  }));
  $('assumptions').hidden = !proposal.assumptions.length;
  fill($('assumptions-list'), proposal.id, () => proposal.assumptions.map((a) => el('li', a)));
}

function renderMockup() {
  if (!mockup) return;
  $('mockup-title').textContent = mockup.title;
  fill($('pages'), [mockup, page], () => mockup.screens.flatMap((screen) => {
    const open = screen.states.some((s) => s.page === page);
    return screen.states.filter((s, i) => i === 0 || open).map((s, i) => {
      const b = el('button', i === 0 ? screen.title : s.title, i === 0 ? '' : 'version');
      b.type = 'button';
      if (s.page === page) b.setAttribute('aria-current', 'page');
      b.addEventListener('click', () => openPage(s.page));
      return b;
    });
  }));
  renderLog($('mockup-log'), state.messages.filter((m) => m.slug === mockup.slug));
  for (const b of document.querySelectorAll('[data-width]')) {
    b.setAttribute('aria-pressed', String(b.dataset.width === width));
    b.disabled = !screenOf(page)?.widths.includes(b.dataset.width);
  }
}

function render() {
  renderStatus();
  renderHome();
  renderProposal();
  renderMockup();
}

// --- the mockup preview ------------------------------------------------------------------------

const screenOf = (name) => mockup?.screens.find((s) => s.states.some((x) => x.page === name));

function openPage(name) {
  page = name;
  const { widths } = screenOf(name);
  if (!widths.includes(width)) [width] = widths;
  $('frame').src = `/preview/${mockup.slug}/${name}`;
  fitFrame();
  renderMockup();
}

async function openMockup(slug, { keepPage = false } = {}) {
  const loaded = await call(`/api/mockup?slug=${encodeURIComponent(slug)}`);
  const keep = keepPage && loaded.screens.some((s) => s.states.some((x) => x.page === page));
  mockup = loaded;
  changed = state.mockups.find((m) => m.slug === slug)?.changed ?? changed;
  show('mockup');
  openPage(keep ? page : mockup.screens[0].states[0].page);
}

/** The page is laid out at its real size and scaled down, so a computer screen stays a computer screen. */
function fitFrame() {
  const { clientWidth: w, clientHeight: h } = $('canvas');
  if (!w || !h) return;
  const frame = $('frame');
  const scale = width === 'mobile' ? Math.min(1, w / PHONE.width, h / PHONE.height) : Math.min(1, w / DESKTOP_WIDTH);
  const size = width === 'mobile' ? PHONE : { width: Math.max(DESKTOP_WIDTH, w), height: h / scale };
  frame.style.width = `${size.width}px`;
  frame.style.height = `${size.height}px`;
  frame.style.left = `${Math.max(0, (w - size.width * scale) / 2)}px`;
  frame.style.transform = `scale(${scale})`;
}

// A link inside the mockup was clicked: the list on the left follows.
$('frame').addEventListener('load', () => {
  const name = $('frame').contentWindow?.location.pathname.split('/').pop();
  if (!name || name === page || !screenOf(name)) return;
  page = name;
  const { widths } = screenOf(name);
  if (!widths.includes(width)) [width] = widths;
  fitFrame();
  renderMockup();
});

// --- the state, once a second ------------------------------------------------------------------

async function poll() {
  let next;
  try {
    next = await call('/api/state');
    failures = 0;
  } catch {
    failures += 1;
    if (state) renderStatus();
    return;
  }
  state = next;
  if (!language) setLanguage(sessionStorage.getItem('language') ?? state.language);
  if (!seen) {
    seen = { proposal: state.proposal?.id, result: state.result?.id };
    show(state.proposal ? 'proposal' : 'home');
  }
  render();
  if (state.proposal && state.proposal.id !== seen.proposal) {
    seen.proposal = state.proposal.id;
    $('revision').value = '';
    show('proposal');
  }
  if (state.result && state.result.id !== seen.result) {
    seen.result = state.result.id;
    const same = mockup?.slug === state.result.slug;
    await openMockup(state.result.slug, { keepPage: same });
  } else if (view === 'mockup' && mockup) {
    const now = state.mockups.find((m) => m.slug === mockup.slug);
    if (now?.changed && now.changed !== changed) await openMockup(mockup.slug, { keepPage: true });
  }
  // A question instead of the list: it is shown on the start page, next to the description.
  if (view === 'proposal' && !state.proposal) show('home');
}

async function loop() {
  try {
    await poll();
  } catch (err) {
    showError(err.code);
  }
  setTimeout(loop, 1000);
}

// --- the user's actions ------------------------------------------------------------------------

const request = (action, extra = {}) => call('/api/request', { action, language, ...extra });

$('describe').addEventListener('submit', (event) => {
  event.preventDefault();
  act(async () => {
    const text = $('description').value;
    // After a question from Claude the same form is the answer; a new list starts from zero.
    if (state.proposal) await call('/api/start-over', {});
    await request('propose', { text });
    $('description').value = '';
  });
});
$('jira-issue').addEventListener('submit', (event) => {
  event.preventDefault();
  act(async () => {
    jiraNote = { reading: true };
    render();
    try {
      await request('propose', { issue: $('issue').value });
      $('issue').value = '';
    } finally {
      jiraNote = undefined;
      render();
    }
  });
});
$('jira-settings').addEventListener('submit', async (event) => {
  event.preventDefault();
  jiraNote = { checking: true };
  renderJira();
  try {
    jiraNote = { user: (await call('/api/jira', { url: $('jira-url').value, email: $('jira-email').value })).user };
    jiraOpen = false;
  } catch (err) {
    jiraNote = { code: err.code ?? 'other' };
  }
  await poll();
});
$('jira-connect').addEventListener('click', () => openJiraSettings(true));
$('jira-edit').addEventListener('click', () => openJiraSettings(true));
$('jira-close').addEventListener('click', () => openJiraSettings(false));
$('revise').addEventListener('submit', (event) => {
  event.preventDefault();
  act(() => request('propose', { text: $('revision').value }));
});
$('build').addEventListener('click', () => act(() => request('build')));
$('change').addEventListener('submit', (event) => {
  event.preventDefault();
  act(async () => {
    await request('change', { slug: mockup.slug, text: $('change-text').value });
    $('change-text').value = '';
  });
});
$('key-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const key = $('key').value;
  $('key').value = '';
  act(() => call('/api/key', { key }));
});
$('forget-key').addEventListener('click', () => act(() => call('/api/forget-key', {})));
$('example').addEventListener('click', () => act(async () => openMockup((await call('/api/example', { language })).slug)));
$('cancel').addEventListener('click', () => act(() => call('/api/cancel', {})));
$('home').addEventListener('click', () => show('home'));
$('to-proposal').addEventListener('click', () => show('proposal'));
for (const b of document.querySelectorAll('[data-language]')) {
  b.addEventListener('click', () => { setLanguage(b.dataset.language); if (state) render(); });
}
for (const b of document.querySelectorAll('[data-width]')) {
  b.addEventListener('click', () => { width = b.dataset.width; fitFrame(); renderMockup(); });
}
new ResizeObserver(fitFrame).observe($('canvas'));
window.addEventListener('pagehide', () => navigator.sendBeacon('/api/bye', '{}'));

loop();
