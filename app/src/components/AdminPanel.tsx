import { useState, useEffect, useRef } from 'react';
import { api } from '../api';
import type { DamageType, DeviceType, Part } from '../types';

function SimpleModal({ title, value, onSave, onClose }: {
  title: string; value: string;
  onSave: (name: string) => void; onClose: () => void;
}) {
  const [name, setName] = useState(value);
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-title">{title}</div>
        <div className="form-group">
          <label>Name</label>
          <input autoFocus type="text" value={name} onChange={e => setName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && name.trim() && onSave(name.trim())} />
        </div>
        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!name.trim()} onClick={() => onSave(name.trim())}>Save</button>
        </div>
      </div>
    </div>
  );
}

// ── CSV parser (IMEI1,IMEI2,SERIAL,COLOUR) ──────────────────
function parseDeviceCSV(text: string) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
  const imei1Idx = headers.indexOf('imei1');
  const imei2Idx = headers.indexOf('imei2');
  const serialIdx = headers.indexOf('serial');
  const colourIdx = headers.indexOf('colour');

  return lines.slice(1).map(line => {
    const cols = line.split(',').map(c => c.trim());
    return {
      serial_number: cols[serialIdx] || '',
      imei1: cols[imei1Idx] || null,
      imei2: cols[imei2Idx] || null,
      colour: colourIdx >= 0 ? (cols[colourIdx] || null) : null,
    };
  }).filter(d => d.serial_number);
}

export default function AdminPanel() {
  const [damageTypes, setDamageTypes] = useState<DamageType[]>([]);
  const [deviceTypes, setDeviceTypes] = useState<DeviceType[]>([]);
  const [expanded, setExpanded] = useState<number | null>(null);

  const [dmModal, setDmModal] = useState<{ open: boolean; id?: number; value: string; title: string } | null>(null);
  const [partModal, setPartModal] = useState<{ open: boolean; damageTypeId: number; id?: number; value: string; title: string } | null>(null);
  const [devModal, setDevModal] = useState<{ open: boolean; id?: number; value: string; title: string } | null>(null);

  // Device registry import
  const [deviceCount, setDeviceCount] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  async function loadDamageTypes() { setDamageTypes(await api.get('/api/damage-types')); }
  async function loadDeviceTypes() { setDeviceTypes(await api.get('/api/device-types')); }
  async function loadDeviceCount() {
    const data = await api.get('/api/devices');
    setDeviceCount(data.length);
  }

  useEffect(() => {
    loadDamageTypes();
    loadDeviceTypes();
    loadDeviceCount();
  }, []);

  async function handleCSVImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportProgress('Reading file…');

    const text = await file.text();
    const devices = parseDeviceCSV(text);
    if (devices.length === 0) {
      setImportProgress('No valid rows found. Check CSV format (IMEI1,IMEI2,SERIAL,COLOUR).');
      setImporting(false);
      return;
    }

    const batchSize = 1000;
    let imported = 0;
    for (let i = 0; i < devices.length; i += batchSize) {
      const batch = devices.slice(i, i + batchSize);
      await api.post('/api/devices/import', { devices: batch });
      imported += batch.length;
      setImportProgress(`Importing… ${imported} / ${devices.length}`);
    }

    setImportProgress(`Done — ${imported.toLocaleString()} devices imported.`);
    setImporting(false);
    loadDeviceCount();
    if (fileRef.current) fileRef.current.value = '';
  }

  // ── Damage Type CRUD ──
  async function saveDamageType(name: string) {
    if (dmModal?.id) await api.put(`/api/damage-types/${dmModal.id}`, { name });
    else await api.post('/api/damage-types', { name });
    setDmModal(null); loadDamageTypes();
  }
  async function deleteDamageType(id: number) {
    if (!confirm('Delete this damage type and all its parts?')) return;
    await api.delete(`/api/damage-types/${id}`); loadDamageTypes();
  }

  // ── Part CRUD ──
  async function savePart(name: string) {
    if (!partModal) return;
    if (partModal.id) await api.put(`/api/parts/${partModal.id}`, { name });
    else await api.post('/api/parts', { damage_type_id: partModal.damageTypeId, name });
    setPartModal(null); loadDamageTypes();
  }
  async function deletePart(part: Part) {
    if (!confirm(`Delete part "${part.name}"?`)) return;
    await api.delete(`/api/parts/${part.id}`); loadDamageTypes();
  }

  // ── Device Type CRUD ──
  async function saveDeviceType(name: string) {
    if (devModal?.id) await api.put(`/api/device-types/${devModal.id}`, { name });
    else await api.post('/api/device-types', { name });
    setDevModal(null); loadDeviceTypes();
  }
  async function deleteDeviceType(id: number) {
    if (!confirm('Delete this device type?')) return;
    await api.delete(`/api/device-types/${id}`); loadDeviceTypes();
  }

  return (
    <div>
      <div className="page-title">Admin</div>
      <div className="page-subtitle">Manage damage types, parts, device types and the device registry.</div>

      {/* ── Device Registry Import ── */}
      <div className="section-header">
        <div>
          <div className="section-title">Device Registry</div>
          <div className="section-subtitle">
            Import lookup.csv to enable serial number lookups (IMEI1, IMEI2, Colour).
            {deviceCount !== null && <span style={{ color: 'var(--accent-light)', marginLeft: 8 }}>{deviceCount.toLocaleString()} devices loaded</span>}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 32 }}>
        <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>
          Expected CSV format: <code style={{ background: 'var(--bg-sidebar)', padding: '2px 6px', borderRadius: 4 }}>IMEI1,IMEI2,SERIAL,COLOUR</code>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <input
            ref={fileRef}
            type="file"
            accept=".csv"
            onChange={handleCSVImport}
            disabled={importing}
            style={{ background: 'none', border: 'none', padding: 0, color: 'var(--text-secondary)', fontSize: 13, cursor: 'pointer' }}
          />
          {importing && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{importProgress}</div>}
          {!importing && importProgress && <div style={{ fontSize: 12, color: 'var(--success)' }}>{importProgress}</div>}
        </div>
      </div>

      <hr className="divider" />

      {/* ── Damage Types ── */}
      <div className="section-header">
        <div>
          <div className="section-title">Damage Types</div>
          <div className="section-subtitle">Each damage type can have multiple associated parts.</div>
        </div>
        <button className="btn btn-primary" onClick={() => setDmModal({ open: true, value: '', title: 'Add Damage Type' })}>
          + Add Type
        </button>
      </div>

      <div className="table-wrap" style={{ marginBottom: 32 }}>
        <table>
          <thead>
            <tr>
              <th>Damage Type</th>
              <th>Parts</th>
              <th style={{ width: 160 }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {damageTypes.length === 0 && <tr><td colSpan={3} className="empty-state">No damage types yet.</td></tr>}
            {damageTypes.map(dt => (
              <>
                <tr key={dt.id}>
                  <td>
                    <button className="btn btn-ghost btn-sm" style={{ marginRight: 8 }}
                      onClick={() => setExpanded(expanded === dt.id ? null : dt.id)}>
                      {expanded === dt.id ? '▲' : '▼'}
                    </button>
                    {dt.name}
                  </td>
                  <td style={{ color: 'var(--text-secondary)' }}>{dt.parts.length} part{dt.parts.length !== 1 ? 's' : ''}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => setDmModal({ open: true, id: dt.id, value: dt.name, title: 'Edit Damage Type' })}>Edit</button>
                      <button className="btn btn-danger btn-sm" onClick={() => deleteDamageType(dt.id)}>Delete</button>
                    </div>
                  </td>
                </tr>
                {expanded === dt.id && (
                  <tr key={`${dt.id}-exp`} className="expand-row">
                    <td colSpan={3}>
                      <div className="expand-inner">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                          <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 600 }}>PARTS FOR {dt.name.toUpperCase()}</span>
                          <button className="btn btn-ghost btn-sm"
                            onClick={() => setPartModal({ open: true, damageTypeId: dt.id, value: '', title: `Add Part — ${dt.name}` })}>
                            + Add Part
                          </button>
                        </div>
                        {dt.parts.length === 0 && <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>No parts yet.</div>}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          {dt.parts.map(part => (
                            <div key={part.id} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 6, padding: '5px 10px', fontSize: 12 }}>
                              <span>{part.name}</span>
                              <button className="btn btn-ghost btn-sm" style={{ padding: '2px 6px' }}
                                onClick={() => setPartModal({ open: true, damageTypeId: dt.id, id: part.id, value: part.name, title: 'Edit Part' })}>✎</button>
                              <button className="btn btn-danger btn-sm" style={{ padding: '2px 6px' }}
                                onClick={() => deletePart(part)}>✕</button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </>
            ))}
          </tbody>
        </table>
      </div>

      <hr className="divider" />

      {/* ── Device Types ── */}
      <div className="section-header">
        <div>
          <div className="section-title">Device Types</div>
          <div className="section-subtitle">Devices that can be logged for repair.</div>
        </div>
        <button className="btn btn-primary" onClick={() => setDevModal({ open: true, value: '', title: 'Add Device Type' })}>
          + Add Device
        </button>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Device Name</th><th style={{ width: 160 }}>Actions</th></tr>
          </thead>
          <tbody>
            {deviceTypes.length === 0 && <tr><td colSpan={2} className="empty-state">No device types yet.</td></tr>}
            {deviceTypes.map(dv => (
              <tr key={dv.id}>
                <td>{dv.name}</td>
                <td>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => setDevModal({ open: true, id: dv.id, value: dv.name, title: 'Edit Device Type' })}>Edit</button>
                    <button className="btn btn-danger btn-sm" onClick={() => deleteDeviceType(dv.id)}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {dmModal?.open && <SimpleModal title={dmModal.title} value={dmModal.value} onSave={saveDamageType} onClose={() => setDmModal(null)} />}
      {partModal?.open && <SimpleModal title={partModal.title} value={partModal.value} onSave={savePart} onClose={() => setPartModal(null)} />}
      {devModal?.open && <SimpleModal title={devModal.title} value={devModal.value} onSave={saveDeviceType} onClose={() => setDevModal(null)} />}
    </div>
  );
}
