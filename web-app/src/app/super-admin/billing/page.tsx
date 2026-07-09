'use client';

import React, { useState, useEffect } from 'react';
import { 
  Receipt, 
  Search, 
  CreditCard, 
  RotateCcw, 
  Plus, 
  Percent, 
  X, 
  Calendar, 
  User, 
  RefreshCw,
  Clock,
  ArrowUpRight,
  TrendingUp,
  FileSpreadsheet
} from 'lucide-react';

interface Invoice {
  id: string;
  hotel_id: string;
  hotel_name: string;
  invoice_number: string;
  amount: string;
  tax_amount: string;
  discount_amount: string;
  total_amount: string;
  status: string;
  gst_rate: string;
  billing_period_start: string;
  billing_period_end: string;
  created_at: string;
}

interface BillingTransaction {
  id: string;
  hotel_id: string;
  hotel_name: string;
  invoice_id: string | null;
  invoice_number: string | null;
  amount: string;
  transaction_type: string;
  status: string;
  payment_method: string | null;
  transaction_id: string | null;
  metadata: any;
  created_at: string;
}

interface HotelDropdown {
  id: string;
  name: string;
}

export default function BillingManagement() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [transactions, setTransactions] = useState<BillingTransaction[]>([]);
  const [hotels, setHotels] = useState<HotelDropdown[]>([]);
  
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Modal control
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showCouponModal, setShowCouponModal] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);

  // Form states
  const [selectedHotelId, setSelectedHotelId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [discountInput, setDiscountInput] = useState('0.00');
  const [couponInput, setCouponInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Stripe');
  const [transactionIdInput, setTransactionIdInput] = useState('');
  const [actionReason, setActionReason] = useState('');

  // Fetch billing metrics
  const fetchBillingData = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/super-admin/billing?search=${search}`);
      if (!res.ok) throw new Error('Failed to load SaaS billing records');
      const data = await res.json();
      setInvoices(data.invoices);
      setTransactions(data.transactions);

      // Load active hotels list for the invoice dropdown
      const hotelsRes = await fetch('/api/super-admin/hotels?limit=100');
      if (hotelsRes.ok) {
        const hotelsData = await hotelsRes.json();
        setHotels(hotelsData.hotels.map((h: any) => ({ id: h.id, name: h.name })));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBillingData();
  }, [search, refreshTrigger]);

  const triggerRefresh = () => {
    setRefreshTrigger(prev => prev + 1);
  };

  // Submit operations POST
  const handleSubmitAction = async (actionType: string, bodyPayload: Record<string, any>) => {
    setActionLoading(true);
    try {
      const res = await fetch('/api/super-admin/billing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: actionType,
          reason: actionReason || 'Manual SaaS billing adjustment',
          ...bodyPayload
        })
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Operation failed');
      }

      alert('Billing adjustment recorded successfully.');
      setShowInvoiceModal(false);
      setShowPaymentModal(false);
      setShowCouponModal(false);
      setSelectedInvoice(null);
      
      // Reset inputs
      setSelectedHotelId('');
      setAmountInput('');
      setDiscountInput('0.00');
      setCouponInput('');
      setTransactionIdInput('');
      setActionReason('');

      triggerRefresh();
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Billing & Subscriptions</h2>
          <p className="text-sm text-neutral-500">Monitor SaaS revenue flows, issue refunds, record manual payments, and apply coupons.</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => setShowInvoiceModal(true)}
            className="flex items-center gap-2 bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4.5 py-2 text-sm font-semibold hover:opacity-90 transition-all shadow-xs"
          >
            <Plus className="h-4 w-4" />
            Create Invoice
          </button>
          <button
            onClick={() => setShowCouponModal(true)}
            className="flex items-center gap-2 border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 rounded-xl px-4.5 py-2 text-sm font-semibold hover:bg-neutral-50 transition-all shadow-xs"
          >
            <Percent className="h-4 w-4" />
            Apply Coupon
          </button>
          <button
            onClick={() => {
              if (confirm('Run subscription lifecycle manager to bill expiring tenants and suspend overdue ones?')) {
                handleSubmitAction('process-subscriptions', {});
              }
            }}
            disabled={actionLoading}
            className="flex items-center gap-2 border border-neutral-200 dark:border-neutral-800 bg-amber-500 hover:bg-amber-600 text-neutral-950 rounded-xl px-4.5 py-2 text-sm font-semibold transition-all shadow-xs disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" />
            Process Subscriptions
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">Total Billed Invoices</span>
          <p className="text-2xl font-extrabold tracking-tight mt-2 text-neutral-900 dark:text-white">
            ₹{invoices.reduce((acc, inv) => acc + parseFloat(inv.total_amount || '0'), 0).toLocaleString()}
          </p>
          <p className="text-xs text-neutral-500 mt-1 font-medium flex items-center gap-1">
            <TrendingUp className="h-3.5 w-3.5 text-green-500" /> GST included at standard 18%
          </p>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">Paid Collections</span>
          <p className="text-2xl font-extrabold tracking-tight mt-2 text-green-600 dark:text-green-400">
            ₹{invoices.filter(inv => inv.status === 'paid').reduce((acc, inv) => acc + parseFloat(inv.total_amount || '0'), 0).toLocaleString()}
          </p>
          <p className="text-xs text-neutral-500 mt-1">Cleared invoice revenue</p>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">Outstanding Unpaid</span>
          <p className="text-2xl font-extrabold tracking-tight mt-2 text-amber-600 dark:text-amber-400">
            ₹{invoices.filter(inv => inv.status === 'unpaid').reduce((acc, inv) => acc + parseFloat(inv.total_amount || '0'), 0).toLocaleString()}
          </p>
          <p className="text-xs text-neutral-500 mt-1">Invoices pending collection</p>
        </div>
      </div>

      {/* Invoice list table */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold uppercase tracking-wider text-neutral-400">SaaS Platform Invoices</h3>
          <div className="relative max-w-xs w-full">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
            <input
              type="text"
              placeholder="Search invoice number, hotel..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-1.5 border border-neutral-200 dark:border-neutral-800 rounded-lg bg-neutral-50 dark:bg-neutral-950 text-xs focus:outline-hidden"
            />
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/50 text-xs font-bold text-neutral-500 uppercase">
                  <th className="px-6 py-4">Invoice #</th>
                  <th className="px-6 py-4">Hotel Properties</th>
                  <th className="px-6 py-4">Taxable Amt</th>
                  <th className="px-6 py-4">Discount / Tax</th>
                  <th className="px-6 py-4">Total Billed</th>
                  <th className="px-6 py-4 text-center">Status</th>
                  <th className="px-6 py-4">Period Scopes</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="text-center py-10 text-neutral-400">
                      <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2" /> Loading invoices...
                    </td>
                  </tr>
                ) : invoices.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-10 text-neutral-450">No invoices generated yet.</td>
                  </tr>
                ) : (
                  invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-neutral-50/40 dark:hover:bg-neutral-850/40 transition-colors">
                      <td className="px-6 py-4 font-mono font-semibold text-neutral-900 dark:text-white">{inv.invoice_number}</td>
                      <td className="px-6 py-4 font-semibold text-neutral-900 dark:text-neutral-200">{inv.hotel_name}</td>
                      <td className="px-6 py-4">₹{parseFloat(inv.amount).toLocaleString()}</td>
                      <td className="px-6 py-4 text-xs space-y-0.5 text-neutral-500">
                        <span>Disc: -₹{parseFloat(inv.discount_amount).toLocaleString()}</span>
                        <span className="block">GST: +₹{parseFloat(inv.tax_amount).toLocaleString()}</span>
                      </td>
                      <td className="px-6 py-4 font-bold text-neutral-900 dark:text-white">₹{parseFloat(inv.total_amount).toLocaleString()}</td>
                      <td className="px-6 py-4 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold uppercase ${
                          inv.status === 'paid' 
                            ? 'bg-green-100 text-green-800 dark:bg-green-950/40 dark:text-green-400' 
                            : inv.status === 'unpaid'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400'
                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-450'
                        }`}>
                          {inv.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-xs text-neutral-400 font-mono space-y-0.5">
                        <span>Start: {new Date(inv.billing_period_start).toLocaleDateString()}</span>
                        <span className="block">End: {new Date(inv.billing_period_end).toLocaleDateString()}</span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        {inv.status === 'unpaid' && (
                          <button
                            onClick={() => { setSelectedInvoice(inv); setShowPaymentModal(true); }}
                            className="bg-neutral-900 hover:opacity-90 text-white dark:bg-white dark:text-neutral-950 rounded-lg px-3 py-1 text-xs font-semibold flex items-center gap-1.5 ml-auto"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            Record Pay
                          </button>
                        )}
                        {inv.status === 'paid' && (
                          <button
                            onClick={() => {
                              if (confirm('Are you sure you want to issue a refund against this invoice?')) {
                                setSelectedInvoice(inv);
                                handleSubmitAction('process-refund', { invoiceId: inv.id, amount: inv.total_amount });
                              }
                            }}
                            className="text-rose-600 hover:text-rose-700 text-xs font-semibold flex items-center gap-1 ml-auto"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Refund
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Transactions list */}
      <section className="space-y-4">
        <h3 className="text-sm font-bold uppercase tracking-wider text-neutral-400">Transactions Log History</h3>
        
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/50 text-xs font-bold text-neutral-500 uppercase">
                  <th className="px-6 py-4">Transaction ID</th>
                  <th className="px-6 py-4">Hotel</th>
                  <th className="px-6 py-4">Billed Inv</th>
                  <th className="px-6 py-4">Amount Flow</th>
                  <th className="px-6 py-4">Type</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4">Method / TX Ref</th>
                  <th className="px-6 py-4">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="text-center py-10 text-neutral-400">
                      <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2" /> Loading logs...
                    </td>
                  </tr>
                ) : transactions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-10 text-neutral-450">No transaction logs available.</td>
                  </tr>
                ) : (
                  transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-neutral-50/40 dark:hover:bg-neutral-850/40 transition-colors">
                      <td className="px-6 py-4 font-mono text-xs text-neutral-500 truncate max-w-[120px]" title={tx.id}>{tx.id}</td>
                      <td className="px-6 py-4 font-semibold text-neutral-900 dark:text-neutral-200">{tx.hotel_name}</td>
                      <td className="px-6 py-4 font-mono text-xs">{tx.invoice_number || 'N/A'}</td>
                      <td className={`px-6 py-4 font-bold ${parseFloat(tx.amount) < 0 ? 'text-rose-600' : 'text-green-600'}`}>
                        ₹{parseFloat(tx.amount).toLocaleString()}
                      </td>
                      <td className="px-6 py-4 capitalize font-semibold">{tx.transaction_type.replace('_', ' ')}</td>
                      <td className="px-6 py-4">
                        <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold capitalize ${
                          tx.status === 'completed' 
                            ? 'bg-green-50 text-green-700 dark:bg-green-950/40' 
                            : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40'
                        }`}>
                          {tx.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-xs space-y-0.5">
                        <span className="block font-medium">{tx.payment_method || 'System'}</span>
                        {tx.transaction_id && <span className="block font-mono text-neutral-450 text-[10px] truncate max-w-[150px]">{tx.transaction_id}</span>}
                      </td>
                      <td className="px-6 py-4 text-xs text-neutral-400 font-mono">{new Date(tx.created_at).toLocaleString()}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ========================================== */}
      {/* 1. CREATE INVOICE MODAL                    */}
      {/* ========================================== */}
      {showInvoiceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-4">
              <h3 className="text-lg font-bold">Generate SaaS Invoice</h3>
              <button onClick={() => setShowInvoiceModal(false)} className="text-neutral-400"><X className="h-5 w-5" /></button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-400 block">Target Hotel</label>
                <select
                  value={selectedHotelId}
                  onChange={(e) => setSelectedHotelId(e.target.value)}
                  className="w-full border border-neutral-200 dark:border-neutral-800 rounded-xl p-2.5 text-sm bg-neutral-50 dark:bg-neutral-950"
                >
                  <option value="">Select Hotel...</option>
                  {hotels.map(h => (
                    <option key={h.id} value={h.id}>{h.name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Base Amount (₹)</label>
                  <input
                    type="number"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="e.g. 5000"
                    className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Discount (₹)</label>
                  <input
                    type="number"
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    placeholder="e.g. 1000"
                    className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider block">Auditable Reason</label>
                <input
                  type="text"
                  placeholder="Justification reason (required)..."
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  className="w-full px-3.5 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-neutral-100 dark:border-neutral-800 pt-4">
              <button onClick={() => setShowInvoiceModal(false)} className="border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-sm font-semibold">Cancel</button>
              <button
                onClick={() => handleSubmitAction('create-invoice', {
                  hotelId: selectedHotelId,
                  amount: amountInput,
                  discountAmount: discountInput
                })}
                disabled={actionLoading || !selectedHotelId || !amountInput || !actionReason}
                className="bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4.5 py-2 text-sm font-semibold hover:opacity-90 disabled:opacity-50"
              >
                Create Invoice
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* 2. RECORD PAYMENT MODAL                    */}
      {/* ========================================== */}
      {showPaymentModal && selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-4">
              <h3 className="text-lg font-bold">Record Invoice Payment</h3>
              <button onClick={() => { setShowPaymentModal(false); setSelectedInvoice(null); }} className="text-neutral-400"><X className="h-5 w-5" /></button>
            </div>

            <div className="space-y-4">
              <p className="text-xs text-neutral-500">Recording payment against invoice <strong>{selectedInvoice.invoice_number}</strong> for <strong>{selectedInvoice.hotel_name}</strong>. Total billed: <strong>₹{parseFloat(selectedInvoice.total_amount).toLocaleString()}</strong></p>
              
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Payment Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full border border-neutral-200 dark:border-neutral-800 rounded-xl p-2.5 text-sm bg-neutral-50 dark:bg-neutral-950"
                  >
                    <option value="Stripe">Stripe</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Transaction Reference ID</label>
                  <input
                    type="text"
                    placeholder="ch_xxxxxx or TxNxxxx"
                    value={transactionIdInput}
                    onChange={(e) => setTransactionIdInput(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider block">Auditable Reason</label>
                <input
                  type="text"
                  placeholder="Payment verification reason (required)..."
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  className="w-full px-3.5 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-neutral-100 dark:border-neutral-800 pt-4">
              <button onClick={() => { setShowPaymentModal(false); setSelectedInvoice(null); }} className="border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-sm font-semibold">Cancel</button>
              <button
                onClick={() => handleSubmitAction('record-payment', {
                  invoiceId: selectedInvoice.id,
                  amount: selectedInvoice.total_amount,
                  paymentMethod,
                  transactionId: transactionIdInput
                })}
                disabled={actionLoading || !actionReason}
                className="bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4.5 py-2 text-sm font-semibold hover:opacity-90 disabled:opacity-50"
              >
                Record Payment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* 3. APPLY COUPON MODAL                      */}
      {/* ========================================== */}
      {showCouponModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-4">
              <h3 className="text-lg font-bold">Apply Coupon Code</h3>
              <button onClick={() => setShowCouponModal(false)} className="text-neutral-400"><X className="h-5 w-5" /></button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-400 block">Target Hotel</label>
                <select
                  value={selectedHotelId}
                  onChange={(e) => setSelectedHotelId(e.target.value)}
                  className="w-full border border-neutral-200 dark:border-neutral-800 rounded-xl p-2.5 text-sm bg-neutral-50 dark:bg-neutral-950"
                >
                  <option value="">Select Hotel...</option>
                  {hotels.map(h => (
                    <option key={h.id} value={h.id}>{h.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-400 block">Promo Coupon Code</label>
                <input
                  type="text"
                  placeholder="e.g. WELCOME50 or PLATINUM100"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider block">Auditable Reason</label>
                <input
                  type="text"
                  placeholder="Justification for coupon discount (required)..."
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  className="w-full px-3.5 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-neutral-100 dark:border-neutral-800 pt-4">
              <button onClick={() => setShowCouponModal(false)} className="border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-sm font-semibold">Cancel</button>
              <button
                onClick={() => handleSubmitAction('apply-coupon', {
                  hotelId: selectedHotelId,
                  couponCode: couponInput
                })}
                disabled={actionLoading || !selectedHotelId || !couponInput || !actionReason}
                className="bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4.5 py-2 text-sm font-semibold hover:opacity-90 disabled:opacity-50"
              >
                Apply Coupon
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
