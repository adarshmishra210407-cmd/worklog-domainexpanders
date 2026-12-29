// WorkLog — IT Agency Daily Work Updates & Admin Review (Supabase Edition)
// Safe DOM rendering only (zero innerHTML with user-supplied data).

const SUPABASE_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/+esm';
const CONFIG_STORAGE_KEY = 'worklog:supabase-config:v1';
const THEME_KEY = 'worklog:color-scheme';
const LAYOUT_KEY = 'worklog:layout-mode';

const STATUS_ORDER = ['done', 'in_progress', 'blocked'];
const STATUS_META = {
  done: { label: 'Done' },
  in_progress: { label: 'In Progress' },
  blocked: { label: 'Blocked' }
};

const REVIEW_META = {
  pending: { label: 'Pending' },
  reviewed: { label: 'Reviewed' },
  needs_attention: { label: 'Needs Attention' }
};

// State
let supabase = null;
let currentConfig = null;
let currentUser = null;
let currentProfile = null;
let profiles = [];
let profileMap = new Map();
let entries = [];
let activeView = 'overview'; // 'overview' | 'team' | 'reports' | 'members' | 'mine'
let layoutMode = loadLayoutMode(); // 'cards' | 'table'
let realtimeChannel = null;
let toastTimer = null;
let pendingConfirmAction = null;
let isSyncing = false;
let lastSyncError = '';
let bootstrapPromise = null;

const $ = (id) => document.getElementById(id);

// Top-level views
const setupView = $('setup-view');
const authView = $('auth-view');
const appView = $('app-view');

// Setup & Auth
const setupForm = $('setup-form');
const setupUrlInput = $('setup-url');
const setupKeyInput = $('setup-key');
const setupError = $('setup-error');
const authHeading = $('auth-heading');
const authSubheading = $('auth-subheading');
const authTabLogin = $('auth-tab-login');
const authTabRequest = $('auth-tab-request');
const loginForm = $('login-form');
const loginError = $('login-error');
const loginSubmitBtn = $('login-submit-btn');
const requestForm = $('request-form');
const requestMessage = $('request-message');
const requestSubmitBtn = $('request-submit-btn');
const changeSupabaseBtn = $('change-supabase-btn');

// Sidebar & Topbar
const sidebar = $('sidebar');
const sidebarBackdrop = $('sidebar-backdrop');
const mobileMenuBtn = $('mobile-menu-btn');
const sidebarCloseBtn = $('sidebar-close-btn');
const navGroupAdminLabel = $('nav-group-admin-label');
const navOverview = $('nav-overview');
const navTeam = $('nav-team');
const navReports = $('nav-reports');
const navMembers = $('nav-members');
const sidebarAddMemberBtn = $('sidebar-add-member-btn');
const navPendingBadge = $('nav-pending-badge');
const navMembersBadge = $('nav-members-badge');

const roleBadge = $('role-badge');
const sidebarUserName = $('sidebar-user-name');
const headerUserSubtitle = $('header-user-subtitle');
const accountBtn = $('account-btn');
const accountInitials = $('account-initials');
const syncStatusBtn = $('sync-status-btn');
const syncStatusText = $('sync-status-text');
const pageTitle = $('page-title');
const pageSubtitle = $('page-subtitle');

// View panes
const overviewView = $('overview-view');
const updatesView = $('updates-view');
const reportsView = $('reports-view');
const membersView = $('members-view');

// Overview elements
const ovApprovalBanner = $('ov-approval-banner');
const ovApprovalTitle = $('ov-approval-title');
const ovCheckinVal = $('ov-checkin-val');
const ovCheckinBar = $('ov-checkin-bar');
const ovCheckinMeta = $('ov-checkin-meta');
const ovHoursVal = $('ov-hours-val');
const ovHoursMeta = $('ov-hours-meta');
const ovReviewVal = $('ov-review-val');
const ovBlockedVal = $('ov-blocked-val');
const ovBlockedMeta = $('ov-blocked-meta');
const ovBoardDate = $('ov-board-date');
const ovCheckinTable = $('ov-checkin-table');
const ovRecentFeed = $('ov-recent-feed');

// Updates view elements
const memberPrompt = $('member-prompt');
const memberPromptTitle = $('member-prompt-title');
const memberPromptDesc = $('member-prompt-desc');
const stat1Label = $('stat-1-label');
const stat2Label = $('stat-2-label');
const stat3Label = $('stat-3-label');
const stat4Label = $('stat-4-label');
const statTodayCount = $('stat-today-count');
const statTodayDate = $('stat-today-date');
const statDoneCount = $('stat-done-count');
const statDoneRate = $('stat-done-rate');
const statActiveCount = $('stat-active-count');
const statBlockedMeta = $('stat-blocked-meta');
const statHoursToday = $('stat-hours-today');
const statHoursMeta = $('stat-hours-meta');

const filterForm = $('filter-form');
const searchInput = $('search-input');
const memberFilter = $('member-filter');
const rangeFilter = $('range-filter');
const dateFilter = $('date-filter');
const statusFilter = $('status-filter');
const reviewFilter = $('review-filter');
const categoryFilter = $('category-filter');
const clearFiltersBtn = $('clear-filters-btn');
const layoutCardsBtn = $('layout-cards-btn');
const layoutTableBtn = $('layout-table-btn');
const updatesContainer = $('updates-container');

// Reports view
const inlineReportScope = $('inline-report-scope');
const inlineReportDate = $('inline-report-date');
const inlineReportDateWrap = $('inline-report-date-wrap');
const inlineReportMember = $('inline-report-member');
const inlineReportFormat = $('inline-report-format');
const memberSummaryGrid = $('member-summary-grid');
const inlineReportPreview = $('inline-report-preview');

// Members view
const pendingApprovalsCard = $('pending-approvals-card');
const pendingApprovalsCount = $('pending-approvals-count');
const pendingApprovalsList = $('pending-approvals-list');
const membersList = $('members-list');
const copyInviteUrlBtn = $('copy-invite-url-btn');
const openCreateMemberBtn = $('open-create-member-btn');

// Entry modal
const entryDialog = $('entry-dialog');
const entryDialogTitle = $('entry-dialog-title');
const entryForm = $('entry-form');
const entryId = $('entry-id');
const entryDate = $('entry-date');
const entryHours = $('entry-hours');
const entryTitle = $('entry-title');
const entryCategory = $('entry-category');
const entryNotes = $('entry-notes');
const entryBlockers = $('entry-blockers');
const entryNext = $('entry-next');
const entryDateError = $('entry-date-error');
const entryTitleError = $('entry-title-error');
const entrySaveBtn = $('entry-save-btn');

// Review modal
const reviewDialog = $('review-dialog');
const reviewForm = $('review-form');
const reviewEntryId = $('review-entry-id');
const reviewSummaryBox = $('review-summary-box');
const reviewComment = $('review-comment');
const reviewSaveBtn = $('review-save-btn');

// Quick Report modal
const reportDialog = $('report-dialog');
const reportScope = $('report-scope');
const reportDate = $('report-date');
const reportDateWrap = $('report-date-wrap');
const reportMemberWrap = $('report-member-wrap');
const reportMember = $('report-member');
const reportPreview = $('report-preview');

// Create Member modal
const createMemberDialog = $('create-member-dialog');
const createMemberForm = $('create-member-form');
const createMemberFields = $('create-member-fields');
const createMemberSuccess = $('create-member-success');
const cmName = $('cm-name');
const cmDept = $('cm-dept');
const cmEmail = $('cm-email');
const cmPassword = $('cm-password');
const cmGenPwBtn = $('cm-gen-pw-btn');
const cmError = $('cm-error');
const cmSubmitBtn = $('cm-submit-btn');
const cmCredsText = $('cm-creds-text');
const cmCopyCredsBtn = $('cm-copy-creds-btn');
const cmCreateAnotherBtn = $('cm-create-another-btn');

// Reset Password modal
const resetPwDialog = $('reset-pw-dialog');
const resetPwForm = $('reset-pw-form');
const rpUserId = $('rp-user-id');
const rpMemberLabel = $('rp-member-label');
const rpPassword = $('rp-password');
const rpGenPwBtn = $('rp-gen-pw-btn');
const rpError = $('rp-error');
const rpSuccess = $('rp-success');
const rpCredsText = $('rp-creds-text');
const rpCopyCredsBtn = $('rp-copy-creds-btn');
const rpSubmitBtn = $('rp-submit-btn');

// Account modal
const accountDialog = $('account-dialog');
const profileForm = $('profile-form');
const profileNameInput = $('profile-name');
const profileDeptInput = $('profile-dept');
const profileMeta = $('profile-meta');
const connectionMeta = $('connection-meta');
const themeSystemLabel = $('theme-system-label');

// Confirm & Toast
const confirmDialog = $('confirm-dialog');
const confirmDialogTitle = $('confirm-dialog-title');
const confirmDialogMessage = $('confirm-dialog-message');
const confirmDialogOk = $('confirm-dialog-ok');
const toastEl = $('toast');

// ---------- Helpers ----------
const isAdmin = () => currentProfile?.role === 'admin';

function loadLayoutMode() {
  try {
    return localStorage.getItem(LAYOUT_KEY) === 'table' ? 'table' : 'cards';
  } catch (_) {
    return 'cards';
  }
}

function setLayoutMode(mode) {
  layoutMode = mode === 'table' ? 'table' : 'cards';
  try {
    localStorage.setItem(LAYOUT_KEY, layoutMode);
  } catch (_) {}
  layoutCardsBtn.classList.toggle('is-active', layoutMode === 'cards');
  layoutTableBtn.classList.toggle('is-active', layoutMode === 'table');
  renderUpdatesView();
}

function getGreeting() {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

function toLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseLocalDate(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDays(dateStr, delta) {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + delta);
  return toLocalDateStr(d);
}

function formatDisplayDate(dateStr) {
  const today = toLocalDateStr();
  const yesterday = addDays(today, -1);
  const d = parseLocalDate(dateStr);
  const pretty = d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  if (dateStr === today) return `Today — ${pretty}`;
  if (dateStr === yesterday) return `Yesterday — ${pretty}`;
  return pretty;
}

function formatShortDate(dateStr) {
  return parseLocalDate(dateStr).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

function formatHours(val) {
  const n = Number(val) || 0;
  if (n === 0) return '0h';
  return Number.isInteger(n) ? `${n}h` : `${n.toFixed(2).replace(/0$/, '')}h`;
}

function getInitials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getProfileName(userId) {
  const p = profileMap.get(userId);
  return p?.full_name || p?.email || 'Team Member';
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 2800);
}

function setSyncState(state, label) {
  syncStatusBtn.classList.remove('is-linked', 'is-error');
  if (state === 'ok') syncStatusBtn.classList.add('is-linked');
  if (state === 'error') syncStatusBtn.classList.add('is-error');
  syncStatusText.textContent = label;
}

function showAlert(el, message, isSuccess = false) {
  el.textContent = message;
  el.classList.toggle('is-success', isSuccess);
  el.hidden = !message;
}

function switchTopView(view) {
  setupView.hidden = view !== 'setup';
  authView.hidden = view !== 'auth';
  appView.hidden = view !== 'app';
}

function makeSvgIcon(pathData) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of pathData) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

// ---------- Mobile Sidebar ----------
function openSidebar() {
  sidebar.classList.add('is-open');
  sidebarBackdrop.hidden = false;
}
function closeSidebar() {
  sidebar.classList.remove('is-open');
  sidebarBackdrop.hidden = true;
}
mobileMenuBtn.addEventListener('click', openSidebar);
sidebarCloseBtn.addEventListener('click', closeSidebar);
sidebarBackdrop.addEventListener('click', closeSidebar);

// ---------- Theme ----------
const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
const systemDarkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function getStoredTheme() {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch (_) {
    return null;
  }
}
function getEffectiveTheme() {
  return getStoredTheme() ?? (systemDarkQuery.matches ? 'dark' : 'light');
}
function syncThemeUI() {
  const stored = getStoredTheme();
  colorSchemeMeta.content = stored ?? 'light dark';
  const nextLabel = getEffectiveTheme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  document.querySelectorAll('.js-theme-toggle').forEach((btn) => {
    btn.title = nextLabel;
    btn.setAttribute('aria-label', nextLabel);
  });
  const sysNow = systemDarkQuery.matches ? 'dark' : 'light';
  themeSystemLabel.textContent = `System (${sysNow})`;
  const radio = accountDialog.querySelector(`input[name="themePreference"][value="${stored ?? 'system'}"]`);
  if (radio) radio.checked = true;
}
function setThemePreference(pref) {
  try {
    if (pref === 'light' || pref === 'dark') localStorage.setItem(THEME_KEY, pref);
    else localStorage.removeItem(THEME_KEY);
  } catch (_) {}
  syncThemeUI();
}
document.querySelectorAll('.js-theme-toggle').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = getEffectiveTheme() === 'dark' ? 'light' : 'dark';
    const sysNow = systemDarkQuery.matches ? 'dark' : 'light';
    setThemePreference(target === sysNow ? 'system' : target);
  });
});
accountDialog.querySelectorAll('input[name="themePreference"]').forEach((radio) => {
  radio.addEventListener('change', (e) => { if (e.target.checked) setThemePreference(e.target.value); });
});
systemDarkQuery.addEventListener('change', syncThemeUI);

// ---------- Dialog Helpers ----------
document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const dlg = $(btn.dataset.closeDialog);
    if (dlg && dlg.open) dlg.close();
  });
});

if (!('closedBy' in HTMLDialogElement.prototype)) {
  const outside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
    dialog.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e, dialog)) dialog.close(); });
  }
}

function askConfirm({ title, message, okLabel = 'Confirm' }) {
  confirmDialogTitle.textContent = title;
  confirmDialogMessage.textContent = message;
  confirmDialogOk.textContent = okLabel;
  return new Promise((resolve) => {
    pendingConfirmAction = resolve;
    confirmDialog.showModal();
  });
}
confirmDialog.addEventListener('close', () => {
  const result = confirmDialog.returnValue;
  confirmDialog.returnValue = '';
  if (pendingConfirmAction) {
    const fn = pendingConfirmAction;
    pendingConfirmAction = null;
    fn(result === 'confirm');
  }
});

// Password toggles
document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = $(btn.dataset.togglePassword);
    if (!input) return;
    const isHidden = input.type === 'password';
    input.type = isHidden ? 'text' : 'password';
    btn.textContent = isHidden ? 'Hide' : 'Show';
    btn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
  });
});

// ---------- Supabase Config & Init ----------
function loadSavedConfig() {
  const fromFile = window.WORKLOG_CONFIG || {};
  if (fromFile.supabaseUrl && fromFile.supabaseKey) {
    return {
      supabaseUrl: String(fromFile.supabaseUrl).trim(),
      supabaseKey: String(fromFile.supabaseKey).trim(),
      source: 'config.js'
    };
  }
  try {
    const parsed = JSON.parse(localStorage.getItem(CONFIG_STORAGE_KEY) || 'null');
    if (parsed?.supabaseUrl && parsed?.supabaseKey) {
      return {
        supabaseUrl: String(parsed.supabaseUrl).trim(),
        supabaseKey: String(parsed.supabaseKey).trim(),
        source: 'browser'
      };
    }
  } catch (_) {}
  return null;
}

function validateSupabaseConfig(url, key) {
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch (_) {
    return 'Please enter a valid Supabase Project URL (https://xxxx.supabase.co).';
  }
  if (parsedUrl.protocol !== 'https:') return 'Supabase Project URL must start with https://.';
  if (!key || key.length < 20) return 'Please enter a valid Publishable key or anon key.';
  if (key.startsWith('sb_secret_')) return 'Never use a secret key (sb_secret_...) in the browser!';
  if (key.startsWith('eyJ')) {
    try {
      const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload?.role === 'service_role') return 'Never use a service_role key in the browser!';
    } catch (_) {}
  }
  return null;
}

async function initSupabase(config) {
  currentConfig = config;
  const mod = await import(SUPABASE_CDN);
  supabase = mod.createClient(config.supabaseUrl, config.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true }
  });

  supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === 'SIGNED_OUT' || !session?.user) {
      cleanupRealtime();
      currentUser = null;
      currentProfile = null;
      profiles = [];
      profileMap = new Map();
      entries = [];
      switchTopView('auth');
      return;
    }
    if (event === 'SIGNED_IN' && currentUser?.id !== session.user.id) {
      currentUser = session.user;
      await bootstrapWorkspace();
    }
  });

  const { data, error } = await supabase.auth.getSession();
  if (error) {
    console.error(error);
    switchTopView('auth');
    return;
  }
  if (data?.session?.user) {
    currentUser = data.session.user;
    await bootstrapWorkspace();
  } else {
    switchTopView('auth');
  }
}

setupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  showAlert(setupError, '');
  const url = setupUrlInput.value.trim().replace(/\/+$/, '');
  const key = setupKeyInput.value.trim();
  const msg = validateSupabaseConfig(url, key);
  if (msg) {
    showAlert(setupError, msg);
    return;
  }
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify({ supabaseUrl: url, supabaseKey: key }));
    await initSupabase({ supabaseUrl: url, supabaseKey: key, source: 'browser' });
    showToast('Connected to Supabase!');
  } catch (err) {
    console.error(err);
    showAlert(setupError, 'Could not connect. Check internet connection and URL.');
  }
});

function openProjectReset() {
  if (accountDialog.open) accountDialog.close();
  setupUrlInput.value = currentConfig?.supabaseUrl || '';
  setupKeyInput.value = '';
  showAlert(setupError, '');
  switchTopView('setup');
}

changeSupabaseBtn.addEventListener('click', openProjectReset);
$('reset-supabase-btn').addEventListener('click', async () => {
  const ok = await askConfirm({
    title: 'Change Supabase Project?',
    message: 'You will be signed out of the current project in this browser.',
    okLabel: 'Change'
  });
  if (!ok) return;
  try { if (supabase) await supabase.auth.signOut(); } catch (_) {}
  try { localStorage.removeItem(CONFIG_STORAGE_KEY); } catch (_) {}
  openProjectReset();
});

// ---------- Auth (Sign In + New Member Request) ----------
function setAuthTab(mode) {
  const isLogin = mode === 'login';
  authTabLogin.classList.toggle('is-active', isLogin);
  authTabLogin.setAttribute('aria-selected', String(isLogin));
  authTabRequest.classList.toggle('is-active', !isLogin);
  authTabRequest.setAttribute('aria-selected', String(!isLogin));
  loginForm.hidden = !isLogin;
  requestForm.hidden = isLogin;
  authHeading.textContent = isLogin ? 'Sign in to WorkLog' : 'Request Team Access';
  authSubheading.textContent = isLogin
    ? 'Enter your work email and password, or request access as a new member.'
    : 'Fill in your details. Once Admin approves, your ID & password will activate.';
  showAlert(loginError, '');
  showAlert(requestMessage, '');
}

authTabLogin.addEventListener('click', () => setAuthTab('login'));
authTabRequest.addEventListener('click', () => setAuthTab('request'));

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  showAlert(loginError, '');
  const email = $('login-email').value.trim();
  const password = $('login-password').value;
  if (!email || !password) {
    showAlert(loginError, 'Please enter both email and password.');
    return;
  }
  loginSubmitBtn.disabled = true;
  loginSubmitBtn.textContent = 'Signing in…';
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  loginSubmitBtn.disabled = false;
  loginSubmitBtn.textContent = 'Sign In';
  if (error) {
    const rawMsg = error.message || 'Invalid email or password.';
    const friendly = /banned/i.test(rawMsg)
      ? 'Your account is pending Admin approval (or disabled). Please contact your Admin.'
      : rawMsg;
    showAlert(loginError, friendly);
    return;
  }
  if (data?.user) {
    currentUser = data.user;
    await bootstrapWorkspace();
  }
});

requestForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  showAlert(requestMessage, '');
  const fullName = $('req-name').value.trim();
  const department = $('req-dept').value.trim();
  const phone = $('req-phone').value.trim();
  const dob = $('req-dob').value;
  const email = $('req-email').value.trim().toLowerCase();
  const password = $('req-password').value;

  if (!fullName) { showAlert(requestMessage, 'Please enter your full name.'); return; }
  if (phone.replace(/\D/g, '').length < 8) { showAlert(requestMessage, 'Please enter a valid mobile number.'); return; }
  if (!dob) { showAlert(requestMessage, 'Please select your Date of Birth.'); return; }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showAlert(requestMessage, 'Please enter a valid Gmail or work email.'); return; }
  if (password.length < 6) { showAlert(requestMessage, 'Password must be at least 6 characters.'); return; }

  requestSubmitBtn.disabled = true;
  requestSubmitBtn.textContent = 'Sending request…';
  try {
    const { data, error } = await supabase.functions.invoke('member-request', {
      body: { fullName, department, phone, dob, email, password }
    });
    if (error) {
      let msg = error.message || 'Could not submit request.';
      let status = error.context?.status;
      try {
        if (error.context && typeof error.context.json === 'function') {
          const body = await error.context.json();
          if (body?.error) msg = body.error;
          else if (body?.message) msg = body.message;
        }
      } catch (_) {}
      if (status === 404 || /not found/i.test(msg)) {
        msg = 'Edge Function "member-request" not found (404). Deploy it in Supabase Dashboard -> Edge Functions with exact name: member-request.';
      } else if (/failed to send/i.test(msg)) {
        msg = 'Could not reach Edge Function "member-request". Make sure it is deployed AND "Verify JWT" is turned OFF in its Settings.';
      } else if (status) {
        msg = `${msg} (HTTP ${status})`;
      }
      throw new Error(msg);
    }
    if (data?.error) throw new Error(data.error);
    requestForm.reset();
    showAlert(
      requestMessage,
      data?.message || 'Request sent! Once Admin approves your request, you can sign in with this Email & Password.',
      true
    );
  } catch (err) {
    showAlert(requestMessage, err.message || 'Could not send request.');
  } finally {
    requestSubmitBtn.disabled = false;
    requestSubmitBtn.textContent = 'Send Request for Admin Approval';
  }
});

// ---------- Data Loading & Realtime ----------
async function bootstrapWorkspace() {
  if (bootstrapPromise) return bootstrapPromise;
  bootstrapPromise = (async () => {
    setSyncState('ok', 'Loading…');
    const ok = await refreshAllData();
    if (!ok) {
      // Never leave the user on a blank app shell — show exact error clearly on login screen!
      switchTopView('auth');
      showAlert(
        loginError,
        lastSyncError || 'Could not load your profile from Supabase. Please check that supabase/schema.sql has been run and try again.'
      );
      return;
    }
    switchTopView('app');
    activeView = isAdmin() ? 'overview' : 'mine';
    layoutCardsBtn.classList.toggle('is-active', layoutMode === 'cards');
    layoutTableBtn.classList.toggle('is-active', layoutMode === 'table');
    applyRoleLayout();
    setupRealtime();
    render();
  })();
  try {
    await bootstrapPromise;
  } finally {
    bootstrapPromise = null;
  }
}

async function refreshAllData(showSuccessToast = false) {
  if (!supabase || !currentUser || isSyncing) return false;
  isSyncing = true;
  lastSyncError = '';
  setSyncState('ok', 'Syncing…');
  try {
    // Try loading extended columns (phone, dob, approval_status); fall back cleanly if migration not yet run
    let { data: profileRows, error: profErr } = await supabase
      .from('profiles')
      .select('id, email, full_name, department, phone, dob, role, is_active, approval_status, created_at')
      .order('full_name', { ascending: true });
    if (profErr && /column .* does not exist/i.test(profErr.message || '')) {
      ({ data: profileRows, error: profErr } = await supabase
        .from('profiles')
        .select('id, email, full_name, department, role, is_active, created_at')
        .order('full_name', { ascending: true }));
    }
    if (profErr) throw profErr;

    profiles = (profileRows || []).map((p) => ({
      ...p,
      phone: p.phone || '',
      dob: p.dob || null,
      approval_status: p.approval_status || 'approved'
    }));
    profileMap = new Map(profiles.map((p) => [p.id, p]));
    currentProfile = profileMap.get(currentUser.id) || null;
    if (!currentProfile) {
      throw new Error(
        `Profile row missing for ${currentUser.email}. Run the Admin promotion SQL in Supabase SQL Editor so your account is linked as Admin.`
      );
    }

    const { data: updateRows, error: updErr } = await supabase
      .from('work_updates')
      .select('*')
      .order('work_date', { ascending: false })
      .order('updated_at', { ascending: false });
    if (updErr) throw updErr;

    entries = (updateRows || []).map((r) => ({ ...r, hours: Number(r.hours) || 0 }));
    setSyncState('ok', 'Live Sync');
    if (showSuccessToast) showToast('Synced latest updates.');
    return true;
  } catch (err) {
    console.error('[WorkLog sync error]', err);
    lastSyncError = err?.message || 'Could not sync with Supabase.';
    setSyncState('error', 'Sync Error');
    showToast(lastSyncError);
    return false;
  } finally {
    isSyncing = false;
  }
}

function setupRealtime() {
  cleanupRealtime();
  if (!supabase || !currentUser) return;
  realtimeChannel = supabase
    .channel('worklog-agency-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'work_updates' }, () => {
      refreshAllData().then(() => { updateNavBadges(); render(); });
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => {
      refreshAllData().then(() => { applyRoleLayout(); render(); });
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') setSyncState('ok', 'Live Sync');
    });
}

function cleanupRealtime() {
  if (realtimeChannel && supabase) {
    supabase.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }
}

// ---------- Navigation & Role Layout ----------
function updateNavBadges() {
  const admin = isAdmin();
  if (!admin) {
    navPendingBadge.hidden = true;
    navMembersBadge.hidden = true;
    return;
  }
  const pendingCount = entries.filter((e) => e.review_status === 'pending').length;
  navPendingBadge.textContent = String(pendingCount);
  navPendingBadge.hidden = pendingCount === 0;

  const pendingApprovals = profiles.filter((p) => p.approval_status === 'pending').length;
  const activeCount = profiles.filter((p) => p.is_active && p.approval_status !== 'pending').length;
  navMembersBadge.textContent = pendingApprovals > 0 ? `${pendingApprovals} new` : String(activeCount);
  navMembersBadge.classList.toggle('is-subtle', pendingApprovals === 0);
  navMembersBadge.hidden = pendingApprovals === 0 && activeCount === 0;
}

function setActiveView(view) {
  if (!isAdmin() && view !== 'mine') view = 'mine';
  activeView = view;
  closeSidebar();
  applyRoleLayout();
  render();
}

function applyRoleLayout() {
  const admin = isAdmin();
  const name = currentProfile?.full_name || currentUser?.email || 'User';
  const dept = currentProfile?.department || (admin ? 'Admin' : 'Team Member');

  sidebarUserName.textContent = name;
  headerUserSubtitle.textContent = dept;
  accountInitials.textContent = getInitials(name);
  roleBadge.textContent = admin ? 'Admin' : 'Member';
  roleBadge.classList.toggle('is-admin', admin);

  navGroupAdminLabel.hidden = !admin;
  navOverview.hidden = !admin;
  navTeam.hidden = !admin;
  navReports.hidden = !admin;
  navMembers.hidden = !admin;
  sidebarAddMemberBtn.hidden = !admin;
  reportMemberWrap.hidden = !admin;

  if (!admin && activeView !== 'mine') activeView = 'mine';

  document.querySelectorAll('.view-tab').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === activeView);
  });

  // Update topbar title & subtitle
  const firstName = name.split(/\s+/)[0];
  const titles = {
    overview: [`${getGreeting()}, ${firstName}`, formatDisplayDate(toLocalDateStr())],
    team: ['Team Updates', 'Review daily deliverables across your agency'],
    reports: ['Reports', 'Export member-wise daily, weekly & monthly summaries'],
    members: ['Team Members', 'Manage logins, passwords, roles & access'],
    mine: ['My Updates', `${getGreeting()}, ${firstName} — ${formatShortDate(toLocalDateStr())}`]
  };
  const [t, s] = titles[activeView] || titles.mine;
  pageTitle.textContent = t;
  pageSubtitle.textContent = s;

  updateNavBadges();
}

document.querySelectorAll('.view-tab').forEach((btn) => {
  btn.addEventListener('click', () => setActiveView(btn.dataset.view));
});

// ---------- Admin Overview View ----------
function renderOverviewView() {
  if (!isAdmin()) return;
  const today = toLocalDateStr();
  const weekStart = addDays(today, -6);
  const activeTeam = profiles.filter((p) => p.is_active && p.approval_status !== 'pending');
  const pendingRequests = profiles.filter((p) => p.approval_status === 'pending');

  ovApprovalBanner.hidden = pendingRequests.length === 0;
  if (pendingRequests.length > 0) {
    ovApprovalTitle.textContent = `${pendingRequests.length} new member request${pendingRequests.length === 1 ? '' : 's'} waiting for approval`;
  }
  const todayEntries = entries.filter((e) => e.work_date === today);
  const submittedIds = new Set(todayEntries.map((e) => e.user_id));
  const checkedIn = activeTeam.filter((p) => submittedIds.has(p.id)).length;
  const pct = activeTeam.length ? Math.round((checkedIn / activeTeam.length) * 100) : 0;

  const hoursToday = todayEntries.reduce((s, e) => s + e.hours, 0);
  const hoursWeek = entries.filter((e) => e.work_date >= weekStart && e.work_date <= today).reduce((s, e) => s + e.hours, 0);
  const pendingReview = entries.filter((e) => e.review_status === 'pending').length;
  const blockersToday = entries.filter((e) => e.status === 'blocked').length;

  ovCheckinVal.textContent = `${checkedIn} / ${activeTeam.length}`;
  ovCheckinBar.style.width = `${pct}%`;
  ovCheckinMeta.textContent = activeTeam.length - checkedIn === 0 ? 'Everyone checked in!' : `${activeTeam.length - checkedIn} pending today`;

  ovHoursVal.textContent = formatHours(hoursToday);
  ovHoursMeta.textContent = `${formatHours(hoursWeek)} logged last 7 days`;

  ovReviewVal.textContent = String(pendingReview);
  ovBlockedVal.textContent = String(blockersToday);
  ovBlockedMeta.textContent = blockersToday === 0 ? 'Everything moving smoothly' : `${blockersToday} task(s) need attention`;
  ovBoardDate.textContent = formatDisplayDate(today);

  // Check-in board
  const boardFrag = document.createDocumentFragment();
  if (activeTeam.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'card-desc';
    empty.textContent = 'No active team members yet. Create IDs in Team Members.';
    boardFrag.appendChild(empty);
  } else {
    for (const member of activeTeam) {
      const mToday = todayEntries.filter((e) => e.user_id === member.id);
      const didSubmit = mToday.length > 0;
      const hrs = mToday.reduce((s, e) => s + e.hours, 0);

      const row = document.createElement('div');
      row.className = 'checkin-row';
      row.addEventListener('click', () => {
        memberFilter.value = member.id;
        rangeFilter.value = 'today';
        setActiveView('team');
      });

      const person = document.createElement('div');
      person.className = 'checkin-person';
      const av = document.createElement('span');
      av.className = 'member-avatar is-lg';
      av.textContent = getInitials(member.full_name);
      const text = document.createElement('div');
      const n = document.createElement('div');
      n.className = 'checkin-name';
      n.textContent = member.full_name;
      const d = document.createElement('div');
      d.className = 'checkin-dept';
      d.textContent = member.department || (member.role === 'admin' ? 'Admin' : 'Team Member');
      text.append(n, d);
      person.append(av, text);

      const right = document.createElement('div');
      right.className = 'checkin-right';
      if (didSubmit && hrs > 0) {
        const hBadge = document.createElement('span');
        hBadge.className = 'badge badge-neutral tabular';
        hBadge.textContent = formatHours(hrs);
        right.appendChild(hBadge);
      }
      const st = document.createElement('span');
      st.className = `badge ${didSubmit ? 'badge-done' : 'badge-review-needs_attention'}`;
      st.textContent = didSubmit ? `${mToday.length} submitted` : 'Pending';
      right.appendChild(st);

      row.append(person, right);
      boardFrag.appendChild(row);
    }
  }
  ovCheckinTable.replaceChildren(boardFrag);

  // Recent team updates (up to 6)
  const recentFrag = document.createDocumentFragment();
  const recent = entries.slice(0, 6);
  if (recent.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'card-desc';
    empty.textContent = 'No updates logged yet. Once members post daily work, they appear live here.';
    recentFrag.appendChild(empty);
  } else {
    for (const e of recent) {
      const item = document.createElement('article');
      item.className = 'compact-item';

      const top = document.createElement('div');
      top.className = 'compact-top';
      const auth = document.createElement('span');
      auth.className = 'compact-author';
      auth.textContent = getProfileName(e.user_id);
      const dt = document.createElement('span');
      dt.className = 'compact-date';
      dt.textContent = e.work_date === today ? 'Today' : formatShortDate(e.work_date);
      top.append(auth, dt);

      const title = document.createElement('p');
      title.className = 'compact-title';
      title.textContent = e.title;

      const foot = document.createElement('div');
      foot.className = 'compact-foot';
      const badges = document.createElement('div');
      badges.className = 'entry-badges';
      const sBadge = document.createElement('span');
      sBadge.className = `badge badge-${e.status}`;
      sBadge.textContent = STATUS_META[e.status]?.label || e.status;
      badges.appendChild(sBadge);
      if (e.category) {
        const cBadge = document.createElement('span');
        cBadge.className = 'badge badge-category';
        cBadge.textContent = e.category;
        badges.appendChild(cBadge);
      }
      const rBtn = document.createElement('button');
      rBtn.type = 'button';
      rBtn.className = `btn btn-xs ${e.review_status === 'pending' ? 'btn-primary' : 'btn-secondary'}`;
      rBtn.textContent = e.review_status === 'pending' ? 'Review' : REVIEW_META[e.review_status]?.label || 'Reviewed';
      rBtn.addEventListener('click', () => openReviewModal(e));

      foot.append(badges, rBtn);
      item.append(top, title, foot);
      recentFrag.appendChild(item);
    }
  }
  ovRecentFeed.replaceChildren(recentFrag);
}

$('ov-pending-card').addEventListener('click', () => {
  resetFilterValues();
  reviewFilter.value = 'pending';
  setActiveView('team');
});
$('ov-blocked-card').addEventListener('click', () => {
  resetFilterValues();
  statusFilter.value = 'blocked';
  setActiveView('team');
});
$('ov-see-all-btn').addEventListener('click', () => {
  resetFilterValues();
  setActiveView('team');
});
$('ov-review-approvals-btn').addEventListener('click', () => setActiveView('members'));
$('ov-copy-report-btn').addEventListener('click', () => {
  const text = buildReportText({ scope: 'day', baseDate: toLocalDateStr(), targetMemberId: 'all', format: 'whatsapp' });
  copyToClipboard(text, "Today's team report copied!");
});

// ---------- Filtering & Stats ----------
function getViewBaseEntries() {
  if (activeView === 'mine' || !isAdmin()) {
    return entries.filter((e) => e.user_id === currentUser?.id);
  }
  return entries;
}

function getFilteredEntries() {
  const base = getViewBaseEntries();
  const q = searchInput.value.trim().toLowerCase();
  const member = isAdmin() && activeView === 'team' ? memberFilter.value : 'all';
  const range = rangeFilter.value;
  const customDate = dateFilter.value;
  const status = statusFilter.value;
  const review = reviewFilter.value;
  const category = categoryFilter.value;

  const today = toLocalDateStr();
  const yesterday = addDays(today, -1);
  const weekStart = addDays(today, -6);
  const monthPrefix = today.slice(0, 7);

  return base.filter((entry) => {
    if (member !== 'all' && entry.user_id !== member) return false;
    if (range === 'today' && entry.work_date !== today) return false;
    if (range === 'yesterday' && entry.work_date !== yesterday) return false;
    if (range === 'week' && (entry.work_date < weekStart || entry.work_date > today)) return false;
    if (range === 'month' && !entry.work_date.startsWith(monthPrefix)) return false;
    if (range === 'custom' && customDate && entry.work_date !== customDate) return false;
    if (status !== 'all' && entry.status !== status) return false;
    if (review !== 'all' && entry.review_status !== review) return false;
    if (category !== 'all' && entry.category !== category) return false;
    if (q) {
      const hay = [
        getProfileName(entry.user_id),
        entry.title,
        entry.category,
        entry.notes,
        entry.blockers,
        entry.next_plan,
        entry.admin_comment,
        entry.work_date
      ].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function calculateStreak(userEntries) {
  const dates = new Set(userEntries.map((e) => e.work_date));
  const today = toLocalDateStr();
  let cursor = dates.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (dates.has(cursor)) { streak += 1; cursor = addDays(cursor, -1); }
  return streak;
}

function updateFilterDropdowns() {
  const prevMember = memberFilter.value;
  const sorted = profiles.filter((p) => p.approval_status !== 'pending').sort((a, b) => a.full_name.localeCompare(b.full_name));

  const mFrag = document.createDocumentFragment();
  const allOpt = document.createElement('option');
  allOpt.value = 'all';
  allOpt.textContent = 'All Members';
  mFrag.appendChild(allOpt);
  for (const p of sorted) {
    const o = document.createElement('option');
    o.value = p.id;
    o.textContent = p.full_name;
    mFrag.appendChild(o);
  }
  memberFilter.replaceChildren(mFrag);
  memberFilter.value = sorted.some((p) => p.id === prevMember) ? prevMember : 'all';

  for (const sel of [reportMember, inlineReportMember]) {
    const prev = sel.value;
    const f = document.createDocumentFragment();
    const whole = document.createElement('option');
    whole.value = 'all';
    whole.textContent = 'Whole Team (Member-wise)';
    f.appendChild(whole);
    for (const p of sorted) {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.department ? `${p.full_name} (${p.department})` : p.full_name;
      f.appendChild(o);
    }
    sel.replaceChildren(f);
    sel.value = sorted.some((p) => p.id === prev) ? prev : 'all';
  }

  const prevCat = categoryFilter.value;
  const cats = [...new Set(entries.map((e) => e.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const cFrag = document.createDocumentFragment();
  const allCat = document.createElement('option');
  allCat.value = 'all';
  allCat.textContent = 'All Projects';
  cFrag.appendChild(allCat);
  for (const c of cats) {
    const o = document.createElement('option');
    o.value = c;
    o.textContent = c;
    cFrag.appendChild(o);
  }
  categoryFilter.replaceChildren(cFrag);
  categoryFilter.value = cats.includes(prevCat) ? prevCat : 'all';

  const defaults = ['Frontend', 'Backend / API', 'UI / UX Design', 'Mobile App', 'QA / Testing', 'DevOps', 'Client Meeting', 'SEO / Marketing'];
  const merged = [...new Set([...defaults, ...cats])].sort((a, b) => a.localeCompare(b));
  const dlFrag = document.createDocumentFragment();
  for (const c of merged) {
    const o = document.createElement('option');
    o.value = c;
    dlFrag.appendChild(o);
  }
  $('category-suggestions').replaceChildren(dlFrag);
}

function updateStats(filtered) {
  const today = toLocalDateStr();
  const weekStart = addDays(today, -6);
  const base = getViewBaseEntries();
  const todayEntries = base.filter((e) => e.work_date === today);

  if (activeView === 'team' && isAdmin()) {
    const activeTeam = profiles.filter((p) => p.is_active && p.approval_status !== 'pending');
    const submittedCount = activeTeam.filter((p) => todayEntries.some((e) => e.user_id === p.id)).length;
    const pendingRev = base.filter((e) => e.review_status === 'pending').length;
    const blocked = filtered.filter((e) => e.status === 'blocked').length;
    const hrsToday = todayEntries.reduce((s, e) => s + e.hours, 0);
    const hrsWeek = base.filter((e) => e.work_date >= weekStart && e.work_date <= today).reduce((s, e) => s + e.hours, 0);

    stat1Label.textContent = "Today's Updates";
    statTodayCount.textContent = String(todayEntries.length);
    statTodayDate.textContent = formatShortDate(today);
    stat2Label.textContent = 'Checked In';
    statDoneCount.textContent = `${submittedCount} / ${activeTeam.length}`;
    statDoneRate.textContent = `${activeTeam.length - submittedCount} pending`;
    stat3Label.textContent = 'Pending Review';
    statActiveCount.textContent = String(pendingRev);
    statBlockedMeta.textContent = `${blocked} blocked shown`;
    stat4Label.textContent = 'Team Hours Today';
    statHoursToday.textContent = formatHours(hrsToday);
    statHoursMeta.textContent = `${formatHours(hrsWeek)} last 7 days`;
  } else {
    const done = filtered.filter((e) => e.status === 'done').length;
    const active = filtered.filter((e) => e.status === 'in_progress').length;
    const blocked = filtered.filter((e) => e.status === 'blocked').length;
    const hrsToday = todayEntries.reduce((s, e) => s + e.hours, 0);
    const hrsWeek = base.filter((e) => e.work_date >= weekStart && e.work_date <= today).reduce((s, e) => s + e.hours, 0);
    const streak = calculateStreak(base);

    stat1Label.textContent = "Today's Updates";
    statTodayCount.textContent = String(todayEntries.length);
    statTodayDate.textContent = formatShortDate(today);
    stat2Label.textContent = 'Completed';
    statDoneCount.textContent = String(done);
    statDoneRate.textContent = `${filtered.length ? Math.round((done / filtered.length) * 100) : 0}% of ${filtered.length} shown`;
    stat3Label.textContent = 'Active / Blocked';
    statActiveCount.textContent = String(active + blocked);
    statBlockedMeta.textContent = `${blocked} blocked`;
    stat4Label.textContent = 'Hours Logged';
    statHoursToday.textContent = formatHours(hrsToday);
    statHoursMeta.textContent = `${formatHours(hrsWeek)} this week · ${streak}d streak`;

    // Member prompt banner
    const showPrompt = activeView === 'mine';
    memberPrompt.hidden = !showPrompt;
    if (showPrompt) {
      if (todayEntries.length === 0) {
        memberPromptTitle.textContent = "You haven't logged today's update yet";
        memberPromptDesc.textContent = 'Take 1 minute to share what you worked on, hours spent, and any blockers.';
      } else {
        memberPromptTitle.textContent = `Logged ${todayEntries.length} update${todayEntries.length === 1 ? '' : 's'} today (${formatHours(hrsToday)})`;
        memberPromptDesc.textContent = 'Completed another task? Add it below so your lead stays updated.';
      }
    }
  }
}

function renderEntryCard(entry) {
  const card = document.createElement('article');
  card.className = 'entry-card';
  const isOwner = entry.user_id === currentUser?.id;
  const admin = isAdmin();
  const canEdit = isOwner || admin;

  if (admin && activeView === 'team') {
    const profile = profileMap.get(entry.user_id);
    const authorRow = document.createElement('div');
    authorRow.className = 'entry-author-row';
    const left = document.createElement('div');
    left.className = 'author-left';
    const av = document.createElement('span');
    av.className = 'member-avatar';
    av.textContent = getInitials(profile?.full_name || '?');
    const info = document.createElement('div');
    info.className = 'author-info';
    const nameEl = document.createElement('span');
    nameEl.className = 'author-name';
    nameEl.textContent = profile?.full_name || 'Team Member';
    info.appendChild(nameEl);
    if (profile?.department) {
      const dept = document.createElement('span');
      dept.className = 'author-dept';
      dept.textContent = `· ${profile.department}`;
      info.appendChild(dept);
    }
    left.append(av, info);

    const reviewBtn = document.createElement('button');
    reviewBtn.type = 'button';
    reviewBtn.className = `btn btn-xs ${entry.review_status === 'pending' ? 'btn-primary' : 'btn-secondary'}`;
    reviewBtn.textContent = entry.review_status === 'pending' ? 'Review' : 'Edit Review';
    reviewBtn.addEventListener('click', () => openReviewModal(entry));

    authorRow.append(left, reviewBtn);
    card.appendChild(authorRow);
  }

  const top = document.createElement('div');
  top.className = 'entry-top';
  const badges = document.createElement('div');
  badges.className = 'entry-badges';

  const stLabel = STATUS_META[entry.status]?.label || entry.status;
  if (canEdit) {
    const sb = document.createElement('button');
    sb.type = 'button';
    sb.className = `badge badge-${entry.status}`;
    sb.textContent = stLabel;
    sb.title = 'Click to cycle status';
    sb.addEventListener('click', () => cycleEntryStatus(entry));
    badges.appendChild(sb);
  } else {
    const sp = document.createElement('span');
    sp.className = `badge badge-${entry.status}`;
    sp.textContent = stLabel;
    badges.appendChild(sp);
  }

  const rLabel = REVIEW_META[entry.review_status]?.label || entry.review_status;
  if (admin) {
    const rb = document.createElement('button');
    rb.type = 'button';
    rb.className = `badge badge-review-${entry.review_status}`;
    rb.textContent = rLabel;
    rb.addEventListener('click', () => openReviewModal(entry));
    badges.appendChild(rb);
  } else {
    const rp = document.createElement('span');
    rp.className = `badge badge-review-${entry.review_status}`;
    rp.textContent = rLabel;
    badges.appendChild(rp);
  }

  if (entry.priority === 'high') {
    const hp = document.createElement('span');
    hp.className = 'badge badge-high';
    hp.textContent = 'High Priority';
    badges.appendChild(hp);
  }
  if (entry.category) {
    const cp = document.createElement('span');
    cp.className = 'badge badge-category';
    cp.textContent = entry.category;
    badges.appendChild(cp);
  }
  if (entry.hours > 0) {
    const hb = document.createElement('span');
    hb.className = 'badge badge-neutral tabular';
    hb.textContent = formatHours(entry.hours);
    badges.appendChild(hb);
  }

  const actions = document.createElement('div');
  actions.className = 'entry-actions';
  if (canEdit) {
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'icon-btn icon-btn-sm';
    editBtn.title = 'Edit update';
    editBtn.setAttribute('aria-label', `Edit ${entry.title}`);
    editBtn.appendChild(makeSvgIcon(['M12 20h9', 'M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z']));
    editBtn.addEventListener('click', () => openEditModal(entry));
    actions.appendChild(editBtn);

    if (isOwner) {
      const dupBtn = document.createElement('button');
      dupBtn.type = 'button';
      dupBtn.className = 'icon-btn icon-btn-sm';
      dupBtn.title = 'Duplicate to today';
      dupBtn.setAttribute('aria-label', `Duplicate ${entry.title} to today`);
      dupBtn.appendChild(makeSvgIcon(['M9 9h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1']));
      dupBtn.addEventListener('click', () => duplicateToToday(entry));
      actions.appendChild(dupBtn);
    }

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'icon-btn icon-btn-sm danger-hover';
    delBtn.title = 'Delete update';
    delBtn.setAttribute('aria-label', `Delete ${entry.title}`);
    delBtn.appendChild(makeSvgIcon(['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6']));
    delBtn.addEventListener('click', () => deleteEntry(entry));
    actions.appendChild(delBtn);
  }

  top.append(badges, actions);
  card.appendChild(top);

  const title = document.createElement('h3');
  title.className = 'entry-title';
  title.textContent = entry.title;
  card.appendChild(title);

  if (entry.notes) {
    const notes = document.createElement('p');
    notes.className = 'entry-notes';
    notes.textContent = entry.notes;
    card.appendChild(notes);
  }
  if (entry.blockers) {
    const b = document.createElement('p');
    b.className = 'entry-callout callout-blocker';
    const l = document.createElement('span');
    l.className = 'callout-label';
    l.textContent = 'Blocker: ';
    b.append(l, document.createTextNode(entry.blockers));
    card.appendChild(b);
  }
  if (entry.next_plan) {
    const n = document.createElement('p');
    n.className = 'entry-callout callout-next';
    const l = document.createElement('span');
    l.className = 'callout-label';
    l.textContent = 'Tomorrow: ';
    n.append(l, document.createTextNode(entry.next_plan));
    card.appendChild(n);
  }
  if (entry.admin_comment) {
    const rev = document.createElement('p');
    rev.className = `entry-callout callout-review ${entry.review_status === 'needs_attention' ? 'is-attention' : ''}`;
    const l = document.createElement('span');
    l.className = 'callout-label';
    l.textContent = 'Admin Feedback: ';
    rev.append(l, document.createTextNode(entry.admin_comment));
    if (entry.reviewed_by || entry.reviewed_at) {
      const m = document.createElement('span');
      m.className = 'review-meta-line';
      const by = entry.reviewed_by ? getProfileName(entry.reviewed_by) : 'Admin';
      const when = entry.reviewed_at ? new Date(entry.reviewed_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
      m.textContent = when ? `— ${by} · ${when}` : `— ${by}`;
      rev.appendChild(m);
    }
    card.appendChild(rev);
  }

  return card;
}

function renderUpdatesTable(filtered) {
  const wrap = document.createElement('div');
  wrap.className = 'table-wrap';
  const table = document.createElement('table');
  table.className = 'data-table';

  const showMember = isAdmin() && activeView === 'team';
  const thead = document.createElement('thead');
  const hr = document.createElement('tr');
  const cols = showMember
    ? ['Date', 'Member', 'Task / Deliverable', 'Project', 'Hours', 'Status', 'Review', 'Actions']
    : ['Date', 'Task / Deliverable', 'Project', 'Hours', 'Status', 'Review', 'Actions'];
  for (const c of cols) {
    const th = document.createElement('th');
    th.textContent = c;
    if (c === 'Actions') th.style.textAlign = 'end';
    hr.appendChild(th);
  }
  thead.appendChild(hr);

  const tbody = document.createElement('tbody');
  for (const e of filtered) {
    const tr = document.createElement('tr');

    const dateTd = document.createElement('td');
    dateTd.className = 'tabular';
    dateTd.textContent = e.work_date;
    tr.appendChild(dateTd);

    if (showMember) {
      const p = profileMap.get(e.user_id);
      const mTd = document.createElement('td');
      const cell = document.createElement('div');
      cell.className = 'table-member-cell';
      const av = document.createElement('span');
      av.className = 'member-avatar';
      av.textContent = getInitials(p?.full_name || '?');
      const tx = document.createElement('div');
      const nm = document.createElement('div');
      nm.className = 'table-primary';
      nm.textContent = p?.full_name || 'Member';
      const dp = document.createElement('div');
      dp.className = 'table-secondary';
      dp.textContent = p?.department || '';
      tx.append(nm, dp);
      cell.append(av, tx);
      mTd.appendChild(cell);
      tr.appendChild(mTd);
    }

    const tTd = document.createElement('td');
    const tp = document.createElement('div');
    tp.className = 'table-primary';
    tp.textContent = e.title;
    tTd.appendChild(tp);
    if (e.blockers) {
      const ts = document.createElement('div');
      ts.className = 'table-secondary';
      ts.style.color = 'var(--rose)';
      ts.textContent = `Blocker: ${e.blockers}`;
      tTd.appendChild(ts);
    } else if (e.admin_comment) {
      const ts = document.createElement('div');
      ts.className = 'table-secondary';
      ts.textContent = `Feedback: ${e.admin_comment}`;
      tTd.appendChild(ts);
    }
    tr.appendChild(tTd);

    const pTd = document.createElement('td');
    if (e.category) {
      const badge = document.createElement('span');
      badge.className = 'badge badge-category';
      badge.textContent = e.category;
      pTd.appendChild(badge);
    } else {
      pTd.textContent = '—';
    }
    tr.appendChild(pTd);

    const hTd = document.createElement('td');
    hTd.className = 'tabular';
    hTd.textContent = e.hours > 0 ? formatHours(e.hours) : '—';
    tr.appendChild(hTd);

    const sTd = document.createElement('td');
    const sb = document.createElement('span');
    sb.className = `badge badge-${e.status}`;
    sb.textContent = STATUS_META[e.status]?.label || e.status;
    sTd.appendChild(sb);
    tr.appendChild(sTd);

    const rTd = document.createElement('td');
    const rb = document.createElement('span');
    rb.className = `badge badge-review-${e.review_status}`;
    rb.textContent = REVIEW_META[e.review_status]?.label || e.review_status;
    rTd.appendChild(rb);
    tr.appendChild(rTd);

    const aTd = document.createElement('td');
    const aWrap = document.createElement('div');
    aWrap.className = 'table-actions';
    if (isAdmin() && activeView === 'team') {
      const revBtn = document.createElement('button');
      revBtn.type = 'button';
      revBtn.className = 'btn btn-secondary btn-xs';
      revBtn.textContent = 'Review';
      revBtn.addEventListener('click', () => openReviewModal(e));
      aWrap.appendChild(revBtn);
    }
    if (e.user_id === currentUser?.id || isAdmin()) {
      const edBtn = document.createElement('button');
      edBtn.type = 'button';
      edBtn.className = 'btn btn-ghost btn-xs';
      edBtn.textContent = 'Edit';
      edBtn.addEventListener('click', () => openEditModal(e));
      aWrap.appendChild(edBtn);
    }
    aTd.appendChild(aWrap);
    tr.appendChild(aTd);
    tbody.appendChild(tr);
  }

  table.append(thead, tbody);
  wrap.appendChild(table);
  return wrap;
}

function hasActiveFilters() {
  return (
    searchInput.value.trim() !== '' ||
    memberFilter.value !== 'all' ||
    rangeFilter.value !== 'all' ||
    statusFilter.value !== 'all' ||
    reviewFilter.value !== 'all' ||
    categoryFilter.value !== 'all'
  );
}
function resetFilterValues() {
  searchInput.value = '';
  memberFilter.value = 'all';
  rangeFilter.value = 'all';
  dateFilter.value = '';
  statusFilter.value = 'all';
  reviewFilter.value = 'all';
  categoryFilter.value = 'all';
}

function renderUpdatesView() {
  memberFilter.hidden = !(isAdmin() && activeView === 'team');
  memberPrompt.hidden = activeView !== 'mine';
  clearFiltersBtn.hidden = !hasActiveFilters();
  dateFilter.hidden = rangeFilter.value !== 'custom';

  const filtered = getFilteredEntries();
  updateStats(filtered);

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    const iconWrap = document.createElement('div');
    iconWrap.className = 'empty-icon';
    iconWrap.appendChild(makeSvgIcon(['M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2', 'M9 3h6v4H9z', 'M9 12h6', 'M9 16h4']));
    empty.appendChild(iconWrap);
    const h = document.createElement('h2');
    h.className = 'empty-title';
    const p = document.createElement('p');
    p.className = 'empty-desc';
    const btn = document.createElement('button');
    btn.type = 'button';

    if (getViewBaseEntries().length === 0) {
      h.textContent = activeView === 'team' ? 'No team updates yet' : 'No updates logged yet';
      p.textContent = activeView === 'team'
        ? 'Once team members log their daily tasks, they show up here in real time.'
        : 'Log what you shipped today so your Admin can review progress and help clear blockers.';
      btn.className = 'btn btn-primary';
      btn.textContent = '+ Log Work Update';
      btn.addEventListener('click', openAddModal);
    } else {
      h.textContent = 'No matching updates';
      p.textContent = 'Try adjusting your search or clearing the active filters.';
      btn.className = 'btn btn-secondary';
      btn.textContent = 'Clear Filters';
      btn.addEventListener('click', () => { resetFilterValues(); renderUpdatesView(); });
    }
    empty.append(h, p, btn);
    updatesContainer.replaceChildren(empty);
    return;
  }

  if (layoutMode === 'table') {
    updatesContainer.replaceChildren(renderUpdatesTable(filtered));
    return;
  }

  // Group by date (cards view)
  const groups = new Map();
  for (const e of filtered) {
    if (!groups.has(e.work_date)) groups.set(e.work_date, []);
    groups.get(e.work_date).push(e);
  }
  const frag = document.createDocumentFragment();
  for (const [dateStr, list] of groups.entries()) {
    const grp = document.createElement('section');
    grp.className = 'date-group';
    const hdr = document.createElement('div');
    hdr.className = 'date-group-header';
    const wrap = document.createElement('div');
    wrap.className = 'date-heading-wrap';
    const h2 = document.createElement('h2');
    h2.className = 'date-heading';
    h2.textContent = formatDisplayDate(dateStr);
    const hrs = list.reduce((s, e) => s + e.hours, 0);
    const meta = document.createElement('span');
    meta.className = 'date-meta tabular';
    meta.textContent = `${list.length} ${list.length === 1 ? 'update' : 'updates'}${hrs > 0 ? ` · ${formatHours(hrs)}` : ''}`;
    wrap.append(h2, meta);

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-ghost btn-xs';
    copyBtn.textContent = 'Copy Day';
    copyBtn.addEventListener('click', () => {
      const target = isAdmin() && activeView === 'team' ? 'all' : currentUser?.id;
      copyToClipboard(buildReportText({ scope: 'day', baseDate: dateStr, targetMemberId: target, format: 'whatsapp' }), 'Day report copied!');
    });
    hdr.append(wrap, copyBtn);

    const listEl = document.createElement('div');
    listEl.className = 'entry-list';
    for (const e of list) listEl.appendChild(renderEntryCard(e));
    grp.append(hdr, listEl);
    frag.appendChild(grp);
  }
  updatesContainer.replaceChildren(frag);
}

// ---------- Reports ----------
function getPeriodDates(scope, baseDate) {
  const today = toLocalDateStr();
  if (scope === 'day') {
    const d = baseDate || today;
    return {
      label: parseLocalDate(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
      matches: (dt) => dt === d
    };
  }
  if (scope === 'week') {
    const start = addDays(today, -6);
    return { label: `${formatShortDate(start)} – ${formatShortDate(today)}`, matches: (dt) => dt >= start && dt <= today };
  }
  const prefix = today.slice(0, 7);
  const label = parseLocalDate(`${prefix}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return { label, matches: (dt) => dt.startsWith(prefix) };
}

function buildReportText({ scope, baseDate, targetMemberId, format }) {
  const period = getPeriodDates(scope, baseDate);
  const isTeamSummary = isAdmin() && (!targetMemberId || targetMemberId === 'all');
  const bold = (s) => (format === 'email' ? s : `*${s}*`);
  const list = entries.filter((e) => period.matches(e.work_date) && (isTeamSummary || e.user_id === (targetMemberId || currentUser?.id)));

  const fmtItem = (e) => {
    const cat = e.category ? `[${e.category}] ` : '';
    const hrs = e.hours > 0 ? ` (${formatHours(e.hours)})` : '';
    const dt = scope !== 'day' ? `${e.work_date} · ` : '';
    const lines = [`- ${dt}${cat}${e.title}${hrs} — ${STATUS_META[e.status]?.label || e.status}`];
    if (e.notes) lines.push(`  ${e.notes.replace(/\n/g, '\n  ')}`);
    if (e.blockers) lines.push(`  Blocker: ${e.blockers.replace(/\n/g, '\n  ')}`);
    if (e.admin_comment) lines.push(`  Admin Review: ${e.admin_comment.replace(/\n/g, '\n  ')}`);
    return lines.join('\n');
  };

  const parts = [];
  if (isTeamSummary) {
    const totalHours = list.reduce((s, e) => s + e.hours, 0);
    const active = profiles.filter((p) => p.is_active && p.approval_status !== 'pending');
    const submitted = new Set(list.map((e) => e.user_id));
    const missing = active.filter((p) => !submitted.has(p.id));

    if (format === 'email') {
      parts.push(`Subject: Agency Daily Work Summary - ${period.label}`, '', 'Hi Team,', '', `Summary for ${period.label}:`);
    } else {
      parts.push(`${bold('Agency Work Update Summary')} — ${period.label}`);
    }
    parts.push(`Updates: ${list.length} | Submitted: ${submitted.size}/${active.length} | Total Hours: ${formatHours(totalHours)}`);

    for (const m of active) {
      const mList = list.filter((e) => e.user_id === m.id);
      if (!mList.length) continue;
      const mHrs = mList.reduce((s, e) => s + e.hours, 0);
      const done = mList.filter((e) => e.status === 'done').length;
      const blk = mList.filter((e) => e.status === 'blocked').length;
      parts.push('');
      parts.push(`${bold(m.full_name + (m.department ? ` (${m.department})` : ''))} — ${mList.length} updates, ${formatHours(mHrs)}, ${done} done${blk ? `, ${blk} blocked` : ''}`);
      mList.forEach((e) => parts.push(fmtItem(e)));
    }
    if (missing.length) {
      parts.push('', bold('No Updates Yet:'), `- ${missing.map((m) => m.full_name).join(', ')}`);
    }
    if (format === 'email') parts.push('', 'Regards,');
    return parts.join('\n');
  }

  const name = getProfileName(targetMemberId || currentUser?.id);
  const done = list.filter((e) => e.status === 'done');
  const active = list.filter((e) => e.status === 'in_progress');
  const blocked = list.filter((e) => e.status === 'blocked');
  const nextPlans = [...new Set(list.map((e) => e.next_plan).filter(Boolean))];
  const hrs = list.reduce((s, e) => s + e.hours, 0);

  if (format === 'email') {
    parts.push(`Subject: Daily Work Update (${name}) - ${period.label}`, '', 'Hi Team,', '', `Work update for ${name} (${period.label}):`);
  } else {
    parts.push(`${bold('Work Update')} — ${name} (${period.label})`);
  }
  if (!list.length) { parts.push('', 'No updates logged for this period.'); return parts.join('\n'); }
  parts.push(`Total Hours: ${formatHours(hrs)}`);
  if (done.length) { parts.push('', bold('Completed:')); done.forEach((e) => parts.push(fmtItem(e))); }
  if (active.length) { parts.push('', bold('In Progress:')); active.forEach((e) => parts.push(fmtItem(e))); }
  if (blocked.length) { parts.push('', bold('Blockers:')); blocked.forEach((e) => parts.push(fmtItem(e))); }
  if (nextPlans.length) { parts.push('', bold("Tomorrow's Plan:")); nextPlans.forEach((n) => parts.push(`- ${n}`)); }
  if (format === 'email') parts.push('', 'Regards,', name);
  return parts.join('\n');
}

function renderInlineReportView() {
  if (!isAdmin()) return;
  const scope = inlineReportScope.value;
  inlineReportDateWrap.hidden = scope !== 'day';
  const baseDate = inlineReportDate.value || toLocalDateStr();
  const targetMemberId = inlineReportMember.value || 'all';
  const format = inlineReportFormat.value || 'whatsapp';
  const period = getPeriodDates(scope, baseDate);

  const frag = document.createDocumentFragment();
  for (const m of profiles.filter((p) => p.is_active && p.approval_status !== 'pending')) {
    if (targetMemberId !== 'all' && m.id !== targetMemberId) continue;
    const mList = entries.filter((e) => e.user_id === m.id && period.matches(e.work_date));
    const hrs = mList.reduce((s, e) => s + e.hours, 0);
    const done = mList.filter((e) => e.status === 'done').length;
    const blk = mList.filter((e) => e.status === 'blocked').length;
    const pend = mList.filter((e) => e.review_status === 'pending').length;

    const card = document.createElement('article');
    card.className = 'member-summary-card';
    const top = document.createElement('div');
    top.className = 'member-summary-top';
    const nm = document.createElement('span');
    nm.className = 'member-summary-name';
    nm.textContent = m.full_name;
    const hb = document.createElement('span');
    hb.className = 'badge badge-category tabular';
    hb.textContent = formatHours(hrs);
    top.append(nm, hb);

    const stats = document.createElement('div');
    stats.className = 'member-summary-stats';
    const cb = document.createElement('span');
    cb.className = `badge ${mList.length ? 'badge-done' : 'badge-review-needs_attention'}`;
    cb.textContent = mList.length ? `${mList.length} updates (${done} done)` : 'No updates';
    stats.appendChild(cb);
    if (blk) {
      const bb = document.createElement('span');
      bb.className = 'badge badge-blocked';
      bb.textContent = `${blk} blocked`;
      stats.appendChild(bb);
    }
    if (pend) {
      const pb = document.createElement('span');
      pb.className = 'badge badge-review-pending';
      pb.textContent = `${pend} unreviewed`;
      stats.appendChild(pb);
    }
    card.append(top, stats);
    frag.appendChild(card);
  }
  memberSummaryGrid.replaceChildren(frag);
  inlineReportPreview.value = buildReportText({ scope, baseDate, targetMemberId, format });
}

function updateReportModalPreview() {
  const scope = reportScope.value;
  reportDateWrap.hidden = scope !== 'day';
  const baseDate = reportDate.value || toLocalDateStr();
  const format = reportDialog.querySelector('input[name="reportFormat"]:checked')?.value || 'whatsapp';
  const targetMemberId = isAdmin() ? reportMember.value || 'all' : currentUser?.id;
  reportPreview.value = buildReportText({ scope, baseDate, targetMemberId, format });
}

// ---------- Team Members Directory (Table) ----------
function generateStrongPassword(length = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%&*';
  const buf = new Uint32Array(length);
  crypto.getRandomValues(buf);
  let out = '';
  for (let i = 0; i < length; i++) out += chars[buf[i] % chars.length];
  return out;
}

async function callAdminManageUser(payload) {
  const { data, error } = await supabase.functions.invoke('admin-manage-user', { body: payload });
  if (error) {
    let msg = error.message || 'Edge Function request failed.';
    try {
      if (error.context && typeof error.context.json === 'function') {
        const body = await error.context.json();
        if (body?.error) msg = body.error;
      }
    } catch (_) {}
    if (/failed to send|not found|404/i.test(msg)) {
      msg = 'Edge Function "admin-manage-user" is not deployed yet. Deploy it in Supabase Dashboard -> Edge Functions.';
    }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

function renderMembersView() {
  if (!isAdmin()) return;
  const today = toLocalDateStr();
  const weekStart = addDays(today, -6);

  const pendingList = profiles.filter((m) => m.approval_status === 'pending');
  const memberList = profiles.filter((m) => m.approval_status !== 'pending');

  // Pending Approvals panel
  pendingApprovalsCard.hidden = pendingList.length === 0;
  if (pendingList.length > 0) {
    pendingApprovalsCount.textContent = `${pendingList.length} pending`;
    const pFrag = document.createDocumentFragment();
    for (const req of pendingList) {
      const card = document.createElement('article');
      card.className = 'approval-card';

      const head = document.createElement('div');
      head.className = 'approval-head';
      const av = document.createElement('span');
      av.className = 'member-avatar is-lg';
      av.textContent = getInitials(req.full_name);
      const tx = document.createElement('div');
      const nm = document.createElement('div');
      nm.className = 'table-primary';
      nm.textContent = req.full_name;
      const dp = document.createElement('div');
      dp.className = 'table-secondary';
      dp.textContent = req.department || 'New Member';
      tx.append(nm, dp);
      head.append(av, tx);

      const dl = document.createElement('dl');
      dl.className = 'approval-meta';
      const fields = [
        ['Email', req.email],
        ['Mobile', req.phone || '—'],
        ['DOB', req.dob ? formatShortDate(req.dob) + ` (${req.dob.slice(0, 4)})` : '—']
      ];
      for (const [k, v] of fields) {
        const dt = document.createElement('dt');
        dt.textContent = k;
        const dd = document.createElement('dd');
        dd.textContent = v;
        dl.append(dt, dd);
      }

      const actions = document.createElement('div');
      actions.className = 'approval-actions';
      const approveBtn = document.createElement('button');
      approveBtn.type = 'button';
      approveBtn.className = 'btn btn-approve btn-sm';
      approveBtn.textContent = 'Approve';
      approveBtn.addEventListener('click', () => handleApproval(req, 'approve'));
      const rejectBtn = document.createElement('button');
      rejectBtn.type = 'button';
      rejectBtn.className = 'btn btn-secondary btn-sm';
      rejectBtn.textContent = 'Reject';
      rejectBtn.addEventListener('click', () => handleApproval(req, 'reject'));
      actions.append(approveBtn, rejectBtn);

      card.append(head, dl, actions);
      pFrag.appendChild(card);
    }
    pendingApprovalsList.replaceChildren(pFrag);
  }

  const table = document.createElement('table');
  table.className = 'data-table';
  const thead = document.createElement('thead');
  const hr = document.createElement('tr');
  for (const label of ['Member', 'Role', 'Today', '7d Hours', 'Actions']) {
    const th = document.createElement('th');
    th.textContent = label;
    if (label === 'Actions') th.style.textAlign = 'end';
    hr.appendChild(th);
  }
  thead.appendChild(hr);

  const tbody = document.createElement('tbody');
  for (const m of memberList) {
    const tr = document.createElement('tr');
    if (!m.is_active) tr.className = 'is-inactive';

    const mEntries = entries.filter((e) => e.user_id === m.id);
    const didToday = mEntries.some((e) => e.work_date === today);
    const wkHrs = mEntries.filter((e) => e.work_date >= weekStart && e.work_date <= today).reduce((s, e) => s + e.hours, 0);

    const mTd = document.createElement('td');
    const cell = document.createElement('div');
    cell.className = 'table-member-cell';
    const av = document.createElement('span');
    av.className = 'member-avatar is-lg';
    av.textContent = getInitials(m.full_name);
    const tx = document.createElement('div');
    const nm = document.createElement('div');
    nm.className = 'table-primary';
    nm.textContent = m.full_name + (m.id === currentUser?.id ? ' (You)' : '');
    const em = document.createElement('div');
    em.className = 'table-secondary';
    const extras = [m.email, m.department, m.phone].filter(Boolean).join(' · ');
    em.textContent = extras;
    tx.append(nm, em);
    cell.append(av, tx);
    mTd.appendChild(cell);

    const rTd = document.createElement('td');
    const rp = document.createElement('span');
    rp.className = `badge ${m.role === 'admin' ? 'badge-category' : 'badge-neutral'}`;
    rp.textContent = m.role === 'admin' ? 'Admin' : 'Member';
    rTd.appendChild(rp);

    const tTd = document.createElement('td');
    const tp = document.createElement('span');
    if (!m.is_active) {
      tp.className = 'badge badge-blocked';
      tp.textContent = 'Disabled';
    } else {
      tp.className = `badge ${didToday ? 'badge-done' : 'badge-review-needs_attention'}`;
      tp.textContent = didToday ? 'Submitted' : 'Pending';
    }
    tTd.appendChild(tp);

    const hTd = document.createElement('td');
    hTd.className = 'tabular';
    hTd.textContent = formatHours(wkHrs);

    const aTd = document.createElement('td');
    const aWrap = document.createElement('div');
    aWrap.className = 'table-actions';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn btn-secondary btn-xs';
    resetBtn.textContent = 'Reset PW';
    resetBtn.addEventListener('click', () => openResetPasswordModal(m));
    aWrap.appendChild(resetBtn);

    const roleBtn = document.createElement('button');
    roleBtn.type = 'button';
    roleBtn.className = 'btn btn-secondary btn-xs';
    roleBtn.textContent = m.role === 'admin' ? 'Make Member' : 'Make Admin';
    roleBtn.addEventListener('click', () => toggleMemberRole(m));
    aWrap.appendChild(roleBtn);

    if (m.id !== currentUser?.id) {
      const disBtn = document.createElement('button');
      disBtn.type = 'button';
      disBtn.className = 'btn btn-ghost btn-xs';
      disBtn.textContent = m.is_active ? 'Disable' : 'Enable';
      disBtn.addEventListener('click', () => toggleMemberActive(m));
      aWrap.appendChild(disBtn);
    }

    aTd.appendChild(aWrap);
    tr.append(mTd, rTd, tTd, hTd, aTd);
    tbody.appendChild(tr);
  }
  table.append(thead, tbody);
  membersList.replaceChildren(table);
}

function resetCreateMemberModal() {
  createMemberForm.reset();
  showAlert(cmError, '');
  createMemberFields.hidden = false;
  createMemberSuccess.hidden = true;
  cmSubmitBtn.hidden = false;
  cmPassword.type = 'password';
  const tb = createMemberDialog.querySelector('[data-toggle-password="cm-password"]');
  if (tb) tb.textContent = 'Show';
}
function openCreateMemberModal() {
  resetCreateMemberModal();
  createMemberDialog.showModal();
  cmName.focus();
}
function openResetPasswordModal(member) {
  resetPwForm.reset();
  rpUserId.value = member.id;
  rpMemberLabel.textContent = `Set a new password for ${member.full_name} (${member.email}).`;
  rpPassword.type = 'password';
  const tb = resetPwDialog.querySelector('[data-toggle-password="rp-password"]');
  if (tb) tb.textContent = 'Show';
  showAlert(rpError, '');
  rpSuccess.hidden = true;
  rpSubmitBtn.hidden = false;
  rpPassword.disabled = false;
  resetPwDialog.showModal();
  rpPassword.focus();
}

async function toggleMemberRole(member) {
  const nextRole = member.role === 'admin' ? 'member' : 'admin';
  const ok = await askConfirm({
    title: nextRole === 'admin' ? 'Promote to Admin?' : 'Change Role to Member?',
    message: `Set ${member.full_name}'s access level to ${nextRole}?`,
    okLabel: nextRole === 'admin' ? 'Promote' : 'Update'
  });
  if (!ok) return;
  const { error } = await supabase.from('profiles').update({ role: nextRole }).eq('id', member.id);
  if (error) { showToast(error.message || 'Could not update role.'); return; }
  showToast(`${member.full_name} is now ${nextRole}.`);
  await refreshAllData();
  applyRoleLayout();
  render();
}

async function handleApproval(req, action) {
  const isApprove = action === 'approve';
  const ok = await askConfirm({
    title: isApprove ? 'Approve New Member?' : 'Reject Request?',
    message: isApprove
      ? `Approve ${req.full_name} (${req.email})? They will be able to sign in immediately with their chosen password.`
      : `Reject and delete ${req.full_name}'s join request (${req.email})?`,
    okLabel: isApprove ? 'Approve' : 'Reject'
  });
  if (!ok) return;
  try {
    await callAdminManageUser({ action, userId: req.id });
    showToast(isApprove ? `${req.full_name} approved!` : `Rejected ${req.full_name}'s request.`);
    await refreshAllData();
    applyRoleLayout();
    render();
  } catch (err) {
    showToast(err.message || 'Action failed.');
  }
}

async function toggleMemberActive(member) {
  const nextActive = !member.is_active;
  const ok = await askConfirm({
    title: nextActive ? 'Enable Account?' : 'Disable Account?',
    message: nextActive ? `Allow ${member.full_name} to sign in again?` : `Disable ${member.full_name}? They will be signed out and blocked.`,
    okLabel: nextActive ? 'Enable' : 'Disable'
  });
  if (!ok) return;
  try {
    await callAdminManageUser({ action: 'set_active', userId: member.id, isActive: nextActive });
    showToast(`${member.full_name} ${nextActive ? 'enabled' : 'disabled'}.`);
    await refreshAllData();
    render();
  } catch (err) {
    showToast(err.message || 'Could not update status.');
  }
}

// ---------- Main Render ----------
function render() {
  if (!currentUser || !currentProfile) return;
  updateFilterDropdowns();
  updateNavBadges();

  const admin = isAdmin();
  overviewView.hidden = !(admin && activeView === 'overview');
  updatesView.hidden = !(activeView === 'mine' || (admin && activeView === 'team'));
  reportsView.hidden = !(admin && activeView === 'reports');
  membersView.hidden = !(admin && activeView === 'members');

  if (admin && activeView === 'overview') renderOverviewView();
  if (activeView === 'mine' || (admin && activeView === 'team')) renderUpdatesView();
  if (admin && activeView === 'reports') renderInlineReportView();
  if (admin && activeView === 'members') renderMembersView();
}

// ---------- CRUD ----------
function clearFormErrors() {
  entryDateError.textContent = '';
  entryTitleError.textContent = '';
  entryDate.removeAttribute('aria-invalid');
  entryTitle.removeAttribute('aria-invalid');
}
function openAddModal() {
  entryForm.reset();
  clearFormErrors();
  entryDialogTitle.textContent = 'Log Work Update';
  entryId.value = '';
  entryDate.value = toLocalDateStr();
  const s = entryForm.querySelector('input[name="status"][value="done"]');
  const p = entryForm.querySelector('input[name="priority"][value="normal"]');
  if (s) s.checked = true;
  if (p) p.checked = true;
  entryDialog.showModal();
  entryTitle.focus();
}
function openEditModal(entry) {
  entryForm.reset();
  clearFormErrors();
  entryDialogTitle.textContent = 'Edit Work Update';
  entryId.value = entry.id;
  entryDate.value = entry.work_date;
  entryHours.value = entry.hours > 0 ? String(entry.hours) : '';
  entryTitle.value = entry.title;
  entryCategory.value = entry.category || '';
  entryNotes.value = entry.notes || '';
  entryBlockers.value = entry.blockers || '';
  entryNext.value = entry.next_plan || '';
  const s = entryForm.querySelector(`input[name="status"][value="${entry.status}"]`);
  const p = entryForm.querySelector(`input[name="priority"][value="${entry.priority}"]`);
  if (s) s.checked = true;
  if (p) p.checked = true;
  entryDialog.showModal();
  entryTitle.focus();
}

entryForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearFormErrors();
  let first = null;
  if (!entryDate.value) { entryDateError.textContent = 'Select a date.'; entryDate.setAttribute('aria-invalid', 'true'); first = entryDate; }
  if (!entryTitle.value.trim()) { entryTitleError.textContent = 'Enter a task title.'; entryTitle.setAttribute('aria-invalid', 'true'); if (!first) first = entryTitle; }
  if (first) { first.focus(); return; }

  const fd = new FormData(entryForm);
  const rawHrs = Number(fd.get('hours'));
  const hours = Number.isFinite(rawHrs) && rawHrs > 0 ? Math.min(24, Math.round(rawHrs * 100) / 100) : 0;
  const payload = {
    work_date: String(fd.get('date')),
    hours,
    title: String(fd.get('title')).trim().slice(0, 160),
    category: String(fd.get('category') || '').trim().slice(0, 60),
    status: String(fd.get('status') || 'done'),
    priority: String(fd.get('priority') || 'normal'),
    notes: String(fd.get('notes') || '').trim().slice(0, 2000),
    blockers: String(fd.get('blockers') || '').trim().slice(0, 1000),
    next_plan: String(fd.get('nextPlan') || '').trim().slice(0, 1000)
  };

  entrySaveBtn.disabled = true;
  entrySaveBtn.textContent = 'Saving…';
  const id = entryId.value;
  const { error } = id
    ? await supabase.from('work_updates').update(payload).eq('id', id)
    : await supabase.from('work_updates').insert({ ...payload, user_id: currentUser.id });
  entrySaveBtn.disabled = false;
  entrySaveBtn.textContent = 'Save Update';

  if (error) { showToast(error.message || 'Could not save update.'); return; }
  entryDialog.close();
  showToast(id ? 'Update saved.' : 'Work update logged!');
  await refreshAllData();
  render();
});

async function cycleEntryStatus(entry) {
  const next = STATUS_ORDER[(STATUS_ORDER.indexOf(entry.status) + 1) % STATUS_ORDER.length];
  const { error } = await supabase.from('work_updates').update({ status: next }).eq('id', entry.id);
  if (error) { showToast(error.message || 'Could not change status.'); return; }
  await refreshAllData();
  render();
}
async function duplicateToToday(entry) {
  const { error } = await supabase.from('work_updates').insert({
    user_id: currentUser.id,
    work_date: toLocalDateStr(),
    title: entry.title,
    category: entry.category || '',
    status: entry.status === 'done' ? 'in_progress' : entry.status,
    priority: entry.priority || 'normal',
    hours: entry.hours || 0,
    notes: entry.notes || '',
    blockers: entry.blockers || '',
    next_plan: entry.next_plan || ''
  });
  if (error) { showToast(error.message || 'Could not duplicate.'); return; }
  showToast('Duplicated to today.');
  await refreshAllData();
  render();
}
async function deleteEntry(entry) {
  const ok = await askConfirm({ title: 'Delete Update?', message: `Remove "${entry.title}" permanently?`, okLabel: 'Delete' });
  if (!ok) return;
  const { error } = await supabase.from('work_updates').delete().eq('id', entry.id);
  if (error) { showToast(error.message || 'Could not delete.'); return; }
  showToast('Update deleted.');
  await refreshAllData();
  render();
}

// ---------- Admin Review Modal ----------
function openReviewModal(entry) {
  reviewEntryId.value = entry.id;
  reviewComment.value = entry.admin_comment || '';
  const val = entry.review_status === 'pending' ? 'reviewed' : entry.review_status;
  const radio = reviewForm.querySelector(`input[name="reviewStatus"][value="${val}"]`);
  if (radio) radio.checked = true;

  const frag = document.createDocumentFragment();
  const t = document.createElement('p');
  t.className = 'review-summary-title';
  t.textContent = entry.title;
  const m = document.createElement('p');
  m.className = 'review-summary-meta';
  m.textContent = `${getProfileName(entry.user_id)} · ${formatShortDate(entry.work_date)} · ${STATUS_META[entry.status]?.label || entry.status}${entry.hours > 0 ? ` · ${formatHours(entry.hours)}` : ''}`;
  frag.append(t, m);
  if (entry.notes) {
    const n = document.createElement('p');
    n.className = 'review-summary-notes';
    n.textContent = entry.notes;
    frag.appendChild(n);
  }
  reviewSummaryBox.replaceChildren(frag);
  reviewDialog.showModal();
  reviewComment.focus();
}

reviewForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(reviewForm);
  const review_status = String(fd.get('reviewStatus') || 'reviewed');
  const admin_comment = String(fd.get('adminComment') || '').trim().slice(0, 1000);
  reviewSaveBtn.disabled = true;
  reviewSaveBtn.textContent = 'Saving…';
  const { error } = await supabase.from('work_updates').update({ review_status, admin_comment }).eq('id', reviewEntryId.value);
  reviewSaveBtn.disabled = false;
  reviewSaveBtn.textContent = 'Save Review';
  if (error) { showToast(error.message || 'Could not save review.'); return; }
  reviewDialog.close();
  showToast('Review saved!');
  await refreshAllData();
  render();
});

// ---------- Clipboard & CSV ----------
async function copyToClipboard(text, msg) {
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
    else {
      const tmp = document.createElement('textarea');
      tmp.value = text;
      tmp.style.position = 'fixed';
      tmp.style.opacity = '0';
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand('copy');
      document.body.removeChild(tmp);
    }
    showToast(msg);
  } catch (_) {
    showToast('Copy failed — select text manually.');
  }
}

function downloadBlob(name, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const csvEsc = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

function exportCsv() {
  const header = ['Date', 'Member', 'Department', 'Email', 'Title', 'Project', 'Status', 'Priority', 'Hours', 'Notes', 'Blockers', 'Tomorrow Plan', 'Review Status', 'Admin Feedback'];
  const src = isAdmin() ? entries : entries.filter((e) => e.user_id === currentUser?.id);
  const rows = src.map((e) => {
    const p = profileMap.get(e.user_id);
    return [e.work_date, p?.full_name || '', p?.department || '', p?.email || '', e.title, e.category || '', STATUS_META[e.status]?.label || e.status, e.priority || '', e.hours || '', e.notes || '', e.blockers || '', e.next_plan || '', REVIEW_META[e.review_status]?.label || e.review_status, e.admin_comment || ''].map(csvEsc).join(',');
  });
  downloadBlob(`worklog-agency-${toLocalDateStr()}.csv`, [header.join(','), ...rows].join('\r\n'), 'text/csv;charset=utf-8');
  showToast('CSV exported.');
}

// ---------- Event Wiring ----------
$('add-entry-btn').addEventListener('click', openAddModal);
$('sidebar-add-btn').addEventListener('click', () => { closeSidebar(); openAddModal(); });
$('member-prompt-btn').addEventListener('click', openAddModal);

layoutCardsBtn.addEventListener('click', () => setLayoutMode('cards'));
layoutTableBtn.addEventListener('click', () => setLayoutMode('table'));

syncStatusBtn.addEventListener('click', async () => {
  const ok = await refreshAllData(true);
  if (ok) { applyRoleLayout(); render(); }
});

function openReportDialog() {
  closeSidebar();
  reportDate.value = toLocalDateStr();
  reportMember.value = isAdmin() ? 'all' : currentUser?.id || 'all';
  updateReportModalPreview();
  reportDialog.showModal();
}
$('open-report-btn').addEventListener('click', openReportDialog);
$('sidebar-report-btn').addEventListener('click', openReportDialog);

accountBtn.addEventListener('click', () => {
  closeSidebar();
  profileNameInput.value = currentProfile?.full_name || '';
  profileDeptInput.value = currentProfile?.department || '';
  profileMeta.textContent = `${currentUser?.email || ''} · Role: ${isAdmin() ? 'Admin' : 'Member'}`;
  connectionMeta.textContent = `Connected to ${currentConfig?.supabaseUrl || ''} (${currentConfig?.source || 'browser'})`;
  syncThemeUI();
  accountDialog.showModal();
});

profileForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const full_name = profileNameInput.value.trim();
  const department = profileDeptInput.value.trim();
  if (!full_name) return;
  const { error } = await supabase.from('profiles').update({ full_name, department }).eq('id', currentUser.id);
  if (error) { showToast(error.message || 'Could not save profile.'); return; }
  showToast('Profile saved.');
  await refreshAllData();
  applyRoleLayout();
  render();
});

$('signout-btn').addEventListener('click', async () => {
  if (accountDialog.open) accountDialog.close();
  await supabase.auth.signOut();
  showToast('Signed out.');
});
$('refresh-data-btn').addEventListener('click', async () => { const ok = await refreshAllData(true); if (ok) render(); });
$('export-csv-settings-btn').addEventListener('click', exportCsv);
$('export-csv-btn').addEventListener('click', exportCsv);
$('inline-export-csv-btn').addEventListener('click', exportCsv);

$('copy-report-btn').addEventListener('click', () => copyToClipboard(reportPreview.value, 'Report copied!'));
$('download-report-btn').addEventListener('click', () => { downloadBlob(`work-report-${reportDate.value || toLocalDateStr()}.txt`, reportPreview.value, 'text/plain;charset=utf-8'); showToast('Downloaded .txt'); });
$('inline-copy-report-btn').addEventListener('click', () => copyToClipboard(inlineReportPreview.value, 'Team report copied!'));
$('inline-download-report-btn').addEventListener('click', () => { downloadBlob(`agency-report-${inlineReportDate.value || toLocalDateStr()}.txt`, inlineReportPreview.value, 'text/plain;charset=utf-8'); showToast('Downloaded .txt'); });

copyInviteUrlBtn.addEventListener('click', () => copyToClipboard(window.location.origin + window.location.pathname, 'App link copied!'));
openCreateMemberBtn.addEventListener('click', openCreateMemberModal);
sidebarAddMemberBtn.addEventListener('click', () => { closeSidebar(); openCreateMemberModal(); });
$('ov-add-member-btn').addEventListener('click', openCreateMemberModal);

cmGenPwBtn.addEventListener('click', () => {
  cmPassword.value = generateStrongPassword(12);
  cmPassword.type = 'text';
  const tb = createMemberDialog.querySelector('[data-toggle-password="cm-password"]');
  if (tb) tb.textContent = 'Hide';
});
rpGenPwBtn.addEventListener('click', () => {
  rpPassword.value = generateStrongPassword(12);
  rpPassword.type = 'text';
  const tb = resetPwDialog.querySelector('[data-toggle-password="rp-password"]');
  if (tb) tb.textContent = 'Hide';
});

createMemberForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  showAlert(cmError, '');
  const fullName = cmName.value.trim();
  const department = cmDept.value.trim();
  const email = cmEmail.value.trim().toLowerCase();
  const password = cmPassword.value;
  const role = createMemberForm.querySelector('input[name="cmRole"]:checked')?.value === 'admin' ? 'admin' : 'member';
  if (!fullName) { showAlert(cmError, 'Please enter full name.'); cmName.focus(); return; }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showAlert(cmError, 'Enter a valid email address.'); cmEmail.focus(); return; }
  if (password.length < 6) { showAlert(cmError, 'Password must be at least 6 characters.'); cmPassword.focus(); return; }

  cmSubmitBtn.disabled = true;
  cmSubmitBtn.textContent = 'Creating…';
  try {
    await callAdminManageUser({ action: 'create', fullName, department, email, password, role });
    cmCredsText.value = `WorkLog Login\nName: ${fullName}\nRole: ${role === 'admin' ? 'Admin' : 'Member'}\nURL: ${window.location.origin + window.location.pathname}\nEmail: ${email}\nPassword: ${password}`;
    createMemberFields.hidden = true;
    createMemberSuccess.hidden = false;
    cmSubmitBtn.hidden = true;
    showToast(`Account created for ${fullName}!`);
    await refreshAllData();
    render();
  } catch (err) {
    showAlert(cmError, err.message || 'Could not create account.');
  } finally {
    cmSubmitBtn.disabled = false;
    cmSubmitBtn.textContent = 'Create Account';
  }
});
cmCopyCredsBtn.addEventListener('click', () => copyToClipboard(cmCredsText.value, 'ID & password copied!'));
cmCreateAnotherBtn.addEventListener('click', () => { resetCreateMemberModal(); cmName.focus(); });

resetPwForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  showAlert(rpError, '');
  const userId = rpUserId.value;
  const password = rpPassword.value;
  if (password.length < 6) { showAlert(rpError, 'Password must be at least 6 characters.'); rpPassword.focus(); return; }
  rpSubmitBtn.disabled = true;
  rpSubmitBtn.textContent = 'Updating…';
  try {
    await callAdminManageUser({ action: 'reset_password', userId, password });
    const m = profileMap.get(userId);
    rpCredsText.value = `WorkLog Password Updated\nEmail: ${m?.email || ''}\nNew Password: ${password}`;
    rpSuccess.hidden = false;
    rpSubmitBtn.hidden = true;
    rpPassword.disabled = true;
    showToast('Password updated!');
  } catch (err) {
    showAlert(rpError, err.message || 'Could not reset password.');
  } finally {
    rpSubmitBtn.disabled = false;
    rpSubmitBtn.textContent = 'Update Password';
  }
});
rpCopyCredsBtn.addEventListener('click', () => copyToClipboard(rpCredsText.value, 'Credentials copied!'));

reportScope.addEventListener('change', updateReportModalPreview);
reportDate.addEventListener('change', updateReportModalPreview);
reportMember.addEventListener('change', updateReportModalPreview);
reportDialog.querySelectorAll('input[name="reportFormat"]').forEach((r) => r.addEventListener('change', updateReportModalPreview));
inlineReportScope.addEventListener('change', renderInlineReportView);
inlineReportDate.addEventListener('change', renderInlineReportView);
inlineReportMember.addEventListener('change', renderInlineReportView);
inlineReportFormat.addEventListener('change', renderInlineReportView);

filterForm.addEventListener('submit', (e) => e.preventDefault());
searchInput.addEventListener('input', renderUpdatesView);
memberFilter.addEventListener('change', renderUpdatesView);
rangeFilter.addEventListener('change', renderUpdatesView);
dateFilter.addEventListener('change', renderUpdatesView);
statusFilter.addEventListener('change', renderUpdatesView);
reviewFilter.addEventListener('change', renderUpdatesView);
categoryFilter.addEventListener('change', renderUpdatesView);
clearFiltersBtn.addEventListener('click', () => { resetFilterValues(); renderUpdatesView(); });

document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || appView.hidden) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;
  if (document.querySelector('dialog[open]')) return;
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openAddModal(); }
  else if (e.key === '/') { e.preventDefault(); searchInput.focus(); }
});

// ---------- Boot ----------
syncThemeUI();
inlineReportDate.value = toLocalDateStr();
reportDate.value = toLocalDateStr();

const savedConfig = loadSavedConfig();
if (savedConfig) {
  initSupabase(savedConfig).catch((err) => {
    console.error(err);
    switchTopView('setup');
    showAlert(setupError, 'Could not connect to Supabase. Verify your URL and key.');
  });
} else {
  switchTopView('setup');
}
