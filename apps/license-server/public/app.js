// Administration page of the licence server. Plain JavaScript, no build step. Every value coming
// from the server is inserted with textContent (never innerHTML).

const API = '/api/v1/admin';
const FEATURES = { whatsapp: 'WhatsApp', ai: 'Réceptionniste IA', telephony: 'Téléphonie', marketing: 'Campagnes' };
const PLANS = { LIFETIME: 'À vie', SUBSCRIPTION: 'Abonnement' };
const STATUSES = { ACTIVE: 'Active', SUSPENDED: 'Suspendue', REVOKED: 'Révoquée' };

const main = document.getElementById('main');
const tabsEl = document.getElementById('tabs');
const whoEl = document.getElementById('who');
const toastEl = document.getElementById('toast');

// ─────────── helpers ───────────

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

class ApiError extends Error {
  constructor(status, body) {
    super(body?.message || `Erreur ${status}`);
    this.status = status;
    this.code = body?.code;
    this.issues = body?.issues || [];
  }
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(API + path, {
    method,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'dcl-admin' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && path !== '/login') {
      state.me = null;
      render();
    }
    throw new ApiError(res.status, data);
  }
  return data;
}

function toast(message, bad = false) {
  toastEl.textContent = message;
  toastEl.className = bad ? 'toast bad' : 'toast';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => toastEl.classList.add('hidden'), 4000);
}

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('fr-FR', { timeZone: 'Africa/Algiers' }) : '—');
const fmtDateTime = (v) =>
  v ? new Date(v).toLocaleString('fr-FR', { timeZone: 'Africa/Algiers', dateStyle: 'short', timeStyle: 'short' }) : '—';
const fmtSize = (n) => `${(n / 1048576).toFixed(1)} Mo`;
const dateInput = (v) => (v ? String(v).slice(0, 10) : '');
const daysAgo = (v) => (Date.now() - new Date(v).getTime()) / 86400000;

/** Form helper: shows field errors returned by the server under the matching inputs. */
function showErrors(form, err) {
  form.querySelectorAll('.error').forEach((e) => e.remove());
  const general = [];
  for (const issue of err.issues || []) {
    const input = form.querySelector(`[name="${CSS.escape(issue.path.split('.')[0])}"]`);
    if (input) input.closest('div')?.append(h('p', { class: 'error' }, issue.message));
    else general.push(issue.message);
  }
  if (!err.issues?.length || general.length) form.append(h('p', { class: 'error' }, general.join(' — ') || err.message));
}

function field(label, input, hint) {
  return h('div', {}, h('label', {}, label), input, hint ? h('p', { class: 'muted' }, hint) : null);
}

async function submitting(form, fn) {
  const btn = form.querySelector('button[type="submit"]');
  if (btn) btn.disabled = true;
  form.querySelectorAll('.error').forEach((e) => e.remove());
  try {
    await fn();
  } catch (err) {
    if (err instanceof ApiError) showErrors(form, err);
    else showErrors(form, { message: 'Connexion impossible au serveur.' });
  } finally {
    if (btn) btn.disabled = false;
  }
}

function openDialog(title, content) {
  const dlg = h('dialog', {}, h('h2', {}, title), content);
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
  return dlg;
}

function copyButton(text) {
  return h('button', {
    type: 'button',
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(text);
        toast('Copié');
      } catch {
        toast('Copie impossible : sélectionnez le texte', true);
      }
    },
  }, 'Copier');
}

// ─────────── state & routing ───────────

const TABS = [
  ['overview', 'Tableau de bord'],
  ['clinics', 'Cliniques'],
  ['licenses', 'Licences'],
  ['installations', 'Installations'],
  ['releases', 'Versions'],
  ['audit', 'Journal'],
  ['account', 'Compte'],
];
const state = { me: null, tab: location.hash.slice(1) || 'overview' };

window.addEventListener('hashchange', () => {
  state.tab = location.hash.slice(1) || 'overview';
  render();
});

function renderTabs() {
  tabsEl.replaceChildren(
    ...TABS.map(([id, label]) =>
      h('button', { class: state.tab === id ? 'active' : '', onclick: () => (location.hash = id) }, label),
    ),
  );
}

async function render() {
  if (!state.me) {
    tabsEl.classList.add('hidden');
    whoEl.replaceChildren();
    return renderLogin();
  }
  tabsEl.classList.remove('hidden');
  whoEl.replaceChildren(
    state.me.name,
    h('button', {
      onclick: async () => {
        await api('/logout', { method: 'POST' }).catch(() => null);
        state.me = null;
        render();
      },
    }, 'Déconnexion'),
  );
  renderTabs();
  main.replaceChildren(h('p', { class: 'muted' }, 'Chargement…'));
  const view = VIEWS[state.tab] || VIEWS.overview;
  try {
    await view();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    main.replaceChildren(h('div', { class: 'alert bad' }, err.message || 'Erreur'));
  }
}

// ─────────── login / setup ───────────

async function renderLogin() {
  const { needsSetup } = await api('/setup');
  if (needsSetup) {
    const form = h('form', { class: 'card narrow' },
      h('h1', {}, 'Premier administrateur'),
      h('p', { class: 'muted' }, "Le code d'installation se trouve dans le fichier storage/setup-token.txt du serveur de licences (Gestionnaire de fichiers)."),
      field("Code d'installation", h('input', { name: 'token', required: true, autocomplete: 'off' })),
      field('Nom', h('input', { name: 'name', required: true })),
      field('E-mail', h('input', { name: 'email', type: 'email', required: true, autocomplete: 'username' })),
      field('Mot de passe (12 caractères minimum)', h('input', { name: 'password', type: 'password', required: true, minlength: 12, autocomplete: 'new-password' })),
      h('div', { class: 'actions' }, h('button', { class: 'primary', type: 'submit' }, 'Créer le compte')),
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submitting(form, async () => {
        state.me = await api('/setup', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
        render();
      });
    });
    return main.replaceChildren(form);
  }
  const form = h('form', { class: 'card narrow' },
    h('h1', {}, 'Connexion'),
    field('E-mail', h('input', { name: 'email', type: 'email', required: true, autocomplete: 'username' })),
    field('Mot de passe', h('input', { name: 'password', type: 'password', required: true, autocomplete: 'current-password' })),
    h('div', { class: 'actions' }, h('button', { class: 'primary', type: 'submit' }, 'Se connecter')),
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submitting(form, async () => {
      state.me = await api('/login', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
      render();
    });
  });
  main.replaceChildren(form);
}

// ─────────── views ───────────

const VIEWS = {
  async overview() {
    const o = await api('/overview');
    const licenseJson = JSON.stringify({ serverUrl: o.serverUrl, publicKey: o.publicKey }, null, 2);
    main.replaceChildren(
      h('h1', {}, 'Tableau de bord'),
      h('div', { class: 'grid' },
        stat('Cliniques', o.counts.clinics),
        stat('Licences actives', `${o.counts.activeLicenses} / ${o.counts.licenses}`),
        stat('Installations', o.counts.installations),
        stat('Vues depuis 7 jours', o.counts.seenLast7Days),
        stat('Dernière version publiée', o.latestRelease || '—'),
      ),
      h('h2', {}, 'Fichier license.json des installations'),
      h('div', { class: 'card' },
        h('p', {}, 'Avant de livrer un paquet DentClinic à une clinique, remplacez le contenu du fichier license.json (à la racine du paquet) par :'),
        h('pre', { class: 'key mono' }, licenseJson),
        h('div', { class: 'actions' }, copyButton(licenseJson)),
        h('p', { class: 'muted' },
          `Les installations fonctionnent ${o.graceDays} jours sans joindre ce serveur (délai de grâce). ` +
          'Sauvegardez le fichier storage/signing-key.pem : sans lui, toutes les installations devraient recevoir un nouveau license.json.'),
      ),
      h('p', { class: 'muted' }, `Serveur de licences ${o.version}`),
    );
  },

  async clinics() {
    const clinics = await api('/clinics');
    main.replaceChildren(
      h('h1', {}, 'Cliniques'),
      h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => clinicDialog() }, 'Nouvelle clinique')),
      h('h2', {}, `${clinics.length} clinique(s)`),
      table(['Nom', 'Contact', 'Téléphone', 'E-mail', 'Wilaya', 'Licences', ''], clinics.map((c) => [
        h('strong', {}, c.name),
        c.contactName || '—',
        c.phone || '—',
        c.email || '—',
        c.wilayaCode ?? '—',
        String(c.licenseCount),
        h('div', { class: 'actions' },
          h('button', { onclick: () => licenseDialog({ clinicId: c.id, clinicName: c.name }) }, 'Nouvelle licence'),
          h('button', { onclick: () => clinicDialog(c) }, 'Modifier'),
          c.licenseCount === 0
            ? h('button', {
                class: 'danger',
                onclick: async () => {
                  if (!confirm(`Supprimer la clinique « ${c.name} » ?`)) return;
                  try {
                    await api(`/clinics/${c.id}`, { method: 'DELETE' });
                    toast('Clinique supprimée');
                    render();
                  } catch (err) {
                    toast(err.message, true);
                  }
                },
              }, 'Supprimer')
            : null,
        ),
      ])),
    );
  },

  async licenses() {
    const [licenses, clinics] = await Promise.all([api('/licenses'), api('/clinics')]);
    main.replaceChildren(
      h('h1', {}, 'Licences'),
      clinics.length
        ? h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => licenseDialog({ clinics }) }, 'Nouvelle licence'))
        : h('div', { class: 'alert' }, "Créez d'abord une clinique."),
      h('h2', {}, `${licenses.length} licence(s)`),
      table(['Clinique', 'Clé', 'Formule', 'Options', 'Fin / maintenance', 'Installations', 'État', ''], licenses.map((l) => [
        h('strong', {}, l.clinic.name),
        h('span', { class: 'mono' }, `DCL-…-${l.keyHint}`),
        PLANS[l.plan],
        l.features.map((f) => FEATURES[f]).join(', ') || '—',
        h('div', {},
          l.plan === 'SUBSCRIPTION' ? h('div', {}, `Fin : ${fmtDate(l.expiresAt)}`) : null,
          h('div', {}, `Maintenance : ${fmtDate(l.maintenanceUntil)}`),
        ),
        `${l.activeInstallations} / ${l.maxInstallations}`,
        h('div', {}, statusBadge(l), l.statusReason ? h('div', { class: 'muted' }, l.statusReason) : null),
        h('div', { class: 'actions' },
          l.status !== 'REVOKED' ? h('button', { onclick: () => licenseDialog({ license: l }) }, 'Modifier') : null,
          l.status !== 'REVOKED' ? h('button', { onclick: () => statusDialog(l) }, 'État') : null,
          l.status !== 'REVOKED'
            ? h('button', {
                onclick: async () => {
                  if (!confirm("Générer une nouvelle clé ? L'ancienne cessera de fonctionner : la clinique devra saisir la nouvelle.")) return;
                  try {
                    const r = await api(`/licenses/${l.id}/regenerate-key`, { method: 'POST' });
                    showKey(r.key, l.clinic.name);
                  } catch (err) {
                    toast(err.message, true);
                  }
                },
              }, 'Nouvelle clé')
            : null,
          h('button', { onclick: () => { location.hash = `installations`; state.licenseFilter = l.id; } }, 'Installations'),
        ),
      ])),
    );
  },

  async installations() {
    const filter = state.licenseFilter;
    const rows = await api(`/installations${filter ? `?licenseId=${encodeURIComponent(filter)}` : ''}`);
    main.replaceChildren(
      h('h1', {}, 'Installations'),
      filter
        ? h('div', { class: 'actions' }, h('button', { onclick: () => { state.licenseFilter = null; render(); } }, 'Voir toutes les installations'))
        : null,
      h('p', { class: 'muted' }, "Chaque installation n'envoie que : identifiant d'installation, domaine, version, mode de licence, version de Node.js et durée de fonctionnement."),
      table(['Clinique', 'Domaine', 'Version', 'Mode', 'Vue pour la dernière fois', 'Identifiant', ''], rows.map((i) => [
        h('div', {}, h('strong', {}, i.license.clinic.name), h('div', { class: 'muted mono' }, `DCL-…-${i.license.keyHint}`)),
        i.host || '—',
        i.version,
        i.mode,
        h('span', { class: i.deactivatedAt ? 'badge bad' : daysAgo(i.lastSeenAt) > 7 ? 'badge warn' : 'badge ok' },
          i.deactivatedAt ? `Désactivée le ${fmtDate(i.deactivatedAt)}` : fmtDateTime(i.lastSeenAt)),
        h('span', { class: 'mono' }, i.installationId),
        i.deactivatedAt
          ? ''
          : h('button', {
              class: 'danger',
              onclick: async () => {
                if (!confirm("Désactiver cette installation ? Elle ne pourra plus renouveler sa licence et passera en lecture seule à la fin du délai de grâce. Cela libère une place sur la licence (changement d'hébergement).")) return;
                try {
                  await api(`/installations/${i.id}/deactivate`, { method: 'POST' });
                  toast('Installation désactivée');
                  render();
                } catch (err) {
                  toast(err.message, true);
                }
              },
            }, 'Désactiver'),
      ])),
    );
  },

  async releases() {
    const r = await api('/releases');
    main.replaceChildren(
      h('h1', {}, 'Versions'),
      h('div', { class: 'card' },
        h('p', {}, 'Pour publier une mise à jour : envoyez le fichier dentclinic-X.Y.Z.tar.gz (et son fichier .sha256) dans le dossier suivant avec le Gestionnaire de fichiers, puis publiez-le ci-dessous.'),
        h('p', { class: 'mono' }, r.folder),
        h('p', { class: 'muted' }, 'Les installations dont la maintenance couvre la date de publication peuvent ensuite l’installer depuis leurs Paramètres.'),
      ),
      h('h2', {}, 'Fichiers à publier'),
      r.files.length
        ? table(['Fichier', 'Taille', ''], r.files.map((f) => [f.fileName, fmtSize(f.size), h('button', { class: 'primary', onclick: () => publishDialog(f) }, 'Publier')]))
        : h('p', { class: 'muted' }, 'Aucun nouveau fichier dans le dossier.'),
      h('h2', {}, 'Versions publiées'),
      table(['Version', 'Publiée le', 'Taille', 'SHA-256', 'Notes', 'État', ''], r.releases.map((v) => [
        h('strong', {}, v.version),
        fmtDateTime(v.publishedAt),
        fmtSize(v.size),
        h('span', { class: 'mono' }, `${v.sha256.slice(0, 16)}…`),
        v.notes || '—',
        h('div', {},
          h('span', { class: v.isPublished ? 'badge ok' : 'badge' }, v.isPublished ? 'Publiée' : 'Retirée'),
          v.fileExists ? null : h('div', { class: 'error' }, 'Fichier absent du dossier'),
        ),
        h('button', {
          onclick: async () => {
            try {
              await api(`/releases/${v.id}/${v.isPublished ? 'unpublish' : 'publish'}`, { method: 'POST' });
              render();
            } catch (err) {
              toast(err.message, true);
            }
          },
        }, v.isPublished ? 'Retirer' : 'Republier'),
      ])),
    );
  },

  async audit() {
    const rows = await api('/audit');
    main.replaceChildren(
      h('h1', {}, 'Journal'),
      table(['Date', 'Action', 'Cible', 'Détails', 'IP'], rows.map((a) => [
        fmtDateTime(a.createdAt),
        a.action,
        h('span', { class: 'mono' }, a.target || '—'),
        h('span', { class: 'mono' }, a.details ? JSON.stringify(a.details) : ''),
        a.ip || '',
      ])),
    );
  },

  async account() {
    const form = h('form', { class: 'card narrow' },
      h('h1', {}, 'Changer le mot de passe'),
      field('Mot de passe actuel', h('input', { name: 'currentPassword', type: 'password', required: true, autocomplete: 'current-password' })),
      field('Nouveau mot de passe (12 caractères minimum)', h('input', { name: 'newPassword', type: 'password', required: true, minlength: 12, autocomplete: 'new-password' })),
      h('div', { class: 'actions' }, h('button', { class: 'primary', type: 'submit' }, 'Enregistrer')),
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submitting(form, async () => {
        await api('/me/password', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
        form.reset();
        toast('Mot de passe modifié. Les autres sessions ont été fermées.');
      });
    });
    main.replaceChildren(form);
  },
};

function stat(label, value) {
  return h('div', { class: 'stat' }, h('span', { class: 'muted' }, label), h('b', {}, String(value)));
}

function table(headers, rows) {
  if (!rows.length) return h('p', { class: 'muted' }, 'Aucun élément.');
  return h('div', { class: 'table-wrap' },
    h('table', {},
      h('thead', {}, h('tr', {}, headers.map((x) => h('th', {}, x)))),
      h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c))))),
    ),
  );
}

function statusBadge(l) {
  const expired = l.expiresAt && new Date(l.expiresAt) <= new Date();
  if (l.status === 'ACTIVE' && expired) return h('span', { class: 'badge bad' }, 'Expirée');
  return h('span', { class: l.status === 'ACTIVE' ? 'badge ok' : l.status === 'SUSPENDED' ? 'badge warn' : 'badge bad' }, STATUSES[l.status]);
}

// ─────────── dialogs ───────────

function clinicDialog(c = null) {
  const form = h('form', {},
    field('Nom de la clinique', h('input', { name: 'name', required: true, value: c?.name })),
    h('div', { class: 'row' },
      field('Contact', h('input', { name: 'contactName', value: c?.contactName })),
      field('Téléphone', h('input', { name: 'phone', value: c?.phone })),
    ),
    h('div', { class: 'row' },
      field('E-mail', h('input', { name: 'email', type: 'email', value: c?.email })),
      field('Wilaya (code)', h('input', { name: 'wilayaCode', type: 'number', min: 1, max: 69, value: c?.wilayaCode ?? '' })),
    ),
    field('Notes', h('textarea', { name: 'notes' }, c?.notes || '')),
    h('div', { class: 'actions' },
      h('button', { class: 'primary', type: 'submit' }, 'Enregistrer'),
      h('button', { type: 'button', onclick: () => dlg.close() }, 'Annuler'),
    ),
  );
  const dlg = openDialog(c ? 'Modifier la clinique' : 'Nouvelle clinique', form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submitting(form, async () => {
      const body = Object.fromEntries(new FormData(form));
      if (!body.wilayaCode) body.wilayaCode = null;
      await api(c ? `/clinics/${c.id}` : '/clinics', { method: c ? 'PUT' : 'POST', body });
      dlg.close();
      toast('Clinique enregistrée');
      render();
    });
  });
}

function licenseDialog({ license = null, clinicId = null, clinicName = null, clinics = null }) {
  const l = license;
  const plan = h('select', { name: 'plan' },
    Object.entries(PLANS).map(([v, label]) => h('option', { value: v, selected: (l?.plan || 'LIFETIME') === v }, label)),
  );
  const expires = field('Fin de l’abonnement', h('input', { name: 'expiresAt', type: 'date', value: dateInput(l?.expiresAt) }));
  const syncPlan = () => expires.classList.toggle('hidden', plan.value !== 'SUBSCRIPTION');
  plan.addEventListener('change', syncPlan);
  syncPlan();
  const nextYear = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
  const form = h('form', {},
    l || clinicId
      ? h('p', {}, h('strong', {}, l?.clinic.name || clinicName))
      : field('Clinique', h('select', { name: 'clinicId', required: true }, clinics.map((c) => h('option', { value: c.id }, c.name)))),
    h('div', { class: 'row' }, field('Formule', plan), expires),
    field('Maintenance (mises à jour) jusqu’au', h('input', { name: 'maintenanceUntil', type: 'date', value: l ? dateInput(l.maintenanceUntil) : nextYear }),
      'Les versions publiées après cette date ne pourront pas être installées. Laisser vide : aucune mise à jour.'),
    h('label', {}, 'Options incluses'),
    h('div', { class: 'checks' },
      Object.entries(FEATURES).map(([v, label]) =>
        h('label', {}, h('input', { type: 'checkbox', name: 'features', value: v, checked: l ? l.features.includes(v) : true }), label),
      ),
    ),
    h('div', { class: 'row' },
      field('Utilisateurs max.', h('input', { name: 'maxUsers', type: 'number', min: 1, value: l?.maxUsers ?? '' }), 'Vide : illimité'),
      field('Cabinets max.', h('input', { name: 'maxBranches', type: 'number', min: 1, value: l?.maxBranches ?? '' }), 'Vide : illimité'),
      field('Installations max.', h('input', { name: 'maxInstallations', type: 'number', min: 1, max: 20, value: l?.maxInstallations ?? 1, required: true })),
    ),
    field('Notes', h('textarea', { name: 'notes' }, l?.notes || '')),
    h('div', { class: 'actions' },
      h('button', { class: 'primary', type: 'submit' }, l ? 'Enregistrer' : 'Créer la licence'),
      h('button', { type: 'button', onclick: () => dlg.close() }, 'Annuler'),
    ),
  );
  const dlg = openDialog(l ? 'Modifier la licence' : 'Nouvelle licence', form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submitting(form, async () => {
      const fd = new FormData(form);
      const body = {
        plan: fd.get('plan'),
        features: fd.getAll('features'),
        maxUsers: fd.get('maxUsers') || null,
        maxBranches: fd.get('maxBranches') || null,
        maxInstallations: fd.get('maxInstallations'),
        expiresAt: fd.get('expiresAt') || null,
        maintenanceUntil: fd.get('maintenanceUntil') || null,
        notes: fd.get('notes'),
      };
      if (l) {
        await api(`/licenses/${l.id}`, { method: 'PUT', body });
        dlg.close();
        toast('Licence enregistrée');
        render();
      } else {
        const r = await api('/licenses', { method: 'POST', body: { ...body, clinicId: clinicId || fd.get('clinicId') } });
        dlg.close();
        showKey(r.key, r.license.clinic.name);
      }
    });
  });
}

function showKey(key, clinicName) {
  const dlg = openDialog('Clé de licence', h('div', {},
    h('p', {}, `Clé pour ${clinicName}. Elle ne sera plus jamais affichée : copiez-la et transmettez-la à la clinique.`),
    h('p', { class: 'key' }, key),
    h('p', { class: 'muted' }, 'La clinique la saisit dans Paramètres › Licence et mises à jour.'),
    h('div', { class: 'actions' }, copyButton(key), h('button', { class: 'primary', onclick: () => dlg.close() }, 'J’ai copié la clé')),
  ));
  dlg.addEventListener('close', () => {
    location.hash = 'licenses';
    render();
  });
}

function statusDialog(l) {
  const form = h('form', {},
    field('Nouvel état', h('select', { name: 'status' },
      ['ACTIVE', 'SUSPENDED', 'REVOKED'].map((s) => h('option', { value: s, selected: s === l.status }, STATUSES[s])),
    )),
    field('Motif (obligatoire pour suspendre ou révoquer)', h('input', { name: 'reason', value: l.statusReason || '' })),
    h('div', { class: 'alert' }, "Suspendue ou révoquée : l'installation passe en lecture seule à sa prochaine vérification (les dossiers restent consultables). La révocation est définitive."),
    h('div', { class: 'actions' },
      h('button', { class: 'primary', type: 'submit' }, 'Appliquer'),
      h('button', { type: 'button', onclick: () => dlg.close() }, 'Annuler'),
    ),
  );
  const dlg = openDialog(`État de la licence ${l.clinic.name}`, form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(form));
    if (body.status === 'REVOKED' && !confirm('Révoquer définitivement cette licence ?')) return;
    submitting(form, async () => {
      await api(`/licenses/${l.id}/status`, { method: 'POST', body });
      dlg.close();
      toast('État modifié');
      render();
    });
  });
}

function publishDialog(file) {
  const form = h('form', {},
    h('p', {}, h('strong', {}, file.fileName), ` (${fmtSize(file.size)})`),
    field('Notes de version (affichées aux cliniques)', h('textarea', { name: 'notes', maxlength: 5000 })),
    h('p', { class: 'muted' }, "Le serveur calcule l'empreinte SHA-256 du fichier et signe la version. Les installations vérifient cette signature et cette empreinte avant d'installer."),
    h('div', { class: 'actions' },
      h('button', { class: 'primary', type: 'submit' }, 'Publier'),
      h('button', { type: 'button', onclick: () => dlg.close() }, 'Annuler'),
    ),
  );
  const dlg = openDialog('Publier une version', form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submitting(form, async () => {
      const r = await api('/releases', { method: 'POST', body: { fileName: file.fileName, notes: new FormData(form).get('notes') } });
      dlg.close();
      toast(`Version ${r.version} publiée`);
      render();
    });
  });
}

// ─────────── start ───────────

api('/me')
  .then((me) => (state.me = me))
  .catch(() => null)
  .finally(render);
