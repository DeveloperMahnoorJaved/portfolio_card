/**
 * script.js  ·  DevCard Studio
 * ═══════════════════════════════════════════════════════════════
 *
 * Three independent subsystems wired together:
 *
 *  ┌─────────────────┐   profile data    ┌──────────────────────┐
 *  │  FORM SUBSYSTEM  │ ──────────────▶  │  PREVIEW SUBSYSTEM   │
 *  │  (Panel 1)       │  (live + submit) │  (Panel 2)           │
 *  └─────────────────┘                   └──────────────────────┘
 *           │                                       │
 *           │  localStorage                         │
 *           ▼                                       ▼
 *  ┌─────────────────────────────────────────────────────────────┐
 *  │                   THEME SUBSYSTEM (Panel 3)                  │
 *  │  colors · font · dark/light · animation toggles · reset      │
 *  └─────────────────────────────────────────────────────────────┘
 *
 * All state lives in a single `APP` object.
 * Changes immediately update CSS variables and/or DOM.
 * Everything persists to localStorage under `devcard_v3`.
 */

'use strict';

/* ═══════════════════════════════════════════════════════
   §1  CONSTANTS & DEFAULTS
═══════════════════════════════════════════════════════ */

const LS_KEY = 'devcard_v3';

const DEFAULT_AVATAR = 'https://api.dicebear.com/9.x/lorelei/svg?seed=DevCard&backgroundColor=1e1b2e&radius=50';

/** Factory defaults — Object.freeze prevents accidental mutation */
const DEFAULTS = Object.freeze({
  /* Profile data */
  imageUrl:  '',
  name:      '',
  role:      '',
  bio:       '',
  github:    '',
  linkedin:  '',
  instagram: '',
  online:    true,

  /* Theme */
  pageBg:    '#0d0b18',
  cardBg:    '#1a1630',
  accent:    '#f59e0b',
  textColor: '#f0ecff',
  font:      'Syne',
  mode:      'dark',   /* 'dark' | 'light' */

  /* Animations */
  floatOn:   true,
  glowOn:    true,
  hoverOn:   true,
  borderOn:  true,

  /* UI state */
  following: false,
});

/** Single mutable state object */
let APP = { ...DEFAULTS };


/* ═══════════════════════════════════════════════════════
   §2  DOM CACHE  (queried once — avoids repeated reflows)
═══════════════════════════════════════════════════════ */

const $ = id => document.getElementById(id);

const DOM = {
  html: document.documentElement,

  /* Form inputs */
  inpImageUrl:  $('inp-image-url'),
  inpName:      $('inp-name'),
  inpRole:      $('inp-role'),
  inpBio:       $('inp-bio'),
  inpGithub:    $('inp-github'),
  inpLinkedin:  $('inp-linkedin'),
  inpInstagram: $('inp-instagram'),
  inpOnline:    $('inp-online'),
  bioCount:     $('bio-count'),
  errName:      $('err-name'),
  errRole:      $('err-role'),
  statusLbl:    $('status-toggle-lbl'),
  btnUpdate:    $('btn-update'),
  editForm:     $('edit-form'),

  /* Drag & drop */
  dropZone:     $('drop-zone'),
  dropPreview:  $('drop-preview'),
  fileInput:    $('file-input'),

  /* Preview card */
  profileCard:  $('profile-card'),
  cardRing:     null,                   /* queried after render */
  prevAvatar:   $('preview-avatar'),
  prevName:     $('preview-name'),
  prevRoleText: $('preview-role-text'),
  prevBio:      $('preview-bio'),
  prevGithub:   $('preview-github'),
  prevLinkedin: $('preview-linkedin'),
  prevInstagram:$('preview-instagram'),
  prevStatusDot:$('preview-status-dot'),
  prevStatusLbl:$('preview-status-label'),
  followBtn:    $('follow-btn'),
  followIcon:   $('follow-icon'),
  followText:   $('follow-text'),

  /* Theme controls */
  modeBtn:      $('mode-btn'),
  modeIcon:     $('mode-icon'),
  thPageBg:     $('th-page-bg'),
  thCardBg:     $('th-card-bg'),
  thAccent:     $('th-accent'),
  thText:       $('th-text'),
  fontSelect:   $('font-select'),
  fontPreview:  $('font-preview'),
  swFloat:      $('sw-float'),
  swGlow:       $('sw-glow'),
  swHover:      $('sw-hover'),
  swBorder:     $('sw-border'),
  resetBtn:     $('reset-btn'),

  /* Toast */
  toast:        $('toast'),
  toastText:    $('toast-text'),
};


/* ═══════════════════════════════════════════════════════
   §3  UTILITIES
═══════════════════════════════════════════════════════ */

/* ── LocalStorage ── */
const Storage = {
  save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(APP)); }
    catch (e) { console.warn('[devcard] storage write failed:', e.message); }
  },
  load() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch { return {}; }
  },
};

/* ── Debounce — for live-as-you-type updates ── */
function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

/* ── CSS variable writer ── */
function cssVar(prop, val) {
  DOM.html.style.setProperty(prop, val);
}

/* ── Hex → rgba ── */
function hexToRgba(hex, alpha) {
  const full = hex.length === 4
    ? '#' + hex[1]+hex[1]+hex[2]+hex[2]+hex[3]+hex[3]
    : hex;
  const r = parseInt(full.slice(1,3),16);
  const g = parseInt(full.slice(3,5),16);
  const b = parseInt(full.slice(5,7),16);
  return `rgba(${r},${g},${b},${alpha})`;
}

/* ── Accent + derived vars ── */
function applyAccent(hex) {
  cssVar('--c-accent',      hex);
  cssVar('--c-accent-glow', hexToRgba(hex, 0.25));
  cssVar('--c-accent-dim',  hexToRgba(hex, 0.10));
}

/* ── Validate a URL (permissive — allows relative "#" too) ── */
function isValidUrl(str) {
  if (!str || str === '#') return true;
  try { new URL(str); return true; }
  catch { return false; }
}

/* ── Toast ── */
let toastTimer;
function showToast(msg, ms = 2600) {
  DOM.toastText.textContent = msg;
  DOM.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => DOM.toast.classList.remove('show'), ms);
}

/* ── Trigger card update animation ── */
function flashCard() {
  DOM.profileCard.classList.remove('updating');
  /* Force reflow so re-adding the class triggers the animation */
  void DOM.profileCard.offsetWidth;
  DOM.profileCard.classList.add('updating');
  DOM.profileCard.addEventListener('animationend', () => {
    DOM.profileCard.classList.remove('updating');
  }, { once: true });
}


/* ═══════════════════════════════════════════════════════
   §4  VALIDATION
═══════════════════════════════════════════════════════ */

function validate() {
  let valid = true;

  /* Name */
  const name = DOM.inpName.value.trim();
  if (!name) {
    DOM.errName.textContent = 'Name is required.';
    DOM.inpName.classList.add('invalid');
    valid = false;
  } else {
    DOM.errName.textContent = '';
    DOM.inpName.classList.remove('invalid');
  }

  /* Role */
  const role = DOM.inpRole.value.trim();
  if (!role) {
    DOM.errRole.textContent = 'Role is required.';
    DOM.inpRole.classList.add('invalid');
    valid = false;
  } else {
    DOM.errRole.textContent = '';
    DOM.inpRole.classList.remove('invalid');
  }

  return valid;
}

/* Clear a field's invalid state as the user types */
function clearError(inputEl, errorEl) {
  if (inputEl.value.trim()) {
    inputEl.classList.remove('invalid');
    errorEl.textContent = '';
  }
}


/* ═══════════════════════════════════════════════════════
   §5  PROFILE PREVIEW UPDATER
═══════════════════════════════════════════════════════ */

/**
 * Push APP profile values to the live preview card.
 * @param {boolean} animate  Play the pulse animation
 */
function updatePreview(animate = false) {
  /* Avatar */
  const src = APP.imageUrl || DEFAULT_AVATAR;
  if (DOM.prevAvatar.src !== src) {
    DOM.prevAvatar.style.opacity = '0.5';
    DOM.prevAvatar.src = src;
    DOM.prevAvatar.onload  = () => (DOM.prevAvatar.style.opacity = '');
    DOM.prevAvatar.onerror = () => {
      DOM.prevAvatar.src = DEFAULT_AVATAR;
      DOM.prevAvatar.style.opacity = '';
    };
    /* Keep drop-zone thumb in sync */
    DOM.dropPreview.src = src;
  }

  /* Text fields — only update DOM if value changed (avoid reflow) */
  setTextIfChanged(DOM.prevName,     APP.name     || 'Your Name');
  setTextIfChanged(DOM.prevRoleText, APP.role     || 'Your Role');
  setTextIfChanged(DOM.prevBio,      APP.bio      || 'Your short bio will appear here. Fill in the form on the left to get started.');

  /* Social links */
  setSocialLink(DOM.prevGithub,    APP.github);
  setSocialLink(DOM.prevLinkedin,  APP.linkedin);
  setSocialLink(DOM.prevInstagram, APP.instagram);

  /* Online / Offline status */
  DOM.prevStatusDot.classList.toggle('offline', !APP.online);
  DOM.prevStatusLbl.textContent = APP.online ? 'Online' : 'Offline';

  /* Animate */
  if (animate) flashCard();
}

function setTextIfChanged(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

function setSocialLink(anchorEl, url) {
  anchorEl.href = url && isValidUrl(url) ? url : '#';
  anchorEl.style.opacity = url ? '1' : '0.35';
  anchorEl.title = url ? new URL(url.startsWith('http') ? url : 'https://'+url).hostname : '';
}


/* ═══════════════════════════════════════════════════════
   §6  THEME APPLIERS
═══════════════════════════════════════════════════════ */

function applyThemeColors() {
  cssVar('--c-page-bg', APP.pageBg);
  cssVar('--c-card-bg', APP.cardBg);
  cssVar('--c-text',    APP.textColor);
  applyAccent(APP.accent);
}

function applyFont() {
  const stack = `'${APP.font}', sans-serif`;
  cssVar('--font-body', stack);
  DOM.fontPreview.style.fontFamily = stack;
}

function applyMode() {
  DOM.html.setAttribute('data-theme', APP.mode);
  DOM.modeIcon.className = APP.mode === 'dark' ? 'fa-solid fa-moon' : 'fa-solid fa-sun';
  DOM.modeBtn.setAttribute('aria-label',
    `Switch to ${APP.mode === 'dark' ? 'light' : 'dark'} mode`);
}

function applyAnimationClasses() {
  const c = DOM.profileCard.classList;
  c.toggle('float-on',  APP.floatOn);
  c.toggle('glow-on',   APP.glowOn);
  c.toggle('hover-on',  APP.hoverOn);
  c.toggle('border-on', APP.borderOn);
}

function applyFollowState() {
  const f = APP.following;
  DOM.followBtn.classList.toggle('is-following', f);
  DOM.followBtn.setAttribute('aria-pressed', String(f));
  DOM.followIcon.className = f ? 'fa-solid fa-user-check' : 'fa-solid fa-user-plus';
  DOM.followText.textContent = f ? 'Following' : 'Follow';
}

/** Sync all form controls to APP state (called on init and reset) */
function syncFormControls() {
  DOM.inpImageUrl.value   = APP.imageUrl;
  DOM.inpName.value       = APP.name;
  DOM.inpRole.value       = APP.role;
  DOM.inpBio.value        = APP.bio;
  DOM.inpGithub.value     = APP.github;
  DOM.inpLinkedin.value   = APP.linkedin;
  DOM.inpInstagram.value  = APP.instagram;
  DOM.inpOnline.checked   = APP.online;
  DOM.statusLbl.textContent = APP.online ? 'Online' : 'Offline';
  DOM.bioCount.textContent  = `${APP.bio.length} / 240`;
  DOM.thPageBg.value      = APP.pageBg;
  DOM.thCardBg.value      = APP.cardBg;
  DOM.thAccent.value      = APP.accent;
  DOM.thText.value        = APP.textColor;
  DOM.fontSelect.value    = APP.font;
  DOM.swFloat.checked     = APP.floatOn;
  DOM.swGlow.checked      = APP.glowOn;
  DOM.swHover.checked     = APP.hoverOn;
  DOM.swBorder.checked    = APP.borderOn;
}

/** Apply everything from APP state to DOM */
function applyAll(save = true) {
  applyThemeColors();
  applyFont();
  applyMode();
  applyAnimationClasses();
  applyFollowState();
  updatePreview(false);
  syncFormControls();
  if (save) Storage.save();
}


/* ═══════════════════════════════════════════════════════
   §7  DRAG-AND-DROP IMAGE UPLOAD
═══════════════════════════════════════════════════════ */

function initDragDrop() {
  const zone = DOM.dropZone;

  /* Click to open file picker */
  zone.addEventListener('click', () => DOM.fileInput.click());
  zone.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); DOM.fileInput.click(); }
  });

  /* File input change */
  DOM.fileInput.addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (file) readImageFile(file);
  });

  /* Drag events */
  zone.addEventListener('dragover', e => {
    e.preventDefault();
    zone.classList.add('drag-over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('dragend',   () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) readImageFile(file);
  });
}

/** Read a File object and set it as the current avatar */
function readImageFile(file) {
  const reader = new FileReader();
  reader.onload = e => {
    const dataUrl = e.target.result;
    APP.imageUrl = dataUrl;
    DOM.inpImageUrl.value = '';          /* Clear URL field */
    DOM.dropPreview.src   = dataUrl;
    DOM.prevAvatar.src    = dataUrl;
    Storage.save();
    showToast('📸 Image uploaded!');
  };
  reader.readAsDataURL(file);
}


/* ═══════════════════════════════════════════════════════
   §8  FORM EVENT LISTENERS
═══════════════════════════════════════════════════════ */

function initFormListeners() {

  /* ── Bio character counter ── */
  DOM.inpBio.addEventListener('input', () => {
    DOM.bioCount.textContent = `${DOM.inpBio.value.length} / 240`;
  });

  /* ── Clear errors on input ── */
  DOM.inpName.addEventListener('input', () => clearError(DOM.inpName, DOM.errName));
  DOM.inpRole.addEventListener('input', () => clearError(DOM.inpRole, DOM.errRole));

  /* ── Online toggle label ── */
  DOM.inpOnline.addEventListener('change', () => {
    DOM.statusLbl.textContent = DOM.inpOnline.checked ? 'Online' : 'Offline';
  });

  /* ── Image URL: update drop preview as user types ── */
  DOM.inpImageUrl.addEventListener('input', debounce(() => {
    const url = DOM.inpImageUrl.value.trim();
    if (url) {
      DOM.dropPreview.src = url;
      DOM.dropPreview.onerror = () => (DOM.dropPreview.src = DEFAULT_AVATAR);
    }
  }, 600));

  /* ── LIVE UPDATE — as user types (debounced 350ms) ── */
  const liveFields = [
    DOM.inpName, DOM.inpRole, DOM.inpBio,
    DOM.inpGithub, DOM.inpLinkedin, DOM.inpInstagram,
    DOM.inpImageUrl,
  ];

  const debouncedLiveUpdate = debounce(() => {
    readFormIntoApp();
    updatePreview(false);
    Storage.save();
  }, 350);

  liveFields.forEach(el => el.addEventListener('input', debouncedLiveUpdate));
  DOM.inpOnline.addEventListener('change', () => {
    APP.online = DOM.inpOnline.checked;
    updatePreview(false);
    Storage.save();
  });

  /* ── SUBMIT: "Update Profile" button ── */
  DOM.editForm.addEventListener('submit', e => {
    e.preventDefault();
    if (!validate()) return;
    readFormIntoApp();
    updatePreview(true);
    Storage.save();
    showToast('✅ Profile updated successfully!');
  });
}

/**
 * Read all form values into APP.
 * Called on live update and on submit.
 */
function readFormIntoApp() {
  const url = DOM.inpImageUrl.value.trim();
  /* Only replace with URL if no file data URL is set */
  if (url && !APP.imageUrl.startsWith('data:')) APP.imageUrl = url;
  if (!url && !APP.imageUrl.startsWith('data:')) APP.imageUrl = '';

  APP.name      = DOM.inpName.value.trim();
  APP.role      = DOM.inpRole.value.trim();
  APP.bio       = DOM.inpBio.value.trim();
  APP.github    = DOM.inpGithub.value.trim();
  APP.linkedin  = DOM.inpLinkedin.value.trim();
  APP.instagram = DOM.inpInstagram.value.trim();
  APP.online    = DOM.inpOnline.checked;
}


/* ═══════════════════════════════════════════════════════
   §9  THEME EVENT LISTENERS
═══════════════════════════════════════════════════════ */

function initThemeListeners() {

  /* ── Color pickers — live input ── */
  DOM.thPageBg.addEventListener('input', e => {
    APP.pageBg = e.target.value;
    cssVar('--c-page-bg', APP.pageBg);
    debouncedSave();
  });
  DOM.thPageBg.addEventListener('change', () => { Storage.save(); showToast('🎨 Page background updated'); });

  DOM.thCardBg.addEventListener('input', e => {
    APP.cardBg = e.target.value;
    cssVar('--c-card-bg', APP.cardBg);
    debouncedSave();
  });
  DOM.thCardBg.addEventListener('change', () => { Storage.save(); showToast('🎨 Card background updated'); });

  DOM.thAccent.addEventListener('input', e => {
    APP.accent = e.target.value;
    applyAccent(APP.accent);
    debouncedSave();
  });
  DOM.thAccent.addEventListener('change', () => { Storage.save(); showToast('✦ Accent colour updated'); });

  DOM.thText.addEventListener('input', e => {
    APP.textColor = e.target.value;
    cssVar('--c-text', APP.textColor);
    debouncedSave();
  });
  DOM.thText.addEventListener('change', () => { Storage.save(); showToast('🖊 Text colour updated'); });

  /* ── Font selector ── */
  DOM.fontSelect.addEventListener('change', e => {
    APP.font = e.target.value;
    applyFont();
    Storage.save();
    showToast(`Aa  Font → ${APP.font}`);
  });

  /* ── Animation toggles ── */
  DOM.swFloat.addEventListener('change', e => {
    APP.floatOn = e.target.checked;
    DOM.profileCard.classList.toggle('float-on', APP.floatOn);
    DOM.profileCard.style.animationPlayState = '';
    Storage.save();
    showToast(APP.floatOn ? '◎ Float on' : '◉ Float off');
  });

  DOM.swGlow.addEventListener('change', e => {
    APP.glowOn = e.target.checked;
    DOM.profileCard.classList.toggle('glow-on', APP.glowOn);
    Storage.save();
    showToast(APP.glowOn ? '✦ Glow on' : 'Glow off');
  });

  DOM.swHover.addEventListener('change', e => {
    APP.hoverOn = e.target.checked;
    DOM.profileCard.classList.toggle('hover-on', APP.hoverOn);
    Storage.save();
    showToast(APP.hoverOn ? '↑ Hover lift on' : 'Hover lift off');
  });

  DOM.swBorder.addEventListener('change', e => {
    APP.borderOn = e.target.checked;
    DOM.profileCard.classList.toggle('border-on', APP.borderOn);
    Storage.save();
    showToast(APP.borderOn ? '◈ Border ring on' : 'Border ring off');
  });

  /* ── Dark / Light mode ── */
  DOM.modeBtn.addEventListener('click', () => {
    APP.mode = APP.mode === 'dark' ? 'light' : 'dark';
    applyMode();
    Storage.save();
    showToast(APP.mode === 'dark' ? '🌙 Dark mode' : '☀️ Light mode');
  });

  /* ── Reset all ── */
  DOM.resetBtn.addEventListener('click', () => {
    APP = { ...DEFAULTS };
    applyAll(true);
    showToast('↺ Reset to defaults');
  });
}


/* ═══════════════════════════════════════════════════════
   §10  MISCELLANEOUS UI LISTENERS
═══════════════════════════════════════════════════════ */

function initMiscListeners() {

  /* Follow button */
  DOM.followBtn.addEventListener('click', () => {
    APP.following = !APP.following;
    applyFollowState();
    Storage.save();
    showToast(APP.following ? '🎉 Following!' : 'Unfollowed');
  });

  /* Pause float animation on hover to avoid jank with hover-lift */
  DOM.profileCard.addEventListener('mouseenter', () => {
    if (APP.floatOn) DOM.profileCard.style.animationPlayState = 'paused';
  });
  DOM.profileCard.addEventListener('mouseleave', () => {
    if (APP.floatOn) DOM.profileCard.style.animationPlayState = 'running';
  });
}


/* ═══════════════════════════════════════════════════════
   §11  DEBOUNCED SAVE (for rapid picker events)
═══════════════════════════════════════════════════════ */

const debouncedSave = debounce(() => Storage.save(), 500);


/* ═══════════════════════════════════════════════════════
   §12  INITIALISATION
═══════════════════════════════════════════════════════ */

function init() {
  /* 1. Load saved state and merge with defaults */
  const saved = Storage.load();
  APP = { ...DEFAULTS, ...saved };

  /* 2. Apply all state to DOM (no save needed — already persisted) */
  applyAll(false);

  /* 3. Wire up event listeners */
  initDragDrop();
  initFormListeners();
  initThemeListeners();
  initMiscListeners();

  /* 4. Entrance animation on the profile card */
  DOM.profileCard.style.opacity   = '0';
  DOM.profileCard.style.transform = 'translateY(24px)';
  DOM.profileCard.style.transition =
    'opacity 0.65s ease, transform 0.65s cubic-bezier(0.22,1,0.36,1)';

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      DOM.profileCard.style.opacity   = '';
      DOM.profileCard.style.transform = '';
      setTimeout(() => { DOM.profileCard.style.transition = ''; }, 750);
    });
  });

  /* 5. Show welcome toast only on truly first visit */
  if (!saved || Object.keys(saved).length === 0) {
    setTimeout(() => showToast('👋 Welcome! Fill in your details to get started.', 3500), 900);
  }
}

/* Boot when DOM is ready */
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}