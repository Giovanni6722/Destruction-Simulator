// Login bar and "Create account" popup. Uses the same /api/accounts/ endpoints as the Post Build dialog.
const $ = (id) => document.getElementById(id);

async function api(path, body) {
  const options = { credentials: 'same-origin' };
  if (body) {
    const { csrfToken } = await (await fetch('/api/accounts/csrf/', { credentials: 'same-origin' })).json();
    Object.assign(options, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken } });
  }
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error([data.error ?? `Server error (${response.status})`].flat().join(' '));
  return data;
}

function say(id, text, kind = '') {
  $(id).textContent = text;
  $(id).className = `message ${kind}`;
}

function showUser(name) {
  $('login-bar').hidden = Boolean(name);
  $('login-status').hidden = !name;
  $('login-name').textContent = name ? `Logged in as ${name}` : '';
}

const account = $('account-dialog');
$('account-dialog').querySelector('[data-close]').onclick = () => account.close();

$('create-account').onclick = () => {
  $('account-form').reset();
  say('account-message', '');
  account.showModal();
};

$('login-bar').onsubmit = async (e) => {
  e.preventDefault();
  const form = new FormData(e.target);
  try {
    const user = await api('/api/accounts/login/', { username: form.get('username'), password: form.get('password') });
    say('login-message', '');
    e.target.reset();
    showUser(user.username ?? form.get('username'));
  } catch (error) {
    say('login-message', error.message, 'bad');
  }
};

$('account-form').onsubmit = async (e) => {
  e.preventDefault();
  const form = new FormData(e.target);
  if (form.get('password') !== form.get('confirm')) return say('account-message', 'Passwords do not match.', 'bad');
  $('account-submit').disabled = true;
  try {
    const login = { username: form.get('username'), password: form.get('password') };
    await api('/api/accounts/register/', { ...login, email: form.get('email') });
    const user = await api('/api/accounts/login/', login);
    account.close();
    showUser(user.username ?? login.username);
  } catch (error) {
    say('account-message', error.message, 'bad');
  }
  $('account-submit').disabled = false;
};

$('logout').onclick = async () => {
  await api('/api/accounts/logout/', {}).catch(() => {});
  showUser(null);
};

api('/api/accounts/profile/').then((user) => showUser(user.username), () => {});
