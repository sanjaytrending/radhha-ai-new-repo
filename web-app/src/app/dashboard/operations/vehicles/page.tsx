'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { Car, Clock, CheckCircle2, AlertTriangle, Wrench, Plus, Fuel, Gauge } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';
import { PageHeader, StatsCards, LoadingSkeleton, EmptyState, SectionCard, SimpleModal, formatDate } from '@/components/operations/shared';

export default function VehiclesPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'fleet' | 'bookings'>('fleet');
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ vehicle_name: '', make: '', model: '', year: '', license_plate: '', vehicle_type: 'sedan', capacity: '4', fuel_type: 'petrol', color: '', notes: '' });

  const fetchData = useCallback(async () => {
    if (!hotelId) return;
    setLoading(true);
    try {
      const [vRes, bRes] = await Promise.all([
        window.fetch(`/api/operations/vehicles?hotel_id=${hotelId}`),
        window.fetch(`/api/operations/vehicles/bookings?hotel_id=${hotelId}`),
      ]);
      const v = await vRes.json(); const b = await bRes.json();
      if (v.success) setVehicles(v.data || []);
      if (b.success) setBookings(b.data || []);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [hotelId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleCreate = async () => {
    try {
      await window.fetch('/api/operations/vehicles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hotel_id: hotelId, ...formData, year: formData.year ? parseInt(formData.year) : null, capacity: parseInt(formData.capacity) }) });
      setShowForm(false);
      setFormData({ vehicle_name: '', make: '', model: '', year: '', license_plate: '', vehicle_type: 'sedan', capacity: '4', fuel_type: 'petrol', color: '', notes: '' });
      fetchData();
    } catch (err) { console.error(err); }
  };

  const available = vehicles.filter(v => v.status === 'available');
  const inUse = vehicles.filter(v => v.status === 'in_use');
  const maintenance = vehicles.filter(v => v.status === 'maintenance');

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader title="Vehicle Management" description="Manage hotel fleet, vehicle bookings, and expenses." onRefresh={fetchData} onAdd={() => setShowForm(true)} addLabel="Add Vehicle" />

      <StatsCards cards={[
        { label: 'Available', value: available.length, icon: <CheckCircle2 className="h-4 w-4" />, color: 'text-emerald-600 dark:text-emerald-400' },
        { label: 'In Use', value: inUse.length, icon: <Car className="h-4 w-4" />, color: 'text-blue-600 dark:text-blue-400' },
        { label: 'Maintenance', value: maintenance.length, icon: <Wrench className="h-4 w-4" />, color: 'text-amber-600 dark:text-amber-400' },
        { label: 'Total', value: vehicles.length, icon: <Gauge className="h-4 w-4" />, color: 'text-indigo-600 dark:text-indigo-400' },
      ]} />

      <div className="border-b border-neutral-200 dark:border-neutral-800">
        <nav className="flex space-x-6">
          {[
            { id: 'fleet' as const, label: 'Fleet', icon: <Car className="h-4 w-4" /> },
            { id: 'bookings' as const, label: 'Bookings', icon: <Clock className="h-4 w-4" /> },
          ].map(tab => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)}
              className={`pb-3 px-1 text-xs font-bold tracking-wider transition-all duration-200 border-b-2 flex items-center gap-2 ${activeTab === tab.id ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white' : 'border-transparent text-neutral-400'}`}>
              {tab.icon} {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {activeTab === 'fleet' && (
        loading ? <LoadingSkeleton /> : vehicles.length === 0 ? (
          <EmptyState icon={<Car className="h-8 w-8" />} title="No vehicles" description="Add vehicles to your fleet." />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {vehicles.map(v => (
              <div key={v.id} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold text-neutral-900 dark:text-white">{v.vehicle_name}</div>
                    <div className="text-[10px] text-neutral-400">{v.make} {v.model} {v.year ? `(${v.year})` : ''}</div>
                  </div>
                  <StatusBadge variant={v.status === 'available' ? 'success' : v.status === 'in_use' ? 'info' : v.status === 'maintenance' ? 'warning' : 'neutral'}>{v.status}</StatusBadge>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-neutral-500">
                  <span className="flex items-center gap-1"><Car className="h-3 w-3" />{v.license_plate}</span>
                  <span className="flex items-center gap-1"><Fuel className="h-3 w-3" />{v.fuel_type}</span>
                  <span><Gauge className="h-3 w-3 inline mr-0.5" />{v.mileage_km}km</span>
                </div>
                {v.next_service_due && <div className="text-[10px] text-amber-600 dark:text-amber-400">Service due: {formatDate(v.next_service_due)}</div>}
              </div>
            ))}
          </div>
        )
      )}

      {activeTab === 'bookings' && (
        <SectionCard title="Vehicle Bookings" icon={<Clock className="h-3.5 w-3.5" />}>
          {loading ? <LoadingSkeleton /> : bookings.length === 0 ? (
            <EmptyState icon={<Car className="h-8 w-8" />} title="No bookings" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead><tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Vehicle</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Driver</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Type</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Start</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">End</th>
                </tr></thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                  {bookings.map(b => (
                    <tr key={b.id}>
                      <td className="px-4 py-3 font-semibold text-neutral-900 dark:text-white">{b.vehicle_name}</td>
                      <td className="px-4 py-3">{b.driver_name || '—'}</td>
                      <td className="px-4 py-3 capitalize">{b.booking_type?.replace('_', ' ')}</td>
                      <td className="px-4 py-3"><StatusBadge variant={b.status === 'completed' ? 'success' : b.status === 'in_progress' ? 'warning' : 'info'}>{b.status}</StatusBadge></td>
                      <td className="px-4 py-3 text-neutral-400 text-[10px]">{formatDate(b.start_time)}</td>
                      <td className="px-4 py-3 text-neutral-400 text-[10px]">{b.end_time ? formatDate(b.end_time) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      <SimpleModal open={showForm} onClose={() => setShowForm(false)} title="Add Vehicle">
        <div className="space-y-3">
          <input placeholder="Vehicle name *" value={formData.vehicle_name} onChange={e => setFormData(f => ({ ...f, vehicle_name: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <div className="grid grid-cols-2 gap-2">
            <input placeholder="Make" value={formData.make} onChange={e => setFormData(f => ({ ...f, make: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
            <input placeholder="Model" value={formData.model} onChange={e => setFormData(f => ({ ...f, model: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input placeholder="Year" type="number" value={formData.year} onChange={e => setFormData(f => ({ ...f, year: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
            <input placeholder="License plate *" value={formData.license_plate} onChange={e => setFormData(f => ({ ...f, license_plate: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select value={formData.vehicle_type} onChange={e => setFormData(f => ({ ...f, vehicle_type: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2">
              <option value="sedan">Sedan</option><option value="suv">SUV</option><option value="van">Van</option><option value="bus">Bus</option><option value="shuttle">Shuttle</option><option value="luxury">Luxury</option><option value="electric">Electric</option>
            </select>
            <select value={formData.fuel_type} onChange={e => setFormData(f => ({ ...f, fuel_type: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2">
              <option value="petrol">Petrol</option><option value="diesel">Diesel</option><option value="electric">Electric</option><option value="hybrid">Hybrid</option>
            </select>
          </div>
          <input placeholder="Color" value={formData.color} onChange={e => setFormData(f => ({ ...f, color: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setShowForm(false)} className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold">Cancel</button>
            <button onClick={handleCreate} disabled={!formData.vehicle_name || !formData.license_plate} className="rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 px-4 py-2 text-xs font-bold disabled:opacity-40">Add</button>
          </div>
        </div>
      </SimpleModal>
    </div>
  );
}