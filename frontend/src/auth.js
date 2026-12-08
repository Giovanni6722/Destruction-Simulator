// Login, registration, and account recovery.
const $ = (id) => document.getElementById(id);

async function api(path, body) {
  const options = { credentials: 'same-origin' };

  if (body) {
    const response = await fetch('/api/accounts/csrf/', {
      credentials: 'same-origin',
    });

    const { csrfToken } = await response.json();

    Object.assign(options, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: {
        'Content-Type': 'application/json',
        'X-CSRFToken': csrfToken,
      },
    });
  }

  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      [data.error ?? `Server error (${response.status})`].flat().join(' ')
    );
  }

  return data;
}

function say(id, text, kind = '') {
  const element = $(id);
  if (!element) return;

  element.textContent = text;
  element.className = `message ${kind}`;
}

function showUser(name) {
  if ($('login-bar')) $('login-bar').hidden = Boolean(name);
  if ($('login-status')) $('login-status').hidden = !name;

  if ($('login-name')) {
    $('login-name').textContent = name ? `Logged in as ${name}` : '';
  }
}

function openDialog(dialogId, formId, messageId) {
  const dialog = $(dialogId);
  if (!dialog) return;

  if (formId) $(formId)?.reset();
  if (messageId) say(messageId, '');

  dialog.showModal();
}

function closeDialog(dialogId) {
  const dialog = $(dialogId);
  if (dialog?.open) dialog.close();
}

// Close buttons for account and recovery dialogs.
document.querySelectorAll('dialog [data-close]').forEach((button) => {
  button.addEventListener('click', () => {
    button.closest('dialog')?.close();
  });
});

// Create account.
$('create-account')?.addEventListener('click', () => {
  openDialog('account-dialog', 'account-form', 'account-message');
});

// Login.
$('login-bar')?.addEventListener('submit', async (e) => {
  e.preventDefault();

  const form = new FormData(e.target);
  const username = form.get('username');
  const password = form.get('password');

  try {
    const user = await api('/api/accounts/login/', {
      username,
      password,
    });

    say('login-message', '');
    e.target.reset();
    showUser(user.username ?? username);
  } catch (error) {
    say('login-message', error.message, 'bad');
  }
});

// Registration.
$('account-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();

  const form = new FormData(e.target);

  if (form.get('password') !== form.get('confirm')) {
    return say('account-message', 'Passwords do not match.', 'bad');
  }

  const submit = $('account-submit');
  if (submit) submit.disabled = true;

  try {
    const login = {
      username: form.get('username'),
      password: form.get('password'),
    };

    await api('/api/accounts/register/', {
      ...login,
      email: form.get('email'),
    });

    const user = await api('/api/accounts/login/', login);

    closeDialog('account-dialog');
    showUser(user.username ?? login.username);
  } catch (error) {
    say('account-message', error.message, 'bad');
  } finally {
    if (submit) submit.disabled = false;
  }
});

// Forgot username.
$('forgot-username')?.addEventListener('click', () => {
  openDialog(
    'username-recovery-dialog',
    'username-recovery-form',
    'username-recovery-message'
  );
});

$('username-recovery-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();

  const form = new FormData(e.target);
  const submit = $('username-recovery-submit');

  if (submit) submit.disabled = true;

  try {
    const result = await api('/api/accounts/forgot-username/', {
      email: form.get('email'),
    });

    say('username-recovery-message', result.message, 'good');
    e.target.reset();
  } catch (error) {
    say('username-recovery-message', error.message, 'bad');
  } finally {
    if (submit) submit.disabled = false;
  }
});

// Forgot password.
$('forgot-password')?.addEventListener('click', () => {
  openDialog(
    'password-recovery-dialog',
    'password-recovery-form',
    'password-recovery-message'
  );
});

$('password-recovery-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();

  const form = new FormData(e.target);
  const submit = $('password-recovery-submit');

  if (submit) submit.disabled = true;

  try {
    const result = await api('/api/accounts/forgot-password/', {
      email: form.get('email'),
    });

    say('password-recovery-message', result.message, 'good');
    e.target.reset();
  } catch (error) {
    say('password-recovery-message', error.message, 'bad');
  } finally {
    if (submit) submit.disabled = false;
  }
});

// Password reset.
let resetToken = null;

$('reset-password-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();

  const form = new FormData(e.target);
  const password = form.get('password');
  const confirm = form.get('confirm');
  const submit = $('reset-password-submit');

  if (password !== confirm) {
    return say('reset-password-message', 'Passwords do not match.', 'bad');
  }

  if (!resetToken) {
    return say(
      'reset-password-message',
      'Your reset link is invalid or has expired.',
      'bad'
    );
  }

  if (submit) submit.disabled = true;

  try {
    const result = await api('/api/accounts/reset-password/', {
      token: resetToken,
      password,
    });

    resetToken = null;
    closeDialog('reset-password-dialog');

    say('login-message', result.message, 'good');
    showUser(null);
  } catch (error) {
    say('reset-password-message', error.message, 'bad');
  } finally {
    if (submit) submit.disabled = false;
  }
});

// Logout.
$('logout')?.addEventListener('click', async () => {
  await api('/api/accounts/logout/', {}).catch(() => {});
  showUser(null);
});

// Check whether a user is already logged in.
api('/api/accounts/profile/')
  .then((user) => showUser(user.username))
  .catch(() => {});

// Check whether the page was opened using a password reset link.
const params = new URLSearchParams(window.location.search);
const tokenFromUrl = params.get('reset_token')
  ?? (window.location.search.includes('=')
    ? null
    : params.keys().next().value);

if (tokenFromUrl) {
  resetToken = tokenFromUrl;

  // Remove the sensitive token from the visible browser address.
  window.history.replaceState(
    {},
    document.title,
    window.location.pathname + window.location.hash
  );

  openDialog(
    'reset-password-dialog',
    'reset-password-form',
    'reset-password-message'
  );
}