import { useState, useEffect, useRef } from 'react';
import { api } from '../api';
import type { DeviceType, DamageType, Device, RepairLogItemDraft } from '../types';

interface DamageItemState {
  damage_type_id: number;
  selectedParts: { part_id: number; action: 'repaired' | 'replaced' }[];
}

const today = () => new Date().toISOString().slice(0, 10);

export default function LogRepairForm() {
  const [deviceTypes, setDeviceTypes] = useState<DeviceType[]>([]);
  const [damageTypes, setDamageTypes] = useState<DamageType[]>([]);

  const [deviceTypeId, setDeviceTypeId] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [reviewDate, setReviewDate] = useState(today());
  const [loopCare, setLoopCare] = useState(false);
  const [notes, setNotes] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerContact, setCustomerContact] = useState('');
  const [damageItems, setDamageItems] = useState<DamageItemState[]>([]);

  const [deviceInfo, setDeviceInfo] = useState<Device | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const lookupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    api.get('/api/device-types').then(setDeviceTypes);
    api.get('/api/damage-types').then(setDamageTypes);
  }, []);

  function handleSerialChange(val: string) {
    setSerialNumber(val);
    setDeviceInfo(null);
    if (lookupTimer.current) clearTimeout(lookupTimer.current);
    if (val.trim().length >= 6) {
      lookupTimer.current = setTimeout(async () => {
        setLookingUp(true);
        const result = await api.get(`/api/devices/lookup?serial=${encodeURIComponent(val.trim())}`);
        setDeviceInfo(result);
        if (result?.customer_name && !customerName) setCustomerName(result.customer_name);
        setLookingUp(false);
      }, 500);
    }
  }

  function addDamageItem() {
    setDamageItems(prev => [...prev, { damage_type_id: 0, selectedParts: [] }]);
  }

  function removeDamageItem(idx: number) {
    setDamageItems(prev => prev.filter((_, i) => i !== idx));
  }

  function setDamageTypeForItem(idx: number, damage_type_id: number) {
    setDamageItems(prev =>
      prev.map((item, i) => i === idx ? { damage_type_id, selectedParts: [] } : item)
    );
  }

  function togglePart(idx: number, partId: number) {
    setDamageItems(prev =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const exists = item.selectedParts.find(p => p.part_id === partId);
        if (exists) {
          return { ...item, selectedParts: item.selectedParts.filter(p => p.part_id !== partId) };
        }
        return { ...item, selectedParts: [...item.selectedParts, { part_id: partId, action: 'replaced' }] };
      })
    );
  }

  function setPartAction(idx: number, partId: number, action: 'repaired' | 'replaced') {
    setDamageItems(prev =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        return { ...item, selectedParts: item.selectedParts.map(p => p.part_id === partId ? { ...p, action } : p) };
      })
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!deviceTypeId || !serialNumber.trim() || !reviewDate) {
      setError('Please fill in device type, serial number and date.');
      return;
    }

    const items: RepairLogItemDraft[] = [];
    for (const di of damageItems) {
      if (!di.damage_type_id) continue;
      if (di.selectedParts.length === 0) {
        items.push({ damage_type_id: di.damage_type_id, part_id: null, action: 'replaced' });
      } else {
        for (const sp of di.selectedParts) {
          items.push({ damage_type_id: di.damage_type_id, part_id: sp.part_id, action: sp.action });
        }
      }
    }

    setSubmitting(true);
    try {
      await api.post('/api/repair-logs', {
        device_type_id: Number(deviceTypeId),
        serial_number: serialNumber.trim(),
        review_date: reviewDate,
        loop_care: loopCare,
        notes,
        customer_name: customerName,
        customer_contact: customerContact,
        items,
      });
      setSuccess(true);
      setSerialNumber(''); setDeviceTypeId(''); setReviewDate(today());
      setLoopCare(false); setNotes(''); setCustomerName(''); setCustomerContact('');
      setDamageItems([]); setDeviceInfo(null);
      setTimeout(() => setSuccess(false), 4000);
    } catch {
      setError('Failed to save repair log. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="page-title">Log Repair</div>
      <div className="page-subtitle">Record a device repair — damage types and parts replaced or repaired.</div>

      {success && (
        <div className="card" style={{ borderColor: 'var(--success)', background: 'rgba(62,207,142,0.08)', marginBottom: 20 }}>
          Repair log saved successfully.
        </div>
      )}
      {error && (
        <div className="card" style={{ borderColor: 'var(--danger)', background: 'var(--danger-glow)', marginBottom: 20, color: 'var(--danger)' }}>
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        {/* Device + date */}
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="form-row-3" style={{ marginBottom: 0 }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Device Type</label>
              <select value={deviceTypeId} onChange={e => setDeviceTypeId(e.target.value)} required>
                <option value="">Select device…</option>
                {deviceTypes.map(dt => (
                  <option key={dt.id} value={dt.id}>{dt.name}</option>
                ))}
              </select>
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Serial Number</label>
              <input
                type="text"
                value={serialNumber}
                onChange={e => handleSerialChange(e.target.value)}
                placeholder="e.g. ORHGZAD3P64000351"
                required
              />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Review Date</label>
              <input type="date" value={reviewDate} onChange={e => setReviewDate(e.target.value)} required />
            </div>
          </div>

          {/* Device info lookup result */}
          {lookingUp && (
            <div style={{ marginTop: 12, fontSize: 12, color: 'var(--text-muted)' }}>Looking up serial…</div>
          )}
          {deviceInfo && (
            <div style={{
              marginTop: 12,
              background: 'var(--bg-sidebar)',
              border: '1px solid var(--accent)',
              borderRadius: 'var(--radius)',
              padding: '10px 14px',
              display: 'flex',
              gap: 24,
              flexWrap: 'wrap',
              fontSize: 13,
            }}>
              <div><span style={{ color: 'var(--text-muted)', marginRight: 6 }}>IMEI1</span><strong>{deviceInfo.imei1 || '—'}</strong></div>
              <div><span style={{ color: 'var(--text-muted)', marginRight: 6 }}>IMEI2</span><strong>{deviceInfo.imei2 || '—'}</strong></div>
              <div><span style={{ color: 'var(--text-muted)', marginRight: 6 }}>Colour</span><strong>{deviceInfo.colour || '—'}</strong></div>
            </div>
          )}
          {!lookingUp && serialNumber.trim().length >= 6 && !deviceInfo && (
            <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-muted)' }}>
              Serial not found in device registry.
            </div>
          )}
        </div>

        {/* Customer + Loop Care */}
        <div className="card" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <label
              style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', textTransform: 'none', fontSize: 13, fontWeight: 500, color: 'var(--text-primary)', letterSpacing: 0 }}
            >
              <input
                type="checkbox"
                checked={loopCare}
                onChange={e => setLoopCare(e.target.checked)}
                style={{ width: 16, height: 16, accentColor: 'var(--accent)', cursor: 'pointer' }}
              />
              Loop Care
            </label>
          </div>
          <div className="form-row">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Customer Name</label>
              <input type="text" value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Full name" />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Customer Contact</label>
              <input type="text" value={customerContact} onChange={e => setCustomerContact(e.target.value)} placeholder="Phone or email" />
            </div>
          </div>
          <div className="form-group" style={{ marginTop: 14, marginBottom: 0 }}>
            <label>Notes</label>
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Any additional notes about this repair…"
              rows={3}
              style={{ resize: 'vertical' }}
            />
          </div>
        </div>

        {/* Damage Items */}
        <div className="section-header" style={{ marginBottom: 12 }}>
          <div>
            <div className="section-title">Damage Items</div>
            <div className="section-subtitle">Add one entry per damage type observed.</div>
          </div>
          <button type="button" className="btn btn-ghost" onClick={addDamageItem}>+ Add Damage Item</button>
        </div>

        {damageItems.length === 0 && (
          <div className="card empty-state" style={{ marginBottom: 20 }}>
            No damage items added. Click "+ Add Damage Item" to start.
          </div>
        )}

        {damageItems.map((item, idx) => {
          const dt = damageTypes.find(d => d.id === item.damage_type_id);
          return (
            <div className="damage-item" key={idx}>
              <div className="damage-item-header">
                <div className="form-group" style={{ marginBottom: 0, flex: 1, marginRight: 12 }}>
                  <label>Damage Type</label>
                  <select value={item.damage_type_id || ''} onChange={e => setDamageTypeForItem(idx, Number(e.target.value))}>
                    <option value="">Select damage type…</option>
                    {damageTypes.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                <button type="button" className="btn btn-danger btn-sm" style={{ marginTop: 18 }} onClick={() => removeDamageItem(idx)}>
                  Remove
                </button>
              </div>

              {dt && dt.parts.length > 0 && (
                <>
                  <label style={{ marginBottom: 6, display: 'block' }}>Parts Affected</label>
                  <div className="parts-grid">
                    {dt.parts.map(part => {
                      const isChecked = item.selectedParts.some(p => p.part_id === part.id);
                      const sp = item.selectedParts.find(p => p.part_id === part.id);
                      return (
                        <div key={part.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <label className={`part-check${isChecked ? ' checked' : ''}`} onClick={() => togglePart(idx, part.id)}>
                            <input type="checkbox" checked={isChecked} onChange={() => togglePart(idx, part.id)} onClick={e => e.stopPropagation()} />
                            {part.name}
                          </label>
                          {isChecked && sp && (
                            <div className="action-radios">
                              <label className="radio-option">
                                <input type="radio" name={`action-${idx}-${part.id}`} value="replaced" checked={sp.action === 'replaced'} onChange={() => setPartAction(idx, part.id, 'replaced')} />
                                Replaced
                              </label>
                              <label className="radio-option">
                                <input type="radio" name={`action-${idx}-${part.id}`} value="repaired" checked={sp.action === 'repaired'} onChange={() => setPartAction(idx, part.id, 'repaired')} />
                                Repaired
                              </label>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
              {dt && dt.parts.length === 0 && (
                <div style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 8 }}>
                  No parts configured for this damage type — add them in Admin.
                </div>
              )}
            </div>
          );
        })}

        <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Saving…' : 'Save Repair Log'}
          </button>
        </div>
      </form>
    </div>
  );
}
