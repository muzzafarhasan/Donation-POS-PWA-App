import { getDonations, getSettings, exportBackup, validateBackup, applyBackup, clearAll, updateSettings, encryptBackup, decryptBackup, loadSampleData, getCampaigns, saveCampaign, deleteCampaign, getPledges, savePledge, deletePledge, collectPledge, skipPledge, togglePledge, getRoles, saveRole, deleteRole, verifyAudit, verifyDonations, importDonationsFromRows, parseCSV, reconcileSettlements, getShifts, startShift, endShift, getExpenses, saveExpense, deleteExpense, getInventory, adjustInventory, getBranches, saveBranches, getMembers, getMembersMap, resolveDonationMember, getCurrentUser, can, authenticatePin, setCurrentUser, getAuditLog } from '../data.js';
import { formatMoney } from '../format.js';
import { isBackupStale } from '../data.js';
import * as cloudBackup from '../cloudBackup.js';
import * as fileAccess from '../fileAccess.js';
import * as lockRecovery from '../lockRecovery.js';
import * as i18n from '../i18n.js';

export const title = 'Settings';

// Last message from the direct-file buttons. Kept outside render() so the
// message survives the re-render that a backup export triggers.
let lastFileStatus = '';

// Creates a recovery code and shows it once. Only its hash is stored in
// settings, and the card is shown in its own overlay so a settings re-render
// cannot wipe the code before it is written down.
async function createBioRecovery() {
  const code = lockRecovery.generateRecoveryCode();
  await lockRecovery.setRecoveryCode(code);
  showBioRecoveryCard(code);
}

function renderAccessGate(container) {
  const user = getCurrentUser();
  container.innerHTML = `
    <div class="container py-3">
      <div class="card"><div class="card-body">
        <h2 class="h6 mb-2">Admin access required</h2>
        <p class="small text-muted mb-2">Signed in as ${escapeHtml(user ? user.name : 'staff')} (${escapeHtml(user ? user.role : 'member')}). Settings are restricted to administrators. Enter an admin PIN to continue.</p>
        <input type="password" inputmode="numeric" class="form-control mb-2" id="admin-pin" autocomplete="off" placeholder="Admin PIN">
        <button class="btn btn-primary" id="admin-unlock" type="button">Unlock settings</button>
        <div class="text-danger small mt-2" id="admin-err"></div>
      </div></div>
    </div>`;
  const input = container.querySelector('#admin-pin');
  const go = async () => {
    const nextUser = await authenticatePin(input.value.trim());
    if (nextUser && nextUser.role === 'admin') { setCurrentUser(nextUser); await render(container); }
    else { container.querySelector('#admin-err').textContent = i18n.tr('Incorrect admin PIN.'); input.value = ''; input.focus(); }
  };
  container.querySelector('#admin-unlock').addEventListener('click', go);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  setTimeout(() => input.focus(), 50);
}

export async function render(container) {
  if (!can('settings.access')) { renderAccessGate(container); return; }
  const donations = await getDonations();
  const settings = await getSettings();
  const dates = donations.map((d) => (d.createdAt || '').slice(0, 10)).filter(Boolean).sort();
  const min = dates[0] || '—';
  const max = dates[dates.length - 1] || '—';
  const isDark = (settings.theme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
  const stale = isBackupStale(settings);
  const deviceKeyConfigured = settings.cloudKeyMode === 'device' && !!settings.cloudKeyEnvelope;
  const deviceKeyReady = deviceKeyConfigured ? !!(await cloudBackup.getDeviceKey()) : false;
  const deviceKeyStatus = deviceKeyConfigured
    ? (deviceKeyReady
      ? i18n.tr('Device key is on for this device. Scheduled encrypted backups run after restart without re-entering a passphrase.')
      : i18n.tr('Device key is configured but locked on this device. Recover it with your one-time recovery code.'))
    : i18n.tr('Device key is off. Scheduled encrypted backups need the session passphrase after restart.');

  const me = getCurrentUser() || { name: 'Owner', role: 'admin' };
  container.innerHTML = `
    <div class="container py-3">
      <div class="card mb-3"><div class="card-body d-flex justify-content-between align-items-center gap-2">
        <div><div class="small text-muted">Signed in as</div><div class="fw-semibold">${escapeHtml(me.name)} · ${escapeHtml(me.role)}</div></div>
        <button class="btn btn-outline-secondary btn-sm" id="lock-app" type="button">Lock / switch user</button>
      </div></div>
      <!-- Appearance card -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-3">Appearance</h2>
          <div class="form-check form-switch">
            <input class="form-check-input" type="checkbox" id="theme-switch" ${isDark ? 'checked' : ''}>
            <label class="form-check-label" for="theme-switch">Dark mode</label>
          </div>
        </div>
      </div>

      <!-- Language -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-3">Language</h2>
          <select class="form-select form-select-sm" id="lang-select">
            <option value="en" ${settings.lang === 'en' ? 'selected' : ''}>English</option>
            <option value="ur" ${settings.lang === 'ur' ? 'selected' : ''}>Urdu (اردو)</option>
          </select>
        </div>
      </div>

      <!-- Integrity -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Integrity (tamper-evident chain)</h2>
          <div class="small text-muted mb-2" id="integrity-status">Not checked.</div>
          <div class="d-flex gap-2">
            <button class="btn btn-outline-primary btn-sm" id="verify-donations" type="button">Verify donations chain</button>
            <button class="btn btn-outline-primary btn-sm" id="verify-audit2" type="button">Verify audit chain</button>
          </div>
        </div>
      </div>

      <!-- Reconciliation -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Bank/EasyPaisa reconciliation</h2>
          <input type="file" id="recon-file" accept=".csv,text/csv" class="form-control mb-2">
          <button class="btn btn-outline-primary btn-sm" id="recon-run" type="button">Reconcile</button>
          <div class="small mt-2" id="recon-status"></div>
        </div>
      </div>

      <!-- Shifts -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Shifts</h2>
          <div id="shifts-list" class="mb-2 small"></div>
          <div id="shift-start-group" class="input-group mb-2">
            <input type="text" class="form-control" id="shift-cashier" placeholder="Cashier name">
            <button class="btn btn-outline-primary" id="shift-start" type="button">Start shift</button>
          </div>
          <div id="shift-end-group" class="input-group" style="display:none">
            <input type="number" step="0.01" class="form-control" id="shift-counted" placeholder="Counted cash (Rs)">
            <button class="btn btn-outline-secondary" id="shift-end" type="button">End last shift</button>
          </div>
        </div>
      </div>

      <!-- Organization details -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-3">Organization (for receipts)</h2>
          <div class="mb-2">
            <label class="form-label small" for="org-name">Name</label>
            <input type="text" class="form-control" id="org-name" value="${escapeAttr(settings.orgName || '')}">
          </div>
          <div class="mb-2">
            <label class="form-label small" for="org-addr">Address</label>
            <textarea class="form-control" id="org-addr" rows="2">${escapeHtml(settings.orgAddress || '')}</textarea>
          </div>
          <button type="button" class="btn btn-outline-primary btn-sm" id="save-org">Save</button>
        </div>
      </div>

      <!-- Logo -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Logo (for all prints)</h2>
          <div class="d-flex align-items-center gap-3 mb-2">
            <div class="logo-preview" id="logo-preview">
              ${settings.receiptLogo ? `<img src="${escapeAttr(settings.receiptLogo)}" alt="Logo">` : '<span class="small text-muted">No logo</span>'}
            </div>
            <div class="d-flex flex-column gap-2">
              <label class="btn btn-outline-primary btn-sm mb-0" for="logo-file">Upload logo</label>
              <input type="file" id="logo-file" accept="image/*" hidden>
              <button type="button" class="btn btn-outline-danger btn-sm" id="logo-remove" ${settings.receiptLogo ? '' : 'disabled'}>Remove logo</button>
            </div>
          </div>
          <div class="small text-muted">Used on receipts, thermal receipts, donor certificates/statements and reports. Images are scaled to 600px wide.</div>
        </div>
      </div>

      <!-- Export and backup card -->
      <div class="card mb-3 ${stale ? 'border-warning' : ''}">
        <div class="card-body">
          <h2 class="h6 mb-3">Export and backup</h2>
          <div class="small text-muted mb-2">Records: ${donations.length} · Date range: ${escapeHtml(min)} to ${escapeHtml(max)}</div>
          <div class="small mb-2">Last backup: ${escapeHtml(settings.lastBackupAt ? new Date(settings.lastBackupAt).toLocaleString() : 'Never')} ${stale ? '<span class="badge bg-warning text-dark">Stale</span>' : ''}</div>
          <div class="d-grid gap-2">
            <button type="button" class="btn btn-outline-primary" id="export-btn">Export backup (JSON)</button>
            <button type="button" class="btn btn-outline-secondary" id="export-csv-btn">Export donations (CSV)</button>
            <button type="button" class="btn btn-outline-secondary" id="restore-btn">Restore from file (replace)</button>
            <button type="button" class="btn btn-outline-secondary" id="merge-btn">Merge backup from file</button>
            <label class="form-check mt-1">
              <input class="form-check-input" type="checkbox" id="encrypt-backup">
              <span class="form-check-label small">Encrypt backup with passphrase</span>
            </label>
            <input type="password" class="form-control form-control-sm" id="backup-pass" placeholder="Passphrase (optional)" autocomplete="off">
            <input type="file" id="restore-file" accept="application/json,.json" hidden>
          </div>
        </div>
      </div>

      <!-- Direct file backup (optional, Chromium browsers only) -->
      <div class="card mb-3" id="fsa-card">
        <div class="card-body">
          <h2 class="h6 mb-2">Save and open backup file directly</h2>
          <div class="small text-muted mb-2">Writes and reads the JSON backup in a file you pick. This needs Chrome, Edge or Samsung Internet. The app asks for the file each time.</div>
          ${fileAccess.isSupported() ? `<div class="d-grid gap-2">
            <button type="button" class="btn btn-outline-primary" id="fsa-save-btn">Save backup to file…</button>
            <button type="button" class="btn btn-outline-secondary" id="fsa-open-btn">Open backup file (replace)…</button>
            <button type="button" class="btn btn-outline-secondary" id="fsa-merge-btn">Merge backup file…</button>
          </div>` : '<div class="alert alert-secondary py-2 small mb-0">This browser cannot write files directly. Use the Export and backup buttons above.</div>'}
          <div class="small mt-2" id="fsa-status">${escapeHtml(lastFileStatus)}</div>
        </div>
      </div>

      <!-- Campaigns -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Campaigns / Funds</h2>
          <div id="campaigns-list" class="mb-2"></div>
          <div class="input-group mb-2">
            <input type="text" class="form-control" id="camp-name" placeholder="Campaign name">
            <input type="number" class="form-control" id="camp-target" placeholder="Target (Rs)">
            <button class="btn btn-outline-primary" id="camp-add" type="button">Add</button>
          </div>
        </div>
      </div>

      <!-- Expenses -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Expenses (outflows)</h2>
          <div id="expenses-list" class="mb-2"></div>
          <div class="row g-2 mb-2">
            <div class="col-6"><input type="text" class="form-control" id="exp-cat" placeholder="Category"></div>
            <div class="col-6"><input type="number" step="0.01" class="form-control" id="exp-amount" placeholder="Amount (Rs)"></div>
            <div class="col-12"><input type="text" class="form-control" id="exp-note" placeholder="Note"></div>
          </div>
          <button class="btn btn-outline-primary btn-sm" id="exp-add" type="button">Add expense</button>
        </div>
      </div>

      <!-- Inventory -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">In-kind inventory</h2>
          <div id="inventory-list" class="mb-2"></div>
          <div class="row g-2 mb-2">
            <div class="col-6"><input type="text" class="form-control" id="inv-item" placeholder="Item"></div>
            <div class="col-6"><input type="number" class="form-control" id="inv-qty" placeholder="Qty (±)"></div>
          </div>
          <button class="btn btn-outline-primary btn-sm" id="inv-add" type="button">Adjust stock</button>
        </div>
      </div>

      <!-- Branches -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Branches / locations</h2>
          <div id="branches-list" class="mb-2"></div>
          <div class="input-group mb-2">
            <input type="text" class="form-control" id="branch-name" placeholder="Branch name">
            <button class="btn btn-outline-primary" id="branch-add" type="button">Add</button>
          </div>
        </div>
      </div>

      <!-- Receipt template -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Receipt template</h2>
          <div class="mb-2"><input type="text" class="form-control" id="receipt-footer" placeholder="Footer text (e.g. Thank you)" value="${escapeAttr(settings.receiptFooter || '')}"></div>
          <button class="btn btn-outline-primary btn-sm" id="receipt-tpl-save" type="button">Save footer</button>
        </div>
      </div>

      <!-- Notifications (experimental) -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Notifications <span class="badge bg-warning text-dark">Experimental</span></h2>
          <p class="small text-muted">Request browser notification permission for due-pledge and backup reminders.</p>
          <button class="btn btn-outline-primary btn-sm" id="notif-enable" type="button">Enable notifications</button>
          <button class="btn btn-outline-secondary btn-sm" id="notif-test" type="button">Test</button>
        </div>
      </div>

      <!-- Biometric (experimental) -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Biometric unlock <span class="badge bg-warning text-dark">Experimental</span></h2>
          <p class="small text-muted">WebAuthn. Requires HTTPS and a supporting device.</p>
          <button class="btn btn-outline-primary btn-sm" id="bio-register" type="button">Register credential</button>
          <button class="btn btn-outline-secondary btn-sm" id="bio-auth" type="button">Authenticate</button>
          <div id="bio-status" class="small mt-1"></div>
          <div class="small mt-2 mb-1">
            <span class="text-muted">${i18n.tr('Recovery code')}:</span>
            <span class="badge ${settings.bioRecoveryHash ? 'bg-success' : 'bg-secondary'}" id="bio-recovery-badge">${settings.bioRecoveryHash ? i18n.tr('Set') : i18n.tr('Not set')}</span>
          </div>
          <div class="small text-muted mb-2">${i18n.tr('Only a hash of the recovery code is stored. It is required to set a new PIN at the lock screen when biometric unlock is unavailable; without one, a one-time biometric migration is used instead of an open PIN reset.')}</div>
          ${settings.bioRecoveryHash
            ? `<button class="btn btn-outline-primary btn-sm" id="bio-recovery-new" type="button">${i18n.tr('New recovery code')}</button>`
            : `<button class="btn btn-outline-primary btn-sm" id="bio-recovery-create" type="button">${i18n.tr('Create recovery code')}</button>`}

        </div>
      </div>

      <!-- Cloud backup (Google Drive) -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Cloud backup (Google Drive)</h2>
          <div class="small mb-2" id="cloud-status">Not connected.</div>
          <div class="mb-2">
            <label class="form-label small" for="gdrive-client-id">Google OAuth client ID</label>
            <input type="text" class="form-control form-control-sm" id="gdrive-client-id" value="${escapeAttr(settings.gdriveClientId || '')}" placeholder="xxxx.apps.googleusercontent.com">
          </div>
          <div class="d-flex gap-2 mb-2">
            <button class="btn btn-outline-primary btn-sm" id="gdrive-save-client" type="button">Save client ID</button>
            <button class="btn btn-outline-success btn-sm" id="gdrive-connect" type="button">Connect</button>
            <button class="btn btn-outline-danger btn-sm" id="gdrive-disconnect" type="button">Disconnect</button>
          </div>
          <div class="form-check form-switch mb-2">
            <input class="form-check-input" type="checkbox" id="cloud-auto" ${settings.cloudAutoBackup ? 'checked' : ''}>
            <label class="form-check-label small" for="cloud-auto">Automatic cloud backup on schedule</label>
          </div>
          <div class="form-check form-switch mb-2">
            <input class="form-check-input" type="checkbox" id="cloud-encrypt" ${settings.cloudEncrypt ? 'checked' : ''}>
            <label class="form-check-label small" for="cloud-encrypt">Encrypt scheduled cloud backups</label>
          </div>
          <div class="small mb-1" id="cloud-pass-status">${cloudBackup.getSessionPassphrase() ? 'Session passphrase is set for this tab.' : 'No session passphrase set.'}</div>
          <input type="password" class="form-control form-control-sm mb-2" id="cloud-pass" placeholder="Session passphrase (not stored)" autocomplete="off">
          <div class="d-flex gap-2 mb-2">
            <button class="btn btn-outline-primary btn-sm" id="cloud-pass-save" type="button">Use for this session</button>
            <button class="btn btn-outline-secondary btn-sm" id="cloud-pass-forget" type="button">Forget passphrase</button>
          </div>
          <div class="alert alert-warning py-2 small mb-2">${deviceKeyReady ? i18n.tr('The passphrase is kept only in this tab session; it is never written to settings. Scheduled encrypted backups use the device key, so they keep running after restart.') : i18n.tr('The passphrase is kept only in this tab session; it is never written to settings. After the app is closed, scheduled encrypted backups pause until you re-enter it. If you lose this passphrase, encrypted backups cannot be recovered.')}</div>
          <div class="border rounded p-2 mb-2">
            <div class="d-flex align-items-center justify-content-between mb-1">
              <strong class="small">Device key</strong>
              <span class="badge ${deviceKeyReady ? 'bg-success' : deviceKeyConfigured ? 'bg-warning text-dark' : 'bg-secondary'}">${deviceKeyReady ? i18n.tr('On') : deviceKeyConfigured ? i18n.tr('Locked') : i18n.tr('Off')}</span>
            </div>
            <div class="small mb-1" id="device-key-status">${deviceKeyStatus}</div>
            <div class="small text-muted mb-2">${i18n.tr('The device key is derived from a secret stored in this browser on this device, not from settings. It lets scheduled encrypted backups run after restart. It protects backups if the Google account is exposed, but not if this device is compromised. Backups encrypted with a typed passphrase still need that passphrase.')}</div>
            ${deviceKeyConfigured ? `
              <div class="d-flex gap-2 mb-2">
                <button class="btn btn-outline-primary btn-sm" id="device-key-new-recovery" type="button" ${deviceKeyReady ? '' : 'disabled'}>${i18n.tr('New recovery code')}</button>
                <button class="btn btn-outline-danger btn-sm" id="device-key-disable" type="button">${i18n.tr('Disable')}</button>
              </div>` : `
              <button class="btn btn-outline-primary btn-sm mb-2" id="device-key-enable" type="button">${i18n.tr('Enable device key')}</button>`}
            <div class="input-group input-group-sm mb-1">
              <input type="password" class="form-control" id="device-recovery-input" placeholder="${i18n.tr('One-time recovery code')}" autocomplete="off">
              <button class="btn btn-outline-secondary" id="device-key-recover" type="button">${i18n.tr('Recover')}</button>
            </div>
            <div class="small text-muted mb-2">${i18n.tr('If this device has no device key, select an encrypted cloud backup above first.')}</div>
            <div class="alert alert-info py-2 small mb-0 d-none" id="device-recovery-box">
              <div>${i18n.tr('Store this one-time recovery code somewhere safe. It is shown only once and is not saved in settings.')}</div>
              <code id="device-recovery-code" class="d-block my-1"></code>
              <button class="btn btn-outline-primary btn-sm" id="device-recovery-copy" type="button">${i18n.tr('Copy code')}</button>
            </div>
          </div>
          <div class="input-group input-group-sm mb-2">
            <span class="input-group-text">Keep</span>
            <input type="number" min="1" max="30" class="form-control" id="cloud-retention" value="${escapeAttr(String(settings.cloudBackupRetention || 5))}">
            <span class="input-group-text">backups</span>
          </div>
          <div class="small mb-2">Last cloud backup: ${escapeHtml(settings.lastCloudBackupAt ? new Date(settings.lastCloudBackupAt).toLocaleString() : 'Never')}</div>
          <div class="d-grid gap-2">
            <button class="btn btn-outline-primary btn-sm" id="cloud-backup-now" type="button">Back up to cloud now</button>
            <div class="input-group input-group-sm">
              <select class="form-select" id="cloud-backup-list"><option value="">Select a cloud backup…</option></select>
              <button class="btn btn-outline-secondary" id="cloud-refresh-list" type="button">Refresh</button>
            </div>
            <button class="btn btn-outline-secondary btn-sm" id="cloud-restore" type="button">Restore selected backup</button>
            <button class="btn btn-outline-secondary btn-sm" id="cloud-verify" type="button">Verify selected backup</button>
            <button class="btn btn-outline-secondary btn-sm" id="cloud-merge" type="button">Merge selected backup (CRDT)</button>
          </div>
          <div class="small mt-2" id="cloud-op-status"></div>
        </div>
      </div>

      <!-- Pledges -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Recurring pledges</h2>
          <div id="pledges-list" class="mb-2"></div>
          <div class="row g-2 mb-2">
            <div class="col-6"><input type="text" class="form-control" id="pl-donor" placeholder="Donor"></div>
            <div class="col-6"><input type="number" step="0.01" class="form-control" id="pl-amount" placeholder="Amount (Rs)"></div>
            <div class="col-6"><input type="text" class="form-control" id="pl-purpose" placeholder="Purpose"></div>
            <div class="col-6"><input type="date" class="form-control" id="pl-due" placeholder="Next due"></div>
            <div class="col-12"><select class="form-select" id="pl-freq"><option value="monthly">Monthly</option><option value="weekly">Weekly</option><option value="quarterly">Quarterly</option><option value="yearly">Yearly</option></select></div>
          </div>
          <button class="btn btn-outline-primary btn-sm" id="pl-add" type="button">Add pledge</button>
        </div>
      </div>

      <!-- Roles -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Roles & access</h2>
          <div id="roles-list" class="mb-2"></div>
          <div class="row g-2 mb-2">
            <div class="col-4"><input type="text" class="form-control" id="role-name" placeholder="Name"></div>
            <div class="col-4"><input type="text" class="form-control" id="role-role" placeholder="Role (admin/cashier)"></div>
            <div class="col-4"><input type="password" inputmode="numeric" class="form-control" id="role-pin" placeholder="PIN"></div>
          </div>
          <button class="btn btn-outline-primary btn-sm" id="role-add" type="button">Add role</button>
        </div>
      </div>

      <!-- Kiosk -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Kiosk / self-service mode</h2>
          <div class="form-check form-switch">
            <input class="form-check-input" type="checkbox" id="kiosk-switch" ${settings.kioskMode ? 'checked' : ''}>
            <label class="form-check-label" for="kiosk-switch">Enable kiosk mode (large buttons, no edit)</label>
          </div>
        </div>
      </div>

      <!-- Audit -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Audit log</h2>
          <div class="small text-muted mb-2" id="audit-status">Not checked.</div>
          <button class="btn btn-outline-primary btn-sm" id="audit-verify" type="button">Verify integrity</button>
          <div id="audit-log-list" class="small mt-2"></div>
        </div>
      </div>

      <!-- CSV import -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Import donations (CSV)</h2>
          <input type="file" id="csv-file" accept=".csv,text/csv" class="form-control mb-2">
          <button class="btn btn-outline-primary btn-sm" id="csv-import" type="button">Import</button>
        </div>
      </div>

      <!-- Sync & cloud backup -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-2">Sync & cloud backup</h2>
          <div class="small text-muted mb-2">Multi-device sync requires a backend. Use encrypted backups to move data between devices. Auto-backup downloads a file every ${escapeHtml(String(settings.backupScheduleDays))} days.</div>
          <div class="input-group mb-2">
            <span class="input-group-text">Days</span>
            <input type="number" class="form-control" id="backup-days" value="${escapeAttr(String(settings.backupScheduleDays))}">
            <button class="btn btn-outline-primary" id="save-backup-days" type="button">Save</button>
          </div>
          <button class="btn btn-outline-secondary btn-sm" id="auto-backup" type="button">Download backup now</button>
        </div>
      </div>

      <!-- Install -->
      <div class="card mb-3" id="install-card">
        <div class="card-body">
          <h2 class="h6 mb-2">Install app</h2>
          <div class="small text-muted mb-2" id="install-status">Checking install availability…</div>
          <button type="button" class="btn btn-outline-primary btn-sm" id="install-btn" style="display:none;">Install</button>
        </div>
      </div>

      <!-- Security -->
      <div class="card mb-3">
        <div class="card-body">
          <h2 class="h6 mb-3">Security</h2>
          <div class="small text-muted mb-2">Optional 4-8 digit PIN lock on app open.</div>
          <div class="input-group mb-2">
            <span class="input-group-text">Auto-lock</span>
            <input type="number" min="0" max="120" class="form-control" id="auto-lock-min" value="${escapeAttr(String(settings.autoLockMinutes || 5))}">
            <span class="input-group-text">min</span>
            <button class="btn btn-outline-primary" id="save-auto-lock" type="button">Save</button>
          </div>
          <div class="input-group mb-2">
            <input type="password" inputmode="numeric" class="form-control" id="pin-input" placeholder="${settings.pin ? 'PIN set (enter new to change)' : 'Set PIN'}" autocomplete="off">
            <button class="btn btn-outline-primary" id="save-pin" type="button">Save</button>
            ${settings.pin ? '<button class="btn btn-outline-danger" id="clear-pin" type="button">Clear</button>' : ''}
          </div>
        </div>
      </div>

      <!-- Clear data -->
      <div class="card mb-3 border-danger">
        <div class="card-body">
          <h2 class="h6 text-danger mb-2">Danger zone</h2>
          <div class="d-grid gap-2">
            <button type="button" class="btn btn-outline-secondary" id="sample-btn">Load sample data</button>
            <button type="button" class="btn btn-outline-danger" id="clear-btn">Clear all data</button>
          </div>
        </div>
      </div>
    </div>`;

  container.querySelector('#theme-switch').addEventListener('change', () => {
    window.App.toggleTheme();
  });

  container.querySelector('#lang-select').addEventListener('change', async (e) => {
    const lang = e.target.value;
    i18n.setLocale(lang);
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang === 'ur' ? 'ur' : 'en';
    await updateSettings({ lang });
    await render(container);
    try { i18n.applyTranslations(document.body); } catch (err) {}
  });
  const s0 = await getSettings();
  document.documentElement.dir = s0.lang === 'ur' ? 'rtl' : 'ltr';
  document.documentElement.lang = s0.lang === 'ur' ? 'ur' : 'en';

  container.querySelector('#verify-donations').addEventListener('click', async () => {
    const r = await verifyDonations();
    container.querySelector('#integrity-status').textContent = r.ok ? (i18n.tr('OK:') + ' ' + r.count + ' ' + i18n.tr('donations verified')) : (i18n.tr('FAILED:') + ' ' + r.reason);
  });
  container.querySelector('#verify-audit2').addEventListener('click', async () => {
    const r = await verifyAudit();
    container.querySelector('#integrity-status').textContent = r.ok ? (i18n.tr('Audit OK:') + ' ' + r.count) : (i18n.tr('Audit FAILED:') + ' ' + r.reason);
  });

  // reconciliation
  container.querySelector('#recon-run').addEventListener('click', async () => {
    const f = container.querySelector('#recon-file').files[0];
    if (!f) { alert(i18n.tr('Select a CSV file')); return; }
    const text = await f.text();
    const rows = parseCSV(text);
    const donations = await getDonations();
    const res = reconcileSettlements(rows, donations);
    container.querySelector('#recon-status').innerHTML = 'Matched: ' + res.matched.length + ' · Unmatched settlements: ' + res.unmatchedSettlements.length + ' · Unmatched donations: ' + res.unmatchedDonations.length;
  });

  // shifts
  async function renderShifts() {
    const shifts = await getShifts();
    const el = container.querySelector('#shifts-list');
    if (!el) return;
    el.innerHTML = shifts.slice().reverse().map((s) => `<div>${escapeHtml(s.cashier)}: ${new Date(s.startedAt).toLocaleString()}${s.endedAt ? ' → ' + new Date(s.endedAt).toLocaleString() + ' (variance ' + (s.variance/100).toFixed(2) + ')' : ' (open)'}</div>`).join('') || 'No shifts.';
    const open = shifts.slice().reverse().find((s) => !s.endedAt);
    const startGroup = container.querySelector('#shift-start-group');
    const endGroup = container.querySelector('#shift-end-group');
    if (startGroup) startGroup.style.display = open ? 'none' : '';
    if (endGroup) endGroup.style.display = open ? '' : 'none';
  }
  await renderShifts();
  container.querySelector('#shift-start').addEventListener('click', async () => {
    const name = container.querySelector('#shift-cashier').value.trim() || 'cashier';
    await startShift(name);
    await renderShifts();
  });
  container.querySelector('#shift-end').addEventListener('click', async () => {
    const shifts = await getShifts();
    const open = shifts.slice().reverse().find((s) => !s.endedAt);
    if (!open) { alert(i18n.tr('No open shift')); return; }
    const counted = Math.round(parseFloat(container.querySelector('#shift-counted').value || '0') * 100);
    await endShift(open.id, counted);
    await renderShifts();
  });

  container.querySelector('#save-org').addEventListener('click', async () => {
    await updateSettings({
      orgName: container.querySelector('#org-name').value.trim(),
      orgAddress: container.querySelector('#org-addr').value.trim(),
    });
    alert(i18n.tr('Saved.'));
  });

  // Logo upload (used on all prints)
  const logoPreview = container.querySelector('#logo-preview');
  const logoRemove = container.querySelector('#logo-remove');
  const logoFile = container.querySelector('#logo-file');
  const paintLogo = (dataUrl) => {
    if (logoPreview) logoPreview.innerHTML = dataUrl
      ? `<img src="${escapeAttr(dataUrl)}" alt="Logo">`
      : `<span class="small text-muted">${escapeHtml(i18n.tr('No logo'))}</span>`;
    if (logoRemove) logoRemove.disabled = !dataUrl;
  };
  if (logoFile) logoFile.addEventListener('change', async () => {
    const file = logoFile.files && logoFile.files[0];
    logoFile.value = '';
    if (!file) return;
    if (!/^image\//.test(file.type)) { alert(i18n.tr('Choose an image file.')); return; }
    try {
      const dataUrl = await resizeLogoFile(file, 600);
      await updateSettings({ receiptLogo: dataUrl });
      paintLogo(dataUrl);
      alert(i18n.tr('Logo saved.'));
    } catch (e) {
      console.error(e);
      alert(i18n.tr('Could not read that image.'));
    }
  });
  if (logoRemove) logoRemove.addEventListener('click', async () => {
    await updateSettings({ receiptLogo: '' });
    paintLogo('');
    alert(i18n.tr('Logo removed.'));
  });

  // Builds the backup text used by both the download and the direct-file save.
  const buildBackupFile = async () => {
    // Read the form first: exportBackup() updates settings and can re-render the screen.
    const pass = container.querySelector('#backup-pass').value.trim();
    const enc = container.querySelector('#encrypt-backup').checked;
    let data = await exportBackup();
    if (enc) {
      if (!pass) throw new Error(i18n.tr('Enter a passphrase to encrypt.'));
      data = await encryptBackup(data, pass);
    }
    return {
      text: JSON.stringify(data, null, 2),
      name: enc ? 'donation-pos-backup.enc.json' : 'donation-pos-backup.json',
    };
  };

  // Export JSON
  container.querySelector('#export-btn').addEventListener('click', async () => {
    try {
      const { text, name } = await buildBackupFile();
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert(i18n.tr('Export failed:') + ' ' + (e && e.message ? e.message : e));
    }
  });

  // CSV export
  container.querySelector('#export-csv-btn').addEventListener('click', async () => {
    const raw = await getDonations();
    const members = await getMembers();
    const memberMap = getMembersMap(members);
    const rows = raw.map((d) => ({ ...d, donorName: resolveDonationMember(memberMap, d).name }));
    const header = ['id','date','donor','amount_paise','purpose','mode','note'];
    const lines = [header.join(',')];
    for (const d of rows) {
      lines.push([
        csv(d.id), csv((d.createdAt||'').slice(0,10)), csv(d.donorName||''), d.amount, csv(d.purpose||''), csv(d.mode||''), csv(d.note||'')
      ].join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'donations.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  const fileInput = container.querySelector('#restore-file');

  // Applies backup text from any source (file input or direct file open).
  const restoreFromText = async (text, mode) => {
    let obj = JSON.parse(text);
    const pass = container.querySelector('#backup-pass').value.trim();
    if (obj && obj.encrypted) {
      obj = await decryptBackup(obj, pass);
    }
    const v = validateBackup(obj);
    if (!v.ok) { alert(i18n.tr('Invalid backup:') + ' ' + v.error); return; }
    const ok = await confirmModal(mode === 'merge' ? 'Merge backup into current data?' : 'Restore backup? This replaces all current data.');
    if (!ok) return;
    await applyBackup(obj, mode);
    alert(i18n.tr('Done.'));
  };

  const handleRestore = async (mode) => {
    fileInput.click();
    fileInput.onchange = async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) { fileInput.value = ''; return; }
      try {
        await restoreFromText(await file.text(), mode);
      } catch (err) {
        alert(i18n.tr('Failed:') + ' ' + (err && err.message ? err.message : err));
      } finally {
        fileInput.value = '';
        fileInput.onchange = null;
      }
    };
  };
  container.querySelector('#restore-btn').addEventListener('click', () => handleRestore('replace'));
  container.querySelector('#merge-btn').addEventListener('click', () => handleRestore('merge'));

  // Direct file backup (optional feature, Chromium browsers only).
  // Keep the message across a re-render (an export updates settings and re-renders).
  const setFsaStatus = (t) => {
    lastFileStatus = t;
    const el = container.querySelector('#fsa-status');
    if (el) el.textContent = t;
  };
  const fsaError = (err) => {
    if (err && err.name === 'AbortError') { setFsaStatus(i18n.tr('Cancelled.')); return; }
    setFsaStatus(i18n.tr('Failed:') + ' ' + (err && err.message ? err.message : err));
  };
  const fsaSaveBtn = container.querySelector('#fsa-save-btn');
  if (fsaSaveBtn) fsaSaveBtn.addEventListener('click', async () => {
    try {
      setFsaStatus(i18n.tr('Writing file…'));
      const { text, name } = await buildBackupFile();
      const saved = await fileAccess.saveTextToFile(text, name);
      setFsaStatus(i18n.tr('Saved to') + ' ' + saved);
    } catch (err) { fsaError(err); }
  });
  const bindFsaOpen = (id, mode) => {
    const btn = container.querySelector(id);
    if (!btn) return;
    btn.addEventListener('click', async () => {
      try {
        setFsaStatus(i18n.tr('Reading file…'));
        const picked = await fileAccess.pickTextFile();
        await restoreFromText(picked.text, mode);
        setFsaStatus(i18n.tr('Opened') + ' ' + picked.name);
      } catch (err) { fsaError(err); }
    });
  };
  bindFsaOpen('#fsa-open-btn', 'replace');
  bindFsaOpen('#fsa-merge-btn', 'merge');

  // PIN
  container.querySelector('#save-pin').addEventListener('click', async () => {
    const val = container.querySelector('#pin-input').value.trim();
    if (val === '') { alert(i18n.tr('Enter a PIN.')); return; }
    if (!/^\d{4,8}$/.test(val)) { alert(i18n.tr('PIN must be 4-8 digits.')); return; }
    await updateSettings({ pin: val });
    sessionStorage.setItem('dp_unlocked', '1');
    if (window.App && window.App.restartAutoLock) await window.App.restartAutoLock();
    alert(i18n.tr('PIN saved.'));
    render(container);
  });
  const clearPinBtn = container.querySelector('#clear-pin');
  if (clearPinBtn) {
    clearPinBtn.addEventListener('click', async () => {
      await updateSettings({ pin: '' });
      if (window.App && window.App.restartAutoLock) await window.App.restartAutoLock();
      alert(i18n.tr('PIN cleared.'));
      render(container);
    });
  }

  // sample data
  container.querySelector('#sample-btn').addEventListener('click', async () => {
    const n = await loadSampleData();
    alert(n ? i18n.tr('Added') + ' ' + n + ' ' + i18n.tr('sample donations.') : i18n.tr('Sample data already loaded.'));
  });

  // clear data
  container.querySelector('#clear-btn').addEventListener('click', async () => {
    const typed = prompt(i18n.tr('Type CLEAR to confirm deleting all data.'));
    if (typed !== 'CLEAR') return;
    await clearAll();
    alert(i18n.tr('All data cleared.'));
  });

  // Campaigns list + add
  const renderCampaigns = async () => {
    const list = await getCampaigns();
    const el = container.querySelector('#campaigns-list');
    if (!el) return;
    el.innerHTML = list.map((c) => `<div class="d-flex justify-content-between align-items-center mb-1"><span>${escapeHtml(c.name)} (target ${formatMoney(c.target || 0)})</span><button class="btn btn-sm btn-outline-danger del-camp" data-id="${escapeAttr(c.id)}">x</button></div>`).join('') || '<div class="text-muted small">No campaigns.</div>';
    el.querySelectorAll('.del-camp').forEach((b) => b.addEventListener('click', async () => { await deleteCampaign(b.dataset.id); renderCampaigns(); }));
  };
  renderCampaigns();
  container.querySelector('#camp-add').addEventListener('click', async () => {
    const name = container.querySelector('#camp-name').value.trim();
    if (!name) return;
    const target = Math.round((parseFloat(container.querySelector('#camp-target').value) || 0) * 100);
    await saveCampaign({ id: 'camp-' + Date.now(), name, target });
    container.querySelector('#camp-name').value = '';
    container.querySelector('#camp-target').value = '';
    renderCampaigns();
  });

  // Expenses list + add
  const renderExpenses = async () => {
    const list = await getExpenses();
    const el = container.querySelector('#expenses-list');
    if (!el) return;
    el.innerHTML = list.map((e) => `<div class="d-flex justify-content-between align-items-center mb-1"><span>${escapeHtml(e.category || 'Expense')} — ${formatMoney(e.amount)} ${e.note ? '· ' + escapeHtml(e.note) : ''}</span><button class="btn btn-sm btn-outline-danger del-exp" data-id="${escapeAttr(e.id)}">x</button></div>`).join('') || '<div class="text-muted small">No expenses.</div>';
    el.querySelectorAll('.del-exp').forEach((b) => b.addEventListener('click', async () => { await deleteExpense(b.dataset.id); renderExpenses(); }));
  };
  renderExpenses();
  container.querySelector('#exp-add').addEventListener('click', async () => {
    const cat = container.querySelector('#exp-cat').value.trim() || 'Expense';
    const amt = Math.round((parseFloat(container.querySelector('#exp-amount').value) || 0) * 100);
    if (amt <= 0) { alert(i18n.tr('Amount required.')); return; }
    await saveExpense({ id: 'exp-' + Date.now(), category: cat, amount: amt, note: container.querySelector('#exp-note').value.trim(), createdAt: new Date().toISOString() });
    container.querySelector('#exp-cat').value = '';
    container.querySelector('#exp-amount').value = '';
    container.querySelector('#exp-note').value = '';
    renderExpenses();
  });

  // Inventory list + adjust
  const renderInventory = async () => {
    const list = await getInventory();
    const el = container.querySelector('#inventory-list');
    if (!el) return;
    el.innerHTML = list.map((i) => `<div class="d-flex justify-content-between align-items-center mb-1"><span>${escapeHtml(i.item)} — ${escapeHtml(String(i.quantity))}</span></div>`).join('') || '<div class="text-muted small">No stock.</div>';
  };
  renderInventory();
  container.querySelector('#inv-add').addEventListener('click', async () => {
    const item = container.querySelector('#inv-item').value.trim();
    const qty = parseInt(container.querySelector('#inv-qty').value, 10);
    if (!item || isNaN(qty)) { alert(i18n.tr('Item and quantity required.')); return; }
    await adjustInventory(item, qty);
    container.querySelector('#inv-item').value = '';
    container.querySelector('#inv-qty').value = '';
    renderInventory();
  });

  // Branches list + add
  const renderBranches = async () => {
    const list = await getBranches();
    const el = container.querySelector('#branches-list');
    if (!el) return;
    el.innerHTML = list.map((b) => `<div class="d-flex justify-content-between align-items-center mb-1"><span>${escapeHtml(b)}</span><button class="btn btn-sm btn-outline-danger del-branch" data-name="${escapeAttr(b)}">x</button></div>`).join('');
    el.querySelectorAll('.del-branch').forEach((btn) => btn.addEventListener('click', async () => {
      const name = btn.dataset.name;
      const list = (await getBranches()).filter((x) => x !== name);
      if (list.length === 0) list.push('Main');
      await saveBranches(list);
      renderBranches();
    }));
  };
  renderBranches();
  container.querySelector('#branch-add').addEventListener('click', async () => {
    const name = container.querySelector('#branch-name').value.trim();
    if (!name) return;
    const list = await getBranches();
    if (!list.includes(name)) list.push(name);
    await saveBranches(list);
    container.querySelector('#branch-name').value = '';
    renderBranches();
  });

  // Receipt template save
  const tplBtn = container.querySelector('#receipt-tpl-save');
  if (tplBtn) tplBtn.addEventListener('click', async () => {
    const footer = container.querySelector('#receipt-footer').value.trim();
    await updateSettings({ receiptFooter: footer });
    alert(i18n.tr('Saved.'));
  });

  // Notifications
  const ne = container.querySelector('#notif-enable');
  if (ne) ne.addEventListener('click', async () => {
    if (!('Notification' in window)) { alert(i18n.tr('Not supported.')); return; }
    const p = await Notification.requestPermission();
    alert(i18n.tr('Permission:') + ' ' + p);
  });
  const nt = container.querySelector('#notif-test');
  if (nt) nt.addEventListener('click', () => {
    if (Notification && Notification.permission === 'granted') {
      new Notification('Donation POS', { body: 'Test notification' });
    } else { alert(i18n.tr('Enable notifications first.')); }
  });

  // Biometric
  const bs = container.querySelector('#bio-status');
  const reg = container.querySelector('#bio-register');
  if (reg) reg.addEventListener('click', async () => {
    if (!window.PublicKeyCredential) { if (bs) bs.textContent = i18n.tr('WebAuthn not supported.'); return; }
    const current = await getSettings();
    if (!current.pin) {
      alert(i18n.tr('Set a PIN first. It is the fallback if biometric unlock is unavailable.'));
      return;
    }
    try {
      const cred = await navigator.credentials.create({ publicKey: {
        challenge: new Uint8Array(32),
        rp: { name: 'Donation POS' },
        user: { id: new Uint8Array([1]), name: 'cashier', displayName: 'Cashier' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        timeout: 60000,
      } });
      localStorage.setItem('dp_bio_cred', JSON.stringify(cred.id));
      if (bs) bs.textContent = i18n.tr('Registered.');
      // A recovery code is created with the credential, so a missing
      // biometric prompt cannot be turned into an unverified PIN reset.
      const fresh = await getSettings();
      if (!fresh.bioRecoveryHash) {
        try { await createBioRecovery(); }
        catch (e) { if (bs) bs.textContent = i18n.tr('Could not create a recovery code.'); }
      }
    } catch (e) { if (bs) bs.textContent = i18n.tr('Failed:') + ' ' + (e && e.message ? e.message : e); }
  });
  const auth = container.querySelector('#bio-auth');
  if (auth) auth.addEventListener('click', async () => {
    if (!window.PublicKeyCredential) { if (bs) bs.textContent = i18n.tr('WebAuthn not supported.'); return; }
    try {
      await navigator.credentials.get({ publicKey: { challenge: new Uint8Array(32), timeout: 60000 } });
      if (bs) bs.textContent = i18n.tr('Authenticated.');
    } catch (e) { if (bs) bs.textContent = i18n.tr('Failed:') + ' ' + (e && e.message ? e.message : e); }
  });

  // Biometric recovery code
  const bioRecoveryNew = container.querySelector('#bio-recovery-new');
  if (bioRecoveryNew) bioRecoveryNew.addEventListener('click', async () => {
    const ok = await confirmModal(i18n.tr('Create a new recovery code? The previous code stops working at the lock screen.'));
    if (!ok) return;
    try { await createBioRecovery(); }
    catch (e) { alert(i18n.tr('Could not create a recovery code.')); }
  });
  const bioRecoveryCreate = container.querySelector('#bio-recovery-create');
  if (bioRecoveryCreate) bioRecoveryCreate.addEventListener('click', async () => {
    try { await createBioRecovery(); }
    catch (e) { alert(i18n.tr('Could not create a recovery code.')); }
  });

  // Pledges list + add
  const renderPledges = async () => {
    const list = await getPledges();
    const el = container.querySelector('#pledges-list');
    if (!el) return;
    el.innerHTML = list.map((p) => `<div class="d-flex justify-content-between align-items-center mb-1"><span>${escapeHtml(p.donorName)} — ${formatMoney(p.amount)} (due ${escapeHtml(p.nextDue || '')}, ${escapeHtml(p.frequency || 'monthly')})${p.active === false ? ' · paused' : ''}</span><span><button class="btn btn-sm btn-outline-success collect-pl me-1" data-id="${escapeAttr(p.id)}">Collect</button><button class="btn btn-sm btn-outline-secondary skip-pl me-1" data-id="${escapeAttr(p.id)}">Skip</button><button class="btn btn-sm btn-outline-secondary toggle-pl me-1" data-id="${escapeAttr(p.id)}">${p.active === false ? 'Resume' : 'Pause'}</button><button class="btn btn-sm btn-outline-danger del-pl" data-id="${escapeAttr(p.id)}">x</button></span></div>`).join('') || '<div class="text-muted small">No pledges.</div>';
    el.querySelectorAll('.del-pl').forEach((b) => b.addEventListener('click', async () => { await deletePledge(b.dataset.id); renderPledges(); }));
    el.querySelectorAll('.skip-pl').forEach((b) => b.addEventListener('click', async () => { const p = (await getPledges()).find((x) => x.id === b.dataset.id); if (p) await skipPledge(p); await renderPledges(); }));
    el.querySelectorAll('.toggle-pl').forEach((b) => b.addEventListener('click', async () => { const p = (await getPledges()).find((x) => x.id === b.dataset.id); if (p) await togglePledge(p); await renderPledges(); }));
    el.querySelectorAll('.collect-pl').forEach((b) => b.addEventListener('click', async () => {
      const pledge = (await getPledges()).find((x) => x.id === b.dataset.id);
      if (!pledge) return;
      const amtStr = prompt(i18n.tr('Amount to collect (Rs):'), (pledge.amount / 100).toFixed(2));
      if (amtStr === null) return;
      const amt = Math.round((parseFloat(amtStr) || 0) * 100);
      if (amt <= 0) { alert(i18n.tr('Invalid amount.')); return; }
      const mode = prompt(i18n.tr('Payment mode (cash/easypaisa/cheque):'), 'cash') || 'cash';
      await collectPledge(pledge, amt, mode.trim().toLowerCase());
      alert(i18n.tr('Pledge collected. Next due advanced.'));
      await renderPledges();
    }));
  };
  renderPledges();
  container.querySelector('#pl-add').addEventListener('click', async () => {
    const donor = container.querySelector('#pl-donor').value.trim();
    const amount = Math.round((parseFloat(container.querySelector('#pl-amount').value) || 0) * 100);
    if (!donor || amount <= 0) return;
    const freqEl = container.querySelector('#pl-freq');
    await savePledge({ id: 'pl-' + Date.now(), donorName: donor, amount, purpose: container.querySelector('#pl-purpose').value.trim() || 'General', nextDue: container.querySelector('#pl-due').value || new Date().toISOString().slice(0,10), active: true, frequency: freqEl ? freqEl.value : 'monthly' });
    container.querySelector('#pl-donor').value = '';
    container.querySelector('#pl-amount').value = '';
    renderPledges();
  });

  // Roles list + add
  const renderRoles = async () => {
    const list = await getRoles();
    const el = container.querySelector('#roles-list');
    if (!el) return;
    el.innerHTML = list.map((r) => `<div class="d-flex justify-content-between align-items-center mb-1"><span>${escapeHtml(r.name)} — ${escapeHtml(r.role)}</span><button class="btn btn-sm btn-outline-danger del-role" data-name="${escapeAttr(r.name)}">x</button></div>`).join('') || '<div class="text-muted small">No roles.</div>';
    el.querySelectorAll('.del-role').forEach((b) => b.addEventListener('click', async () => { await deleteRole(b.dataset.name); renderRoles(); }));
  };
  renderRoles();
  container.querySelector('#role-add').addEventListener('click', async () => {
    const name = container.querySelector('#role-name').value.trim();
    const role = container.querySelector('#role-role').value.trim() || 'cashier';
    const pin = container.querySelector('#role-pin').value.trim();
    if (!name || !/^\d{4,8}$/.test(pin)) { alert(i18n.tr('Name and 4-8 digit PIN required.')); return; }
    await saveRole({ name, role, pin });
    container.querySelector('#role-name').value = '';
    container.querySelector('#role-role').value = '';
    container.querySelector('#role-pin').value = '';
    renderRoles();
  });

  // Kiosk toggle
  const ksw = container.querySelector('#kiosk-switch');
  if (ksw) ksw.addEventListener('change', async () => { await updateSettings({ kioskMode: ksw.checked }); if (ksw.checked) document.body.classList.add('kiosk'); else document.body.classList.remove('kiosk'); });

  // Audit log viewer
  const renderAuditLog = async () => {
    const el = container.querySelector('#audit-log-list');
    if (!el) return;
    const list = await getAuditLog();
    el.innerHTML = list.slice(-40).reverse().map((e) => {
      const actor = e.actor ? `${escapeHtml(e.actor.name || '')} (${escapeHtml(e.actor.role || '')})` : '—';
      const detail = e.detail && Object.keys(e.detail).length ? escapeHtml(JSON.stringify(e.detail)) : '';
      return `<div class="border-top py-1"><span class="text-muted">${escapeHtml(new Date(e.at).toLocaleString())}</span> · <strong>${escapeHtml(e.action)}</strong> · ${actor}${detail ? ' · ' + detail : ''}</div>`;
    }).join('') || '<div class="text-muted">No entries.</div>';
  };
  await renderAuditLog();

  const lockBtn = container.querySelector('#lock-app');
  if (lockBtn) lockBtn.addEventListener('click', async () => {
    if (window.App && window.App.lock) await window.App.lock();
  });

  // Audit verify
  const av = container.querySelector('#audit-verify');
  if (av) av.addEventListener('click', async () => {
    const r = await verifyAudit();
    const st = container.querySelector('#audit-status');
    if (st) st.textContent = r.ok ? (i18n.tr('OK —') + ' ' + r.count + ' ' + i18n.tr('entries, chain intact.')) : (i18n.tr('FAILED:') + ' ' + r.reason);
  });

  // CSV import
  const ci = container.querySelector('#csv-import');
  if (ci) ci.addEventListener('click', async () => {
    const file = container.querySelector('#csv-file').files[0];
    if (!file) return;
    const text = await file.text();
    const rows = parseCSV(text);
    const res = await importDonationsFromRows(rows);
    alert(i18n.tr('Imported:') + ' ' + res.added + ' ' + i18n.tr('added,') + ' ' + res.updated + ' ' + i18n.tr('updated.'));
  });

  const sal = container.querySelector('#save-auto-lock');
  if (sal) sal.addEventListener('click', async () => {
    const v = parseInt(container.querySelector('#auto-lock-min').value, 10);
    await updateSettings({ autoLockMinutes: Number.isInteger(v) && v >= 0 ? v : 5 });
    if (window.App && window.App.restartAutoLock) await window.App.restartAutoLock();
    alert(i18n.tr('Saved.'));
  });

  const sbd = container.querySelector('#save-backup-days');
  if (sbd) sbd.addEventListener('click', async () => {
    const v = parseInt(container.querySelector('#backup-days').value, 10);
    await updateSettings({ backupScheduleDays: Number.isInteger(v) && v > 0 ? v : 7 });
    alert(i18n.tr('Saved.'));
  });
  const ab = container.querySelector('#auto-backup');
  if (ab) ab.addEventListener('click', async () => {
    const data = await exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'donation-pos-autobackup.json';
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  });

  // Cloud backup (Google Drive)
  const cloudStatus = container.querySelector('#cloud-status');
  const updateCloudStatus = () => {
    if (cloudStatus) cloudStatus.textContent = cloudBackup.isConnected() ? i18n.tr('Connected to Google Drive.') : i18n.tr('Not connected.');
  };
  updateCloudStatus();
  const gsc = container.querySelector('#gdrive-save-client');
  if (gsc) gsc.addEventListener('click', async () => {
    await updateSettings({ gdriveClientId: container.querySelector('#gdrive-client-id').value.trim() });
    alert(i18n.tr('Saved.'));
  });
  const gconn = container.querySelector('#gdrive-connect');
  if (gconn) gconn.addEventListener('click', async () => {
    try {
      await cloudBackup.connect();
      updateCloudStatus();
      alert(i18n.tr('Connected.'));
    } catch (e) { alert(i18n.tr('Connect failed:') + ' ' + (e && e.message ? e.message : e)); }
  });
  const gdis = container.querySelector('#gdrive-disconnect');
  if (gdis) gdis.addEventListener('click', () => { cloudBackup.disconnect(); updateCloudStatus(); });
  const cloudAuto = container.querySelector('#cloud-auto');
  if (cloudAuto) cloudAuto.addEventListener('change', async () => { await updateSettings({ cloudAutoBackup: cloudAuto.checked }); });
  const cloudEnc = container.querySelector('#cloud-encrypt');
  if (cloudEnc) cloudEnc.addEventListener('change', async () => { await updateSettings({ cloudEncrypt: cloudEnc.checked }); });
  const cloudPass = container.querySelector('#cloud-pass');
  const cloudPassStatus = container.querySelector('#cloud-pass-status');
  const updatePassStatus = () => {
    if (cloudPassStatus) cloudPassStatus.textContent = cloudBackup.getSessionPassphrase() ? i18n.tr('Session passphrase is set for this tab.') : i18n.tr('No session passphrase set.');
  };
  const cloudPassSave = container.querySelector('#cloud-pass-save');
  if (cloudPassSave) cloudPassSave.addEventListener('click', () => {
    const v = cloudPass ? cloudPass.value : '';
    if (!v) { alert(i18n.tr('Enter a passphrase first.')); return; }
    cloudBackup.setSessionPassphrase(v);
    if (cloudPass) cloudPass.value = '';
    updatePassStatus();
  });
  const cloudPassForget = container.querySelector('#cloud-pass-forget');
  if (cloudPassForget) cloudPassForget.addEventListener('click', () => {
    cloudBackup.clearSessionPassphrase();
    if (cloudPass) cloudPass.value = '';
    updatePassStatus();
  });
  const deviceEnable = container.querySelector('#device-key-enable');
  if (deviceEnable) deviceEnable.addEventListener('click', async () => {
    const ok = await confirmModal(i18n.tr('Enable a device-derived key? Scheduled encrypted backups will run without re-entering a passphrase on this device. A one-time recovery code will be shown once.'));
    if (!ok) return;
    try {
      const r = await cloudBackup.enableDeviceKey();
      await render(container);
      showDeviceRecoveryCode(container, r.code);
    } catch (e) { alert(i18n.tr('Failed:') + ' ' + (e && e.message ? e.message : e)); }
  });
  const deviceNewRecovery = container.querySelector('#device-key-new-recovery');
  if (deviceNewRecovery) deviceNewRecovery.addEventListener('click', async () => {
    const ok = await confirmModal(i18n.tr('Generate a new recovery code? The previous code may still open older backups that contain it.'));
    if (!ok) return;
    try {
      const r = await cloudBackup.newRecoveryCode();
      await render(container);
      showDeviceRecoveryCode(container, r.code);
    } catch (e) { alert(i18n.tr('Failed:') + ' ' + (e && e.message ? e.message : e)); }
  });
  const deviceDisable = container.querySelector('#device-key-disable');
  if (deviceDisable) deviceDisable.addEventListener('click', async () => {
    const ok = await confirmModal(i18n.tr('Disable the device key? Scheduled encrypted backups will pause after restart until you enter a passphrase or recover the key. Keep your recovery code.'));
    if (!ok) return;
    try {
      await cloudBackup.disableDeviceKey();
      await render(container);
    } catch (e) { alert(i18n.tr('Failed:') + ' ' + (e && e.message ? e.message : e)); }
  });
  const deviceRecover = container.querySelector('#device-key-recover');
  if (deviceRecover) deviceRecover.addEventListener('click', async () => {
    const input = container.querySelector('#device-recovery-input');
    const code = input ? input.value.trim() : '';
    if (!code) { alert(i18n.tr('Enter a recovery code first.')); return; }
    const sel = container.querySelector('#cloud-backup-list');
    const fileId = sel ? sel.value : '';
    if (!deviceKeyConfigured && !fileId) {
      alert(i18n.tr('Select an encrypted cloud backup that contains the recovery data.'));
      return;
    }
    if (deviceKeyConfigured) {
      const ok = await confirmModal(i18n.tr('Replace the device key on this device with the key recovered from this code?'));
      if (!ok) return;
    }
    try {
      await cloudBackup.recoverDeviceKey(code, fileId || undefined);
      await render(container);
      const st = container.querySelector('#cloud-op-status');
      if (st) st.textContent = i18n.tr('Device key recovered.');
    } catch (e) { alert(i18n.tr('Failed:') + ' ' + (e && e.message ? e.message : e)); }
  });
  const resolveCloudPass = async () => {
    const typed = cloudPass ? cloudPass.value.trim() : '';
    if (typed) {
      cloudBackup.setSessionPassphrase(typed);
      if (cloudPass) cloudPass.value = '';
      updatePassStatus();
    }
    return container.querySelector('#backup-pass').value.trim() || cloudBackup.getSessionPassphrase() || await cloudBackup.getDeviceKey();
  };
  const cloudRet = container.querySelector('#cloud-retention');
  if (cloudRet) cloudRet.addEventListener('change', async () => {
    const v = parseInt(cloudRet.value, 10);
    await updateSettings({ cloudBackupRetention: Number.isInteger(v) && v > 0 ? v : 5 });
  });
  const cloudVerify = container.querySelector('#cloud-verify');
  if (cloudVerify) cloudVerify.addEventListener('click', async () => {
    const sel = container.querySelector('#cloud-backup-list');
    const id = sel ? sel.value : '';
    const st = container.querySelector('#cloud-op-status');
    if (!id) { alert(i18n.tr('Select a backup.')); return; }
    try {
      if (st) st.textContent = i18n.tr('Verifying…');
      const pass = await resolveCloudPass();
      const r = await cloudBackup.verifyBackup(id, pass || undefined);
      if (st) st.textContent = r.ok ? (i18n.tr('Verified:') + ' ' + r.donations + ' ' + i18n.tr('donations.')) : (i18n.tr('FAILED:') + ' ' + r.error);
    } catch (e) {
      if (st) st.textContent = i18n.tr('Failed:') + ' ' + (e && e.message ? e.message : e);
    }
  });
  const cloudBackupNow = container.querySelector('#cloud-backup-now');
  if (cloudBackupNow) cloudBackupNow.addEventListener('click', async () => {
    const st = container.querySelector('#cloud-op-status');
    try {
      if (st) st.textContent = i18n.tr('Backing up…');
      const data = await exportBackup();
      const enc = container.querySelector('#cloud-encrypt').checked;
      const pass = await resolveCloudPass();
      if (enc && !pass) { alert(i18n.tr('Enter a passphrase to encrypt.')); return; }
      const deviceKey = enc && pass ? await cloudBackup.getDeviceKey() : '';
      const keyEnvelope = (enc && deviceKey && pass === deviceKey) ? await cloudBackup.getDeviceKeyEnvelope() : null;
      const file = await cloudBackup.uploadBackup(data, enc ? pass : undefined, { retention: parseInt(container.querySelector('#cloud-retention').value, 10) || 5, keyEnvelope });
      if (enc) {
        const check = await cloudBackup.verifyBackup(file.id, pass);
        if (!check.ok) throw new Error(check.error) ;
      }
      if (st) st.textContent = i18n.tr('Backup uploaded and verified.');
      await render(container);
    } catch (e) {     if (st) st.textContent = i18n.tr('Failed:') + ' ' + (e && e.message ? e.message : e); }
  });
  async function refreshCloudList() {
    const sel = container.querySelector('#cloud-backup-list');
    if (!sel) return;
    try {
      const files = await cloudBackup.listBackups();
      sel.innerHTML = '<option value="">Select a cloud backup…</option>' + files.map((f) => `<option value="${escapeAttr(f.id)}">${escapeHtml(f.name)} — ${escapeHtml(f.modifiedTime || '')}</option>`).join('');
    } catch (e) {
      sel.innerHTML = '<option value="">Not connected / failed</option>';
    }
  }
  const refreshBtn = container.querySelector('#cloud-refresh-list');
  if (refreshBtn) refreshBtn.addEventListener('click', refreshCloudList);
  const mergeBtn2 = container.querySelector('#cloud-merge');
  if (mergeBtn2) mergeBtn2.addEventListener('click', async () => {
    const sel = container.querySelector('#cloud-backup-list');
    const id = sel ? sel.value : '';
    if (!id) { alert(i18n.tr('Select a backup.')); return; }
    const ok = await confirmModal(i18n.tr('Merge this cloud backup into current data?'));
    if (!ok) return;
    const st = container.querySelector('#cloud-op-status');
    try {
      if (st) st.textContent = i18n.tr('Restoring…');
      const pass = await resolveCloudPass();
      const obj = await cloudBackup.downloadBackup(id, pass || undefined);
      const v = validateBackup(obj);
      if (!v.ok) { alert(i18n.tr('Invalid backup:') + ' ' + v.error); if (st) st.textContent = ''; return; }
      await applyBackup(obj, 'merge');
      if (st) st.textContent = i18n.tr('Restored.');
      await render(container);
    } catch (e) { if (st) st.textContent = i18n.tr('Failed:') + ' ' + (e && e.message ? e.message : e); }
  });
  const restoreBtn = container.querySelector('#cloud-restore');
  if (restoreBtn) restoreBtn.addEventListener('click', async () => {
    const sel = container.querySelector('#cloud-backup-list');
    const id = sel ? sel.value : '';
    if (!id) { alert(i18n.tr('Select a backup.')); return; }
    const ok = await confirmModal('Restore this cloud backup? Replaces current data.');
    if (!ok) return;
    const st = container.querySelector('#cloud-op-status');
    try {
      if (st) st.textContent = i18n.tr('Restoring…');
      const pass = await resolveCloudPass();
      const obj = await cloudBackup.downloadBackup(id, pass || undefined);
      const v = validateBackup(obj);
      if (!v.ok) { alert(i18n.tr('Invalid backup:') + ' ' + v.error); if (st) st.textContent = ''; return; }
      await applyBackup(obj, 'replace');
      if (st) st.textContent = i18n.tr('Restored.');
      await render(container);
    } catch (e) {     if (st) st.textContent = i18n.tr('Failed:') + ' ' + (e && e.message ? e.message : e); }
  });

  // Install guidance
  setupInstall(container);
}

function setupInstall(container) {
  const status = container.querySelector('#install-status');
  const btn = container.querySelector('#install-btn');
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  if (isStandalone) {
    status.textContent = i18n.tr('App is installed.');
    return;
  }
  if (isIOS) {
    status.innerHTML = 'On iPhone/iPad: tap Share, then "Add to Home Screen".';
    return;
  }
  if (window.App && window.App.deferredInstall) {
    status.textContent = i18n.tr('Install available.');
    btn.style.display = '';
  } else {
    status.textContent = i18n.tr('Install not available yet (browse a bit, then reopen settings).');
  }
  btn.addEventListener('click', async () => {
    const dp = window.App && window.App.deferredInstall;
    if (!dp) return;
    dp.prompt();
    const choice = await dp.userChoice;
    if (choice.outcome === 'accepted') {
      window.App.deferredInstall = null;
      status.textContent = i18n.tr('Installed.');
      btn.style.display = 'none';
    }
  });
  document.addEventListener('installavailable', () => {
    status.textContent = i18n.tr('Install available.');
    btn.style.display = '';
  }, { once: true });
}

function showBioRecoveryCard(code) {
  document.querySelectorAll('.bio-recovery-overlay').forEach((el) => el.remove());
  const wrap = document.createElement('div');
  wrap.className = 'bio-recovery-overlay';
  wrap.style.cssText = 'position:fixed;inset:0;z-index:1055;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;';
  wrap.innerHTML = `
    <div class="card shadow p-4" style="max-width:380px;width:100%;">
      <h2 class="h6 mb-2">${i18n.tr('Recovery code')}</h2>
      <p class="small text-muted mb-2">${i18n.tr('Store this recovery code somewhere safe. It is shown only once and only its hash is saved.')}</p>
      <code class="d-block my-2" id="bio-recovery-code">${code}</code>
      <div class="d-flex gap-2">
        <button class="btn btn-outline-primary btn-sm flex-fill" id="bio-recovery-copy" type="button">${i18n.tr('Copy code')}</button>
        <button class="btn btn-primary btn-sm flex-fill" id="bio-recovery-done" type="button">${i18n.tr('Done')}</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);
  wrap.querySelector('#bio-recovery-copy').addEventListener('click', async (e) => {
    try { await navigator.clipboard.writeText(code); e.target.textContent = i18n.tr('Copied.'); }
    catch (err) { e.target.textContent = i18n.tr('Select and copy the code.'); }
  });
  wrap.querySelector('#bio-recovery-done').addEventListener('click', () => wrap.remove());
}

function showDeviceRecoveryCode(container, code) {
  const box = container.querySelector('#device-recovery-box');
  const el = container.querySelector('#device-recovery-code');
  const copy = container.querySelector('#device-recovery-copy');
  if (!box || !el) return;
  el.textContent = code;
  box.classList.remove('d-none');
  if (copy) {
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(code);
        copy.textContent = i18n.tr('Copied.');
      } catch (e) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        copy.textContent = i18n.tr('Select and copy the code.');
      }
    };
  }
  box.scrollIntoView({ block: 'nearest' });
}

function confirmModal(message) {
  return new Promise((resolve) => {
    const id = 'confirmModal';
    const active0 = document.activeElement;
    if (active0 && active0 !== document.body && typeof active0.blur === 'function' && active0.closest && active0.closest('.modal')) active0.blur();
    document.querySelectorAll('#' + id).forEach((m) => { try { m.setAttribute('inert', ''); } catch (e) {} m.remove(); });
    const html = `
      <div class="modal fade" id="${id}" tabindex="-1">
        <div class="modal-dialog">
          <div class="modal-content">
            <div class="modal-body">${escapeHtml(i18n.tr(message))}</div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" data-bs-dismiss="modal" id="c-cancel">${i18n.tr('Cancel')}</button>
              <button type="button" class="btn btn-danger" id="c-ok">${i18n.tr('Confirm')}</button>
            </div>
          </div>
        </div>
      </div>`;
    const wrap = document.createElement('div');
    wrap.innerHTML = html;
    document.body.appendChild(wrap.firstElementChild);
    const el = document.getElementById(id);
    const modal = new bootstrap.Modal(el);
    el.addEventListener('hide.bs.modal', () => {
      const a = document.activeElement;
      if (a && el.contains(a) && typeof a.blur === 'function') a.blur();
    });
    el.querySelector('#c-ok').addEventListener('click', () => { const a = document.activeElement; if (a && typeof a.blur === 'function') a.blur(); resolve(true); modal.hide(); });
    el.querySelector('#c-cancel').addEventListener('click', () => { const a = document.activeElement; if (a && typeof a.blur === 'function') a.blur(); resolve(false); modal.hide(); });
    el.addEventListener('hidden.bs.modal', () => resolve(false), { once: true });
    modal.show();
  });
}

function resizeLogoFile(file, maxWidth) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const natW = img.naturalWidth || maxWidth;
        const natH = img.naturalHeight || maxWidth;
        const scale = Math.min(1, maxWidth / natW);
        const w = Math.max(1, Math.round(natW * scale));
        const h = Math.max(1, Math.round(natH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        // Flatten JPEGs onto white; PNG/WebP keep transparency.
        if (!/^image\/(png|webp|gif|svg\+xml)$/.test(file.type)) {
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, w, h);
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch (e) {
        reject(e);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image load failed')); };
    img.src = url;
  });
}

function csv(v) { return '"' + String(v).replace(/"/g, '""') + '"'; }
function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function escapeAttr(s) { return String(s).replace(/"/g,'&quot;'); }