import { useState, useEffect, useCallback } from 'react';
import { adminApi, extractApiErrorMessage } from '@/admin/services/adminApi';
import { ADMIN_UI_MOCK_MODE } from '@/admin/services/dataMode';
import { mockAdminService } from '@/admin/services/mockAdminService';
import type { CafeSettings } from '@/admin/types/admin';
import { ErrorState, LoadingState, PageHeader, ToggleSwitch } from '@/admin/components/ui';
import { Save } from 'lucide-react';

export const SettingsPage = () => {
  const [activeTab, setActiveTab] = useState<'profile' | 'hours' | 'billing' | 'payments' | 'receipt'>('profile');
  const [settings, setSettings] = useState<CafeSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const data = await mockAdminService.getSettings();
        setSettings(data);
      } else {
        const res = await adminApi.getCafeSettings();
        if (!res.success || !res.data?.settings) {
          setError(extractApiErrorMessage(res, 'Failed to load settings'));
          return;
        }
        setSettings(res.data.settings);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setValidationError(null);
    setNotice(null);

    if (!settings.profile.cafeName.trim()) {
      setValidationError('Cafe name is required.');
      setActiveTab('profile');
      return;
    }
    if (settings.billing.taxPercent < 0 || settings.billing.taxPercent > 28) {
      setValidationError('Tax percentage must be between 0% and 28%.');
      setActiveTab('billing');
      return;
    }
    if (settings.payments.acceptUpi && !settings.payments.upiId.trim()) {
      setValidationError('Provide a UPI ID when UPI payments are enabled.');
      setActiveTab('payments');
      return;
    }

    setSaving(true);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const updated = await mockAdminService.updateSettings(settings);
        setSettings(updated);
        setNotice('Settings saved to local preview store (UI-only mode).');
      } else {
        const res = await adminApi.updateCafeSettings({
          cafe_name: settings.profile.cafeName.trim(),
          phone: settings.profile.phone.trim(),
          address: settings.profile.address.trim(),
          gstin: settings.profile.gstin.trim(),
          is_open: settings.hours.isOpen,
          open_time: settings.hours.openTime,
          close_time: settings.hours.closeTime,
          timezone: settings.hours.timezone,
          delivery_radius_km: settings.hours.deliveryRadiusKm,
          tax_percent: settings.billing.taxPercent,
          upi_id: settings.payments.upiId.trim(),
          receipt_header: settings.receipt.headerText.trim(),
          receipt_footer: settings.receipt.footerText.trim(),
        });
        if (!res.success || !res.data?.settings) {
          setValidationError(extractApiErrorMessage(res, 'Failed to save settings'));
          return;
        }
        setSettings(res.data.settings);
        setNotice('Cafe settings saved.');
      }
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Loading cafe settings..." />;
  if (error || !settings) return <ErrorState message={error || 'Unable to load settings'} onRetry={loadSettings} />;

  return (
    <div className="ui-page">
      <PageHeader
        title="Cafe Settings"
        subtitle="Configure cafe profile, operating hours, billing rules, payment options, and receipts"
        actions={
          <button type="submit" form="settings-form" className="ui-btn ui-btn-primary" disabled={saving}>
            <Save size={15} /> {saving ? 'Saving...' : 'Save Changes'}
          </button>
        }
      />

      {notice && (
        <div className="ui-notice-banner success" role="status">
          <span>{notice}</span>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setNotice(null)}>Dismiss</button>
        </div>
      )}

      {validationError && (
        <div className="ui-notice-banner error" role="alert">
          <span>{validationError}</span>
        </div>
      )}

      <div className="ui-tabs" role="tablist" aria-label="Settings sections">
        {[
          { id: 'profile', label: 'Cafe Profile' },
          { id: 'hours', label: 'Opening Hours' },
          { id: 'billing', label: 'Billing' },
          { id: 'payments', label: 'Payments' },
          { id: 'receipt', label: 'Receipt' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`ui-tab ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id as typeof activeTab)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <form id="settings-form" className="ui-card" onSubmit={handleSave} noValidate>
        <div className="ui-card-body">
          {activeTab === 'profile' && (
            <div className="ui-form-grid">
              <div className="ui-field">
                <label className="ui-label" htmlFor="set-name">Cafe Name</label>
                <input
                  id="set-name"
                  className="ui-input"
                  value={settings.profile.cafeName}
                  onChange={(e) => setSettings({ ...settings, profile: { ...settings.profile, cafeName: e.target.value } })}
                />
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="set-tagline">Tagline</label>
                <input
                  id="set-tagline"
                  className="ui-input"
                  value={settings.profile.tagline}
                  onChange={(e) => setSettings({ ...settings, profile: { ...settings.profile, tagline: e.target.value } })}
                />
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="set-phone">Contact Phone</label>
                <input
                  id="set-phone"
                  className="ui-input"
                  value={settings.profile.phone}
                  onChange={(e) => setSettings({ ...settings, profile: { ...settings.profile, phone: e.target.value } })}
                />
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="set-email">Contact Email</label>
                <input
                  id="set-email"
                  type="email"
                  className="ui-input"
                  value={settings.profile.email}
                  onChange={(e) => setSettings({ ...settings, profile: { ...settings.profile, email: e.target.value } })}
                />
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="set-gstin">GSTIN</label>
                <input
                  id="set-gstin"
                  className="ui-input"
                  value={settings.profile.gstin}
                  onChange={(e) => setSettings({ ...settings, profile: { ...settings.profile, gstin: e.target.value } })}
                />
              </div>
              <div className="ui-field full">
                <label className="ui-label" htmlFor="set-address">Cafe Address</label>
                <textarea
                  id="set-address"
                  className="ui-textarea"
                  value={settings.profile.address}
                  onChange={(e) => setSettings({ ...settings, profile: { ...settings.profile, address: e.target.value } })}
                />
              </div>
            </div>
          )}

          {activeTab === 'hours' && (
            <div className="ui-form-grid">
              <div className="ui-field full">
                <ToggleSwitch
                  checked={settings.hours.isOpen}
                  onChange={() => setSettings({ ...settings, hours: { ...settings.hours, isOpen: !settings.hours.isOpen } })}
                  label={settings.hours.isOpen ? 'Cafe is currently accepting orders' : 'Cafe is marked Closed'}
                />
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="set-open">Opening Time</label>
                <input
                  id="set-open"
                  type="time"
                  className="ui-input"
                  value={settings.hours.openTime}
                  onChange={(e) => setSettings({ ...settings, hours: { ...settings.hours, openTime: e.target.value } })}
                />
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="set-close">Closing Time</label>
                <input
                  id="set-close"
                  type="time"
                  className="ui-input"
                  value={settings.hours.closeTime}
                  onChange={(e) => setSettings({ ...settings, hours: { ...settings.hours, closeTime: e.target.value } })}
                />
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="set-tz">Timezone</label>
                <input
                  id="set-tz"
                  className="ui-input"
                  value={settings.hours.timezone}
                  onChange={(e) => setSettings({ ...settings, hours: { ...settings.hours, timezone: e.target.value } })}
                />
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="set-radius">Delivery Radius (km)</label>
                <input
                  id="set-radius"
                  type="number"
                  min="1"
                  max="25"
                  className="ui-input"
                  value={settings.hours.deliveryRadiusKm}
                  onChange={(e) => setSettings({ ...settings, hours: { ...settings.hours, deliveryRadiusKm: Number(e.target.value) || 1 } })}
                />
              </div>
              <div className="ui-field full">
                <label className="ui-checkbox-row">
                  <input
                    type="checkbox"
                    checked={settings.hours.acceptScheduledOrders}
                    onChange={(e) => setSettings({ ...settings, hours: { ...settings.hours, acceptScheduledOrders: e.target.checked } })}
                  />
                  Allow customers to schedule orders in advance
                </label>
              </div>
            </div>
          )}

          {activeTab === 'billing' && (
            <div className="ui-form-grid">
              <div className="ui-field">
                <label className="ui-label" htmlFor="set-prefix">Bill Number Prefix</label>
                <input
                  id="set-prefix"
                  className="ui-input"
                  value={settings.billing.billPrefix}
                  onChange={(e) => setSettings({ ...settings, billing: { ...settings.billing, billPrefix: e.target.value.toUpperCase() } })}
                />
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="set-tax">GST Rate (%)</label>
                <input
                  id="set-tax"
                  type="number"
                  min="0"
                  max="28"
                  step="0.5"
                  className="ui-input"
                  value={settings.billing.taxPercent}
                  onChange={(e) => setSettings({ ...settings, billing: { ...settings.billing, taxPercent: Number(e.target.value) || 0 } })}
                />
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="set-pkg">Delivery Packaging Fee (₹)</label>
                <input
                  id="set-pkg"
                  type="number"
                  min="0"
                  className="ui-input"
                  value={settings.billing.packagingFeePaise / 100}
                  onChange={(e) => setSettings({ ...settings, billing: { ...settings.billing, packagingFeePaise: Math.round((Number(e.target.value) || 0) * 100) } })}
                />
              </div>
              <div className="ui-field" style={{ justifyContent: 'flex-end' }}>
                <label className="ui-checkbox-row">
                  <input
                    type="checkbox"
                    checked={settings.billing.autoRoundTotal}
                    onChange={(e) => setSettings({ ...settings, billing: { ...settings.billing, autoRoundTotal: e.target.checked } })}
                  />
                  Round final bill total to nearest rupee
                </label>
              </div>
            </div>
          )}

          {activeTab === 'payments' && (
            <div className="ui-form-grid">
              <div className="ui-field full">
                <label className="ui-checkbox-row">
                  <input
                    type="checkbox"
                    checked={settings.payments.acceptCash}
                    onChange={(e) => setSettings({ ...settings, payments: { ...settings.payments, acceptCash: e.target.checked } })}
                  />
                  Accept Cash at Counter / Delivery
                </label>
              </div>
              <div className="ui-field full">
                <label className="ui-checkbox-row">
                  <input
                    type="checkbox"
                    checked={settings.payments.acceptUpi}
                    onChange={(e) => setSettings({ ...settings, payments: { ...settings.payments, acceptUpi: e.target.checked } })}
                  />
                  Accept UPI QR Payments
                </label>
              </div>
              <div className="ui-field full">
                <label className="ui-checkbox-row">
                  <input
                    type="checkbox"
                    checked={settings.payments.acceptCard}
                    onChange={(e) => setSettings({ ...settings, payments: { ...settings.payments, acceptCard: e.target.checked } })}
                  />
                  Accept Card Terminal
                </label>
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="set-upi-id">Merchant UPI ID</label>
                <input
                  id="set-upi-id"
                  className="ui-input"
                  value={settings.payments.upiId}
                  onChange={(e) => setSettings({ ...settings, payments: { ...settings.payments, upiId: e.target.value } })}
                />
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="set-upi-name">UPI Display Name</label>
                <input
                  id="set-upi-name"
                  className="ui-input"
                  value={settings.payments.upiDisplayName}
                  onChange={(e) => setSettings({ ...settings, payments: { ...settings.payments, upiDisplayName: e.target.value } })}
                />
              </div>
            </div>
          )}

          {activeTab === 'receipt' && (
            <div className="ui-form-grid">
              <div className="ui-field full">
                <label className="ui-label" htmlFor="set-r-header">Receipt Header Text</label>
                <input
                  id="set-r-header"
                  className="ui-input"
                  value={settings.receipt.headerText}
                  onChange={(e) => setSettings({ ...settings, receipt: { ...settings.receipt, headerText: e.target.value } })}
                />
              </div>
              <div className="ui-field full">
                <label className="ui-label" htmlFor="set-r-footer">Receipt Footer Text</label>
                <input
                  id="set-r-footer"
                  className="ui-input"
                  value={settings.receipt.footerText}
                  onChange={(e) => setSettings({ ...settings, receipt: { ...settings.receipt, footerText: e.target.value } })}
                />
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="set-r-width">Thermal Paper Width</label>
                <select
                  id="set-r-width"
                  className="ui-select"
                  value={settings.receipt.paperWidthMm}
                  onChange={(e) => setSettings({ ...settings, receipt: { ...settings.receipt, paperWidthMm: Number(e.target.value) as 58 | 80 } })}
                >
                  <option value={80}>80 mm (Standard)</option>
                  <option value={58}>58 mm (Compact)</option>
                </select>
              </div>
              <div className="ui-field" style={{ justifyContent: 'center', gap: 10 }}>
                <label className="ui-checkbox-row">
                  <input
                    type="checkbox"
                    checked={settings.receipt.showGstBreakdown}
                    onChange={(e) => setSettings({ ...settings, receipt: { ...settings.receipt, showGstBreakdown: e.target.checked } })}
                  />
                  Show GST breakdown on receipt
                </label>
                <label className="ui-checkbox-row">
                  <input
                    type="checkbox"
                    checked={settings.receipt.showCustomerAddress}
                    onChange={(e) => setSettings({ ...settings, receipt: { ...settings.receipt, showCustomerAddress: e.target.checked } })}
                  />
                  Print customer delivery address
                </label>
              </div>
            </div>
          )}
        </div>
      </form>
    </div>
  );
};
