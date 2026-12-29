import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, ShieldCheck, ClipboardCheck, Clock, AlertTriangle } from 'lucide-react';
import { revenueApi } from '../../services/revenueApi';
import { useBodyScrollLock } from '../../lib/overlayLock';
import { isAdminRole } from '../../lib/roles';
import {
  CATEGORY_OPTIONS, PAYMENT_METHODS, fmtTzs, methodLabel, pick,
} from './revenueShared';

function instructionFields(cfg) {
  if (!cfg) return [];
  const fields = [];
  const add = (label, value) => { if (value) fields.push([label, value]); };
  add('Account name', cfg.accountName);
  add('Phone number', cfg.phone);
  add('Bank', cfg.bankName);
  add('Account number', cfg.accountNumber);
  add('Branch', cfg.branch);
  add('Office address', cfg.officeAddress);
  add('Contact phone', cfg.contactPhone);
  return fields;
}

/**
 * Manual payment request flow shared by vendors and customers.
 * Step 1 creates a payment request (awaiting_details) and shows configured
 * instructions. Step 2 submits a transaction reference (pending_verification).
 * This modal never claims a payment is confirmed or activates a package.
 */
export default function PaymentRequestModal({
  open, onClose, pkg, targetKind, vendor = null, user = null, language = 'en',
  existingRequest = null, onDone,
}) {
  const isSw = language === 'sw';
  const [step, setStep] = useState('choose');
  const [method, setMethod] = useState('mpesa');
  const [form, setForm] = useState({
    placement: 'homepage', category: vendor?.category || 'wapambaji',
    advertiserName: vendor?.name || user?.name || '',
    advertiserContact: vendor?.contact || user?.phone || '',
    advertiserEmail: user?.email || '',
    title: '', description: '',
    eventDate: '', location: '', guests: '', notes: '',
  });
  const [requestData, setRequestData] = useState(null);
  const [instructions, setInstructions] = useState(null);
  const [payer, setPayer] = useState({
    payerName: user?.name || '', payerPhone: user?.phone || '',
    txnRef: '', accountName: '', payerAccount: '', paidAt: '', note: '',
  });
  const [screenshot, setScreenshot] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useBodyScrollLock(open, onClose);

  // Keep the latest request in a ref so a parent refresh after creating the
  // request (which gives vendor/user new object identities) cannot reset the
  // modal from the instructions step back to step 1.
  const existingRef = useRef(existingRequest);
  existingRef.current = existingRequest;
  const existingRequestId = existingRequest?.id || '';
  const vendorCategory = vendor?.category || '';
  const vendorName = vendor?.name || '';
  const vendorContact = vendor?.contact || '';
  const userName = user?.name || '';
  const userPhone = user?.phone || '';
  const userEmail = user?.email || '';

  useEffect(() => {
    if (!open) return;
    const initialRequest = existingRef.current;
    setError('');
    setBusy(false);
    setMethod(initialRequest?.method || 'mpesa');
    setForm({
      placement: 'homepage', category: vendorCategory || 'wapambaji',
      advertiserName: vendorName || userName || '',
      advertiserContact: vendorContact || userPhone || '',
      advertiserEmail: userEmail || '',
      title: '', description: '',
      eventDate: '', location: '', guests: '', notes: '',
    });
    setPayer({
      payerName: initialRequest?.payerName || userName || '',
      payerPhone: initialRequest?.payerPhone || userPhone || '',
      txnRef: '', accountName: '', payerAccount: '', paidAt: '', note: '',
    });
    setScreenshot('');
    if (initialRequest) {
      setRequestData(initialRequest);
      setInstructions(initialRequest.instructions || initialRequest.instructionsSnapshot || null);
      setStep('instructions');
    } else {
      setRequestData(null);
      setInstructions(null);
      setStep('choose');
    }
  }, [open, existingRequestId, vendorCategory, vendorName, vendorContact, userName, userPhone, userEmail]);

  const fields = useMemo(() => instructionFields(instructions), [instructions]);

  if (!open) return null;

  const title = pkg?.name ? pick(pkg.name, language) : (isSw ? 'Ombi la malipo' : 'Payment request');
  const amount = requestData?.amountTzs ?? pkg?.priceTzs ?? 0;

  const buildTargetData = () => {
    if (targetKind === 'featured' || pkg?.kind === 'featured') {
      return { placement: form.placement, category: form.placement === 'category' ? form.category : '' };
    }
    if (targetKind === 'advertising' || pkg?.kind === 'advertising') {
      return {
        advertiserName: form.advertiserName, advertiserContact: form.advertiserContact,
        advertiserEmail: form.advertiserEmail, title: form.title, description: form.description,
        placement: form.placement === 'category' ? 'category' : (pkg?.defaultPlacement || 'homepage_banner'),
        category: form.category,
      };
    }
    if (targetKind === 'planning_service' || pkg?.kind === 'planning_service') {
      return {
        eventDate: form.eventDate, location: form.location,
        guests: form.guests, notes: form.notes,
      };
    }
    return { mode: 'new' };
  };

  const createRequest = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await revenueApi.createPaymentRequest({
        packageId: pkg.id,
        method,
        targetData: buildTargetData(),
      });
      setRequestData(res.paymentRequest);
      setInstructions(res.paymentInstructions || res.paymentRequest.instructions || null);
      setPayer(prev => ({
        ...prev,
        payerName: res.paymentRequest.payerName || prev.payerName,
        payerPhone: res.paymentRequest.payerPhone || prev.payerPhone,
      }));
      setStep('instructions');
      if (onDone) onDone(res.paymentRequest);
    } catch (err) {
      setError(err.message || (isSw ? 'Imeshindikana kuunda ombi la malipo.' : 'Could not create the payment request.'));
    }
    setBusy(false);
  };

  const submitReference = async (e) => {
    e.preventDefault();
    if (busy || !requestData) return;
    if (!payer.payerName.trim() || payer.txnRef.trim().length < 3) {
      setError(isSw ? 'Weka jina la mlipaji na kumbukumbu halali ya muamala.' : 'Enter the payer name and a valid transaction reference.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await revenueApi.submitReference(requestData.id, {
        payerName: payer.payerName.trim(),
        payerPhone: payer.payerPhone.trim(),
        txnRef: payer.txnRef.trim(),
        screenshot: screenshot || undefined,
        paymentDetails: {
          accountName: payer.accountName.trim(),
          payerAccount: payer.payerAccount.trim(),
          paidAt: payer.paidAt,
          note: payer.note.trim(),
        },
      });
      setRequestData(res.paymentRequest);
      setStep('submitted');
      if (onDone) onDone(res.paymentRequest);
    } catch (err) {
      setError(err.message || (isSw ? 'Imeshindikana kutuma kumbukumbu ya malipo.' : 'Could not submit the payment reference.'));
    }
    setBusy(false);
  };

  const cancelDraft = async () => {
    if (!requestData || requestData.status !== 'awaiting_details') { onClose(); return; }
    if (!window.confirm(isSw ? 'Ghairi ombi hili la malipo?' : 'Cancel this payment request?')) return;
    setBusy(true); setError('');
    try {
      await revenueApi.cancelPaymentRequest(requestData.id);
      if (onDone) onDone(null);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not cancel.');
    }
    setBusy(false);
  };

  return (
    <div className="rev-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        className="rev-modal glass-slab glass-frosted-optical"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rev-pay-modal-title"
      >
        <div className="rev-modal-head">
          <div>
            <span className="rev-kicker">
              {step === 'choose'
                ? (isSw ? 'Hatua 1 ya 2: Chagua njia ya malipo' : 'Step 1 of 2: Choose payment method')
                : step === 'instructions'
                  ? (isSw ? 'Hatua 2 ya 2: Tuma kumbukumbu ya malipo' : 'Step 2 of 2: Submit payment reference')
                  : (isSw ? 'Ombi limewasilishwa' : 'Request submitted')}
            </span>
            <h2 id="rev-pay-modal-title">{title}</h2>
            <div className="rev-modal-amount">{fmtTzs(amount)}</div>
          </div>
          <button type="button" className="rev-icon-btn" onClick={onClose} aria-label={isSw ? 'Funga' : 'Close'}>
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="rev-error" role="alert">
            <AlertTriangle size={15} />
            <span>{error}</span>
          </div>
        )}

        {step === 'choose' && pkg && (
          <form onSubmit={createRequest} className="rev-modal-body">
            {pkg.kind === 'featured' && (
              <div className="rev-form-grid">
                <div className="mktg-field">
                  <label htmlFor="rev-featured-placement">{isSw ? 'Aina ya nafasi' : 'Placement type'}</label>
                  <select
                    id="rev-featured-placement"
                    value={form.placement}
                    onChange={e => setForm({ ...form, placement: e.target.value })}
                  >
                    <option value="homepage">{isSw ? 'Ukurasa wa nyumbani' : 'Homepage featured'}</option>
                    <option value="category">{isSw ? 'Kategoria maalum' : 'Category featured'}</option>
                  </select>
                </div>
                {form.placement === 'category' && (
                  <div className="mktg-field">
                    <label htmlFor="rev-featured-category">{isSw ? 'Kategoria *' : 'Category *'}</label>
                    <select
                      id="rev-featured-category"
                      value={form.category}
                      onChange={e => setForm({ ...form, category: e.target.value })}
                    >
                      {CATEGORY_OPTIONS.map(c => (
                        <option key={c.id} value={c.id}>{isSw ? c.sw : c.en}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {pkg.kind === 'advertising' && (
              <div className="rev-form-grid">
                <div className="mktg-field">
                  <label htmlFor="rev-ad-name">{isSw ? 'Jina la mtangazaji *' : 'Advertiser name *'}</label>
                  <input id="rev-ad-name" type="text" required value={form.advertiserName} onChange={e => setForm({ ...form, advertiserName: e.target.value })} />
                </div>
                <div className="mktg-field">
                  <label htmlFor="rev-ad-contact">{isSw ? 'Mawasiliano (simu/barua pepe) *' : 'Contact (phone or email) *'}</label>
                  <input id="rev-ad-contact" type="text" required value={form.advertiserContact} onChange={e => setForm({ ...form, advertiserContact: e.target.value })} />
                </div>
                <div className="mktg-field">
                  <label htmlFor="rev-ad-email">{isSw ? 'Barua pepe' : 'Email'}</label>
                  <input id="rev-ad-email" type="email" value={form.advertiserEmail} onChange={e => setForm({ ...form, advertiserEmail: e.target.value })} />
                </div>
                <div className="mktg-field">
                  <label htmlFor="rev-ad-title">{isSw ? 'Kichwa cha tangazo *' : 'Campaign title *'}</label>
                  <input id="rev-ad-title" type="text" required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
                </div>
                <div className="mktg-field rev-span-2">
                  <label htmlFor="rev-ad-desc">{isSw ? 'Maelezo ya tangazo' : 'Campaign description'}</label>
                  <textarea id="rev-ad-desc" rows="2" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
                </div>
                <div className="mktg-field">
                  <label htmlFor="rev-ad-category">{isSw ? 'Kategoria (hiari)' : 'Category (optional)'}</label>
                  <select id="rev-ad-category" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
                    <option value="">{isSw ? 'Zote' : 'All categories'}</option>
                    {CATEGORY_OPTIONS.map(c => <option key={c.id} value={c.id}>{isSw ? c.sw : c.en}</option>)}
                  </select>
                </div>
                <div className="mktg-field">
                  <label htmlFor="rev-ad-placement">{isSw ? 'Mahali pa tangazo' : 'Ad placement'}</label>
                  <select id="rev-ad-placement" value={form.placement} onChange={e => setForm({ ...form, placement: e.target.value })}>
                    <option value={pkg.defaultPlacement || 'homepage_banner'}>{pkg.defaultPlacement || 'homepage_banner'}</option>
                    <option value="category">{isSw ? 'Kategoria' : 'category'}</option>
                  </select>
                </div>
              </div>
            )}

            {pkg.kind === 'planning_service' && (
              <div className="rev-form-grid">
                <div className="mktg-field">
                  <label htmlFor="rev-plan-date">{isSw ? 'Tarehe ya sherehe' : 'Event date'}</label>
                  <input id="rev-plan-date" type="date" value={form.eventDate} onChange={e => setForm({ ...form, eventDate: e.target.value })} />
                </div>
                <div className="mktg-field">
                  <label htmlFor="rev-plan-location">{isSw ? 'Mahali' : 'Location'}</label>
                  <input id="rev-plan-location" type="text" value={form.location} onChange={e => setForm({ ...form, location: e.target.value })} />
                </div>
                <div className="mktg-field">
                  <label htmlFor="rev-plan-guests">{isSw ? 'Idadi ya wageni' : 'Estimated guests'}</label>
                  <input id="rev-plan-guests" type="number" min="0" value={form.guests} onChange={e => setForm({ ...form, guests: e.target.value })} />
                </div>
                <div className="mktg-field rev-span-2">
                  <label htmlFor="rev-plan-notes">{isSw ? 'Maelezo ya ziada' : 'Additional notes'}</label>
                  <textarea id="rev-plan-notes" rows="2" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
                </div>
              </div>
            )}

            <fieldset className="rev-fieldset">
              <legend>{isSw ? 'Njia ya malipo' : 'Payment method'}</legend>
              <div className="rev-method-grid" role="radiogroup" aria-label={isSw ? 'Njia ya malipo' : 'Payment method'}>
                {(isAdminRole(user?.globalRole)
                  ? PAYMENT_METHODS
                  : PAYMENT_METHODS.filter(m => m.id !== 'cash')
                ).map(m => (
                  <label key={m.id} className={`rev-method-option${method === m.id ? ' is-selected' : ''}`}>
                    <input
                      type="radio"
                      name="rev-method"
                      value={m.id}
                      checked={method === m.id}
                      onChange={() => setMethod(m.id)}
                    />
                    <span>{pick(m.label, language)}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <p className="rev-note">
              <ShieldCheck size={14} /> {isSw
                ? 'Mfumo huunda ombi la malipo kwanza. Huduma haiwezi kuanza mpaka msimamizi wa MY DAY athibitishe malipo yako.'
                : 'The system creates a payment request first. No paid service activates until a MY DAY administrator verifies your payment.'}
            </p>

            <div className="rev-modal-actions">
              <button type="button" className="mktg-btn mktg-btn--ghost" onClick={onClose} disabled={busy}>
                {isSw ? 'Ghairi' : 'Cancel'}
              </button>
              <button type="submit" className="mktg-btn" disabled={busy}>
                {busy ? (isSw ? 'Inaunda…' : 'Creating…') : (isSw ? 'Endelea kwa maelekezo ya malipo' : 'Continue to payment instructions')}
              </button>
            </div>
          </form>
        )}

        {step === 'instructions' && requestData && (
          <div className="rev-modal-body">
            <div className="rev-instructions-card">
              <div className="rev-instructions-title">
                {isSw ? 'Maelekezo ya malipo' : 'Payment instructions'} — {methodLabel(requestData.method, language)}
              </div>
              {fields.length > 0 ? (
                <dl className="rev-instruction-list">
                  {fields.map(([label, value]) => (
                    <div key={label}>
                      <dt>{isSw ? ({
                        'Account name': 'Jina la akaunti', 'Phone number': 'Namba ya simu', Bank: 'Benki',
                        'Account number': 'Namba ya akaunti', Branch: 'Tawi', 'Office address': 'Anwani ya ofisi',
                        'Contact phone': 'Simu ya mawasiliano',
                      }[label] || label) : label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="rev-note">{isSw ? 'Maelezo ya akaunti hayajawekwa. Wasiliana na MY DAY.' : 'Account details are not configured yet. Contact MY DAY.'}</p>
              )}
              {pick(instructions?.instructions, language) && (
                <p className="rev-instruction-text">{pick(instructions?.instructions, language)}</p>
              )}
              <p className="rev-reference-line">
                {isSw ? 'Kumbukumbu ya ombi:' : 'Request reference:'} <strong>{requestData.id}</strong>
                {' · '}{isSw ? 'Kiasi:' : 'Amount:'} <strong>{fmtTzs(requestData.amountTzs)}</strong>
              </p>
            </div>

            <form onSubmit={submitReference} className="rev-form-grid">
              <div className="mktg-field">
                <label htmlFor="rev-payer-name">{isSw ? 'Jina la mlipaji *' : 'Payer name *'}</label>
                <input id="rev-payer-name" type="text" required value={payer.payerName} onChange={e => setPayer({ ...payer, payerName: e.target.value })} />
              </div>
              <div className="mktg-field">
                <label htmlFor="rev-payer-phone">{isSw ? 'Simu ya mlipaji' : 'Payer phone'}</label>
                <input id="rev-payer-phone" type="tel" value={payer.payerPhone} onChange={e => setPayer({ ...payer, payerPhone: e.target.value })} />
              </div>
              <div className="mktg-field rev-span-2">
                <label htmlFor="rev-txn-ref">{isSw ? 'Kumbukumbu ya muamala *' : 'Transaction reference *'}</label>
                <input id="rev-txn-ref" type="text" required minLength={3} value={payer.txnRef} onChange={e => setPayer({ ...payer, txnRef: e.target.value })} placeholder={isSw ? 'Mfano: MP260101ABC123' : 'e.g. MP260101ABC123'} />
              </div>
              <div className="mktg-field">
                <label htmlFor="rev-account-name">{isSw ? 'Jina la akaunti iliyotuma' : 'Sending account name'}</label>
                <input id="rev-account-name" type="text" value={payer.accountName} onChange={e => setPayer({ ...payer, accountName: e.target.value })} />
              </div>
              <div className="mktg-field">
                <label htmlFor="rev-payer-account">{isSw ? 'Namba iliyotuma' : 'Sending account / phone'}</label>
                <input id="rev-payer-account" type="text" value={payer.payerAccount} onChange={e => setPayer({ ...payer, payerAccount: e.target.value })} />
              </div>
              <div className="mktg-field">
                <label htmlFor="rev-paid-at">{isSw ? 'Tarehe ya malipo' : 'Payment date'}</label>
                <input id="rev-paid-at" type="date" value={payer.paidAt} onChange={e => setPayer({ ...payer, paidAt: e.target.value })} />
              </div>
              <div className="mktg-field">
                <label htmlFor="rev-pay-note">{isSw ? 'Maelezo (hiari)' : 'Note (optional)'}</label>
                <input id="rev-pay-note" type="text" value={payer.note} onChange={e => setPayer({ ...payer, note: e.target.value })} />
              </div>
              <div className="mktg-field rev-span-2">
                <label htmlFor="rev-pay-screenshot">{isSw ? 'Picha ya uthibitisho (hiari)' : 'Payment confirmation screenshot (optional)'}</label>
                <input
                  id="rev-pay-screenshot"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) { setScreenshot(''); return; }
                    const reader = new FileReader();
                    reader.onload = () => setScreenshot(String(reader.result || ''));
                    reader.readAsDataURL(file);
                  }}
                />
                {screenshot && (
                  <img src={screenshot} alt={isSw ? 'Picha ya uthibitisho' : 'Payment confirmation'} style={{ maxWidth: '100%', maxHeight: 160, marginTop: '0.5rem', borderRadius: 8 }} />
                )}
              </div>

              <div className="rev-span-2 rev-modal-actions">
                <button type="button" className="mktg-btn mktg-btn--ghost" onClick={cancelDraft} disabled={busy}>
                  {isSw ? 'Ghairi ombi' : 'Cancel request'}
                </button>
                <button type="submit" className="mktg-btn" disabled={busy}>
                  {busy ? (isSw ? 'Inatuma…' : 'Submitting…') : (isSw ? 'Wasilisha kwa uthibitishaji' : 'Submit for verification')}
                </button>
              </div>
            </form>
            <p className="rev-note">
              <Clock size={14} /> {isSw
                ? 'Baada ya kuwasilisha, malipo yako yatakuwa "Inasubiri uthibitishaji". Huduma itaanza tu baada ya msimamizi kuidhinisha.'
                : 'After you submit, your payment becomes "Pending verification". The service activates only after an administrator approves it.'}
            </p>
          </div>
        )}

        {step === 'submitted' && requestData && (
          <div className="rev-modal-body rev-submitted">
            <div className="rev-submitted-icon"><ClipboardCheck size={30} /></div>
            <span className="rev-badge" style={{ color: '#b45309', borderColor: '#b4530955', background: '#b4530914' }}>
              <Clock size={13} /> {isSw ? 'Inasubiri uthibitishaji' : 'Pending verification'}
            </span>
            <h3>{isSw ? 'Kumbukumbu yako ya malipo imepokelewa' : 'Your payment reference was received'}</h3>
            <p>
              {isSw
                ? `Tumepokea kumbukumbu ${requestData.txnRef} kwa ajili ya ombi ${requestData.id}. Timu ya MY DAY itathibitisha malipo kabla ya kuanzisha huduma.`
                : `We received reference ${requestData.txnRef} for request ${requestData.id}. The MY DAY team will verify the payment before activating the service.`}
            </p>
            <button type="button" className="mktg-btn" onClick={onClose}>{isSw ? 'Funga' : 'Close'}</button>
          </div>
        )}
      </div>
    </div>
  );
}
