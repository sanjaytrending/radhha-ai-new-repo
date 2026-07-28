'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  BedDouble, Plus, Trash2, CheckCircle2, AlertTriangle, Loader2, 
  Upload, Image as ImageIcon, Sparkles, Sliders, Check, X, 
  ChevronRight, ArrowUp, ArrowDown, HelpCircle, HardDrive, RefreshCw,
  DoorOpen, Building, Users, IndianRupee, GripVertical, Search, Filter,
  Eye, Copy, Clock, Hash, MapPin, BookOpen
} from 'lucide-react';

interface RoomImage {
  id: string;
  room_type_id: string;
  filename: string;
  public_url: string;
  storage_path: string;
  caption: string;
  alt_text: string;
  display_order: number;
  is_active: boolean;
}

interface RoomType {
  id: string;
  name: string;
  description: string;
  capacity: number;
  base_price: number;
  bed_type: string;
  room_size: string;
  breakfast_included: boolean;
  amenities: string[];
  cancellation_policy: string;
  images: RoomImage[];
}

interface StorageStats {
  configured: boolean;
  total_bytes: number | null;
  file_count: number | null;
  max_bytes: number | null;
}

interface RoomAllocation {
  id: string;
  hotel_id: string;
  room_type_id: string;
  room_number: string;
  floor: number;
  wing: string | null;
  bed_type: string;
  capacity: number;
  base_price: number;
  price_override: number | null;
  status: 'available' | 'occupied' | 'maintenance' | 'cleaning' | 'reserved' | 'out_of_service';
  notes: string | null;
  staff_notes: string | null;
  amenities_override: string[] | null;
  display_order: number;
  is_active: boolean;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
  room_type_name?: string;
  rt_base_price?: number;
}

const STATUS_BADGES: Record<string, { bg: string; text: string; dot: string; label: string }> = {
  available: { bg: 'bg-emerald-50/80 dark:bg-emerald-950/30', text: 'text-emerald-700 dark:text-emerald-300', dot: 'bg-emerald-500', label: 'Available' },
  occupied: { bg: 'bg-blue-50/80 dark:bg-blue-950/30', text: 'text-blue-700 dark:text-blue-300', dot: 'bg-blue-500', label: 'Occupied' },
  maintenance: { bg: 'bg-red-50/80 dark:bg-red-950/30', text: 'text-red-700 dark:text-red-300', dot: 'bg-red-500', label: 'Maintenance' },
  cleaning: { bg: 'bg-amber-50/80 dark:bg-amber-950/30', text: 'text-amber-700 dark:text-amber-300', dot: 'bg-amber-400', label: 'Cleaning' },
  reserved: { bg: 'bg-orange-50/80 dark:bg-orange-950/30', text: 'text-orange-700 dark:text-orange-300', dot: 'bg-orange-500', label: 'Reserved' },
  out_of_service: { bg: 'bg-neutral-100 dark:bg-neutral-900/60', text: 'text-neutral-500 dark:text-neutral-400', dot: 'bg-neutral-400', label: 'Out of Service' },
};

export default function RoomGalleryPage() {
  const { data: session } = useSession();
  const [roomTypes, setRoomTypes] = useState<RoomType[]>([]);
  const [selectedRoomType, setSelectedRoomType] = useState<RoomType | null>(null);
  const [storage, setStorage] = useState<StorageStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [selectedImages, setSelectedImages] = useState<string[]>([]);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  
  // Room Type Form states
  const [isEditingRoomType, setIsEditingRoomType] = useState(false);
  const [rtForm, setRtForm] = useState({
    name: '',
    description: '',
    capacity: 2,
    base_price: 2000,
    bed_type: 'King Bed',
    room_size: '300 sq ft',
    breakfast_included: false,
    amenities: '',
    cancellation_policy: 'Free cancellation up to 24 hours before check-in.'
  });

  // Room Allocation states
  const [allocations, setAllocations] = useState<RoomAllocation[]>([]);
  const [allocLoading, setAllocLoading] = useState(false);
  const [showAllocModal, setShowAllocModal] = useState(false);
  const [editingAlloc, setEditingAlloc] = useState<RoomAllocation | null>(null);
  const [allocForm, setAllocForm] = useState({
    room_number: '',
    floor: 1,
    wing: '',
    bed_type: 'King Bed',
    capacity: 2,
    base_price: 2000,
    price_override: '',
    status: 'available' as RoomAllocation['status'],
    notes: '',
    staff_notes: '',
    amenities_override: '',
  });

  // Allocation search & filter states
  const [allocSearch, setAllocSearch] = useState('');
  const [allocStatusFilter, setAllocStatusFilter] = useState('all');
  const [allocFloorFilter, setAllocFloorFilter] = useState('all');
  const [allocAvailabilityFilter, setAllocAvailabilityFilter] = useState(false);
  const [allocSort, setAllocSort] = useState('display_order');

  // View History state
  const [viewHistoryAlloc, setViewHistoryAlloc] = useState<RoomAllocation | null>(null);

  // Drag state
  const [dragItem, setDragItem] = useState<number | null>(null);
  const [dragOverItem, setDragOverItem] = useState<number | null>(null);

  // Current booking for room (for display)
  const [currentBookings, setCurrentBookings] = useState<Map<string, string>>(new Map());

  const fetchAllocationsAndBookings = async (roomTypeId: string) => {
    try {
      setAllocLoading(true);
      const [allocRes, bookingsRes] = await Promise.all([
        fetch(`/api/rooms/allocations?room_type_id=${roomTypeId}`),
        fetch('/api/bookings')
      ]);

      const [allocData, bookingsData] = await Promise.all([
        allocRes.json(),
        bookingsRes.json()
      ]);

      if (allocData.success) {
        setAllocations(allocData.allocations);
      }
      if (bookingsData.success) {
        const today = new Date().toISOString().split('T')[0];
        const active = new Map<string, string>();
        for (const b of bookingsData.bookings) {
          if (b.status !== 'cancelled' && b.status !== 'checked_out' && b.check_in <= today && b.check_out > today) {
            active.set(b.room_number, b.guest_name);
          }
        }
        setCurrentBookings(active);
      }
    } catch (err) {
      console.error('Failed to fetch allocations and bookings:', err);
    } finally {
      setAllocLoading(false);
    }
  };

  const openAddAllocModal = () => {
    if (!selectedRoomType) return;
    setEditingAlloc(null);
    setAllocForm({
      room_number: '',
      floor: 1,
      wing: '',
      bed_type: selectedRoomType.bed_type || 'King Bed',
      capacity: selectedRoomType.capacity,
      base_price: selectedRoomType.base_price,
      price_override: '',
      status: 'available',
      notes: '',
      staff_notes: '',
      amenities_override: '',
    });
    setShowAllocModal(true);
  };

  const openEditAllocModal = (alloc: RoomAllocation) => {
    setEditingAlloc(alloc);
    setAllocForm({
      room_number: alloc.room_number,
      floor: alloc.floor,
      wing: alloc.wing || '',
      bed_type: alloc.bed_type,
      capacity: alloc.capacity,
      base_price: alloc.base_price,
      price_override: alloc.price_override ? String(alloc.price_override) : '',
      status: alloc.status,
      notes: alloc.notes || '',
      staff_notes: alloc.staff_notes || '',
      amenities_override: (alloc.amenities_override || []).join(', '),
    });
    setShowAllocModal(true);
  };

  const handleAllocSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoomType) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const amenitiesArr = allocForm.amenities_override
      .split(',')
      .map(a => a.trim())
      .filter(Boolean);

    const payload: any = {
      room_type_id: selectedRoomType.id,
      room_number: allocForm.room_number,
      floor: allocForm.floor,
      wing: allocForm.wing || null,
      bed_type: allocForm.bed_type,
      capacity: allocForm.capacity,
      base_price: allocForm.base_price,
      price_override: allocForm.price_override ? parseFloat(allocForm.price_override) : null,
      status: allocForm.status,
      notes: allocForm.notes || null,
      staff_notes: allocForm.staff_notes || null,
      amenities_override: amenitiesArr.length > 0 ? amenitiesArr : null,
    };

    try {
      let res;
      if (editingAlloc) {
        res = await fetch('/api/rooms/allocations', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: editingAlloc.id, ...payload }),
        });
      } else {
        res = await fetch('/api/rooms/allocations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      }
      const data = await res.json();
      if (data.success) {
        setSuccessMsg(editingAlloc ? 'Room updated successfully' : 'Room created successfully');
        setShowAllocModal(false);
        fetchAllocationsAndBookings(selectedRoomType.id);
      } else {
        setErrorMsg(data.error?.message || 'Failed to save room');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save room');
    }
  };

  const handleDeleteAlloc = async (id: string) => {
    if (!confirm('Are you sure you want to delete this room? This action soft-deletes the room.')) return;
    try {
      setErrorMsg(null);
      const res = await fetch(`/api/rooms/allocations?id=${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setSuccessMsg('Room deleted successfully');
        if (selectedRoomType) fetchAllocationsAndBookings(selectedRoomType.id);
      } else {
        setErrorMsg(data.error?.message || 'Delete failed');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to delete room');
    }
  };

  const handleDuplicateAlloc = async (alloc: RoomAllocation) => {
    if (!selectedRoomType) return;
    setErrorMsg(null);
    // Find next available number suffix
    const baseNum = alloc.room_number.replace(/-\d+$/, '');
    const existingNumbers = allocations.map(a => a.room_number);
    let suffix = 2;
    let newRoomNumber = `${baseNum}-${suffix}`;
    while (existingNumbers.includes(newRoomNumber)) {
      suffix++;
      newRoomNumber = `${baseNum}-${suffix}`;
    }
    const payload = {
      room_type_id: selectedRoomType.id,
      room_number: newRoomNumber,
      floor: alloc.floor,
      wing: alloc.wing,
      bed_type: alloc.bed_type,
      capacity: alloc.capacity,
      base_price: alloc.price_override || alloc.base_price,
      price_override: alloc.price_override,
      status: 'available' as const,
      notes: alloc.notes,
      staff_notes: null,
      amenities_override: alloc.amenities_override,
    };
    try {
      const res = await fetch('/api/rooms/allocations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        setSuccessMsg('Room duplicated successfully');
        fetchAllocationsAndBookings(selectedRoomType.id);
      } else {
        setErrorMsg(data.error?.message || 'Duplicate failed');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to duplicate room');
    }
  };

  const handleReorder = async () => {
    if (!selectedRoomType) return;
    const updated = allocations.map((a, i) => ({ id: a.id, display_order: i + 1 }));
    try {
      const res = await fetch('/api/rooms/allocations', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reorder', allocations: updated }),
      });
      const data = await res.json();
      if (data.success) {
        fetchAllocationsAndBookings(selectedRoomType.id);
      }
    } catch (err) {
      console.error('Reorder failed:', err);
    }
  };

  const handleDragStart = (index: number) => {
    setDragItem(index);
  };

  const handleDragEnter = (index: number) => {
    setDragOverItem(index);
  };

  const handleDragEnd = () => {
    if (dragItem === null || dragOverItem === null || dragItem === dragOverItem) {
      setDragItem(null);
      setDragOverItem(null);
      return;
    }
    const newAllocs = [...allocations];
    const draggedItem = newAllocs.splice(dragItem, 1)[0];
    newAllocs.splice(dragOverItem, 0, draggedItem);
    setAllocations(newAllocs);
    setDragItem(null);
    setDragOverItem(null);
    handleReorder();
  };

  // Filtered and sorted allocations
  const filteredAllocations = allocations
    .filter(a => {
      if (allocSearch && !a.room_number.toLowerCase().includes(allocSearch.toLowerCase())) return false;
      if (allocStatusFilter !== 'all' && a.status !== allocStatusFilter) return false;
      if (allocFloorFilter !== 'all' && String(a.floor) !== allocFloorFilter) return false;
      if (allocAvailabilityFilter && a.status !== 'available') return false;
      return true;
    })
    .sort((a, b) => {
      switch (allocSort) {
        case 'room_number': return a.room_number.localeCompare(b.room_number);
        case 'price': return (a.price_override || a.base_price) - (b.price_override || b.base_price);
        case 'status': return a.status.localeCompare(b.status);
        case 'newest': return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        case 'oldest': return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        default: return a.display_order - b.display_order;
      }
    });

  // Get unique floors for filter
  const uniqueFloors = [...new Set(allocations.map(a => a.floor))].sort((a, b) => a - b);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchRoomsData = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/rooms/types');
      const data = await res.json();
      if (data.success) {
        setRoomTypes(data.room_types);
        setStorage(data.storage);
        if (data.room_types.length > 0) {
          // Keep current selection or default to first
          const current = selectedRoomType 
            ? data.room_types.find((r: RoomType) => r.id === selectedRoomType.id) 
            : null;
          setSelectedRoomType(current || data.room_types[0]);
        }
      } else {
        setErrorMsg(data.error?.message || 'Failed to fetch room types');
      }
    } catch (err) {
      setErrorMsg('Network error fetching room gallery data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRoomsData();
  }, []);

  useEffect(() => {
    if (selectedRoomType?.id) {
      fetchAllocationsAndBookings(selectedRoomType.id);
    }
  }, [selectedRoomType?.id]);

  const selectRoomType = (rt: RoomType) => {
    setSelectedRoomType(rt);
    setSelectedImages([]);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleEditRoomType = (rt: RoomType) => {
    setRtForm({
      name: rt.name,
      description: rt.description || '',
      capacity: rt.capacity,
      base_price: rt.base_price,
      bed_type: rt.bed_type || 'King Bed',
      room_size: rt.room_size || '300 sq ft',
      breakfast_included: rt.breakfast_included || false,
      amenities: (rt.amenities || []).join(', '),
      cancellation_policy: rt.cancellation_policy || 'Free cancellation up to 24 hours before check-in.'
    });
    setIsEditingRoomType(true);
  };

  const handleSaveRoomType = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoomType) return;
    try {
      setErrorMsg(null);
      const amenitiesArray = rtForm.amenities
        .split(',')
        .map(a => a.trim())
        .filter(Boolean);

      const res = await fetch('/api/rooms/types', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedRoomType.id,
          name: rtForm.name,
          description: rtForm.description,
          capacity: rtForm.capacity,
          base_price: rtForm.base_price,
          bed_type: rtForm.bed_type,
          room_size: rtForm.room_size,
          breakfast_included: rtForm.breakfast_included,
          amenities: amenitiesArray,
          cancellation_policy: rtForm.cancellation_policy
        })
      });

      const data = await res.json();
      if (data.success) {
        setSuccessMsg('Room type configuration updated successfully');
        setIsEditingRoomType(false);
        fetchRoomsData();
      } else {
        setErrorMsg(data.error?.message || 'Failed to save room type configurations');
      }
    } catch (err) {
      setErrorMsg('Failed to update room type details');
    }
  };

  // Browser-side Image Compression utility using Canvas
  const compressImage = (file: File): Promise<Blob> => {
    return new Promise((resolve, reject) => {
      const img = document.createElement('img');
      img.src = URL.createObjectURL(file);
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file); // Fallback to raw file if canvas context is unavailable
          return;
        }

        // Downscale bounds
        const MAX_WIDTH = 1600;
        const MAX_HEIGHT = 1600;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height = Math.round((height * MAX_WIDTH) / width);
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width = Math.round((width * MAX_HEIGHT) / height);
            height = MAX_HEIGHT;
          }
        }

        canvas.width = width;
        canvas.height = height;
        ctx.drawImage(img, 0, 0, width, height);

        // Export to JPEG with 80% compression quality
        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve(blob);
            } else {
              resolve(file);
            }
          },
          'image/jpeg',
          0.8
        );
      };
      img.onerror = () => {
        reject(new Error('Image loading failed for compression.'));
      };
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !selectedRoomType) return;
    await uploadImagesList(Array.from(files));
  };

  const uploadImagesList = async (files: File[]) => {
    if (!selectedRoomType) return;
    const roomTypeId = selectedRoomType.id;

    setUploading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setUploadProgress(10);

    let uploadedCount = 0;
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];

        // Format checks
        const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
        if (!allowed.includes(file.type)) {
          throw new Error(`File "${file.name}" has an unsupported format. Select JPG, PNG, or WEBP.`);
        }

        // Limit size: 10MB
        if (file.size > 10 * 1024 * 1024) {
          throw new Error(`File "${file.name}" exceeds the 10MB size limit.`);
        }

        setUploadProgress(Math.round(20 + (i / files.length) * 40));

        // Compress file client-side
        let uploadBlob: Blob = file;
        try {
          uploadBlob = await compressImage(file);
          console.log(`Image compressed: ${(file.size / 1024).toFixed(1)}KB -> ${(uploadBlob.size / 1024).toFixed(1)}KB`);
        } catch (cErr) {
          console.warn('Canvas compression failed, falling back to original upload:', cErr);
        }

        const formData = new FormData();
        formData.append('file', uploadBlob, file.name);
        formData.append('room_type_id', roomTypeId);

        const res = await fetch('/api/rooms/gallery', {
          method: 'POST',
          body: formData
        });

        const data = await res.json();
        if (!data.success) {
          throw new Error(data.error?.message || `Failed to upload image: ${file.name}`);
        }
        uploadedCount++;
      }

      setUploadProgress(100);
      setSuccessMsg(`Successfully uploaded ${uploadedCount} image(s)`);
      fetchRoomsData();
    } catch (err: any) {
      setErrorMsg(err.message || 'File upload failed');
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const triggerUploadClick = () => {
    fileInputRef.current?.click();
  };

  // Drag and drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    const files = e.dataTransfer.files;
    if (!files || files.length === 0 || !selectedRoomType) return;
    await uploadImagesList(Array.from(files));
  };

  // Image actions
  const handleDeleteImage = async (imageId: string) => {
    if (!confirm('Are you sure you want to delete this image?')) return;
    try {
      setErrorMsg(null);
      const res = await fetch(`/api/rooms/gallery?ids=${imageId}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setSuccessMsg('Image deleted successfully');
        fetchRoomsData();
      } else {
        setErrorMsg(data.error?.message || 'Delete operation failed');
      }
    } catch (err) {
      setErrorMsg('Failed to delete image');
    }
  };

  const handleSetCover = async (imageId: string) => {
    if (!selectedRoomType) return;
    try {
      setErrorMsg(null);
      const res = await fetch('/api/rooms/gallery', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set_cover',
          image_id: imageId,
          room_type_id: selectedRoomType.id
        })
      });
      const data = await res.json();
      if (data.success) {
        setSuccessMsg('Cover image set successfully');
        fetchRoomsData();
      } else {
        setErrorMsg(data.error?.message || 'Failed to update cover image');
      }
    } catch (err) {
      setErrorMsg('Failed to update cover image');
    }
  };

  const handleToggleActive = async (image: RoomImage) => {
    try {
      setErrorMsg(null);
      const res = await fetch('/api/rooms/gallery', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_single',
          image_id: image.id,
          is_active: !image.is_active
        })
      });
      const data = await res.json();
      if (data.success) {
        setSuccessMsg(`Image status ${!image.is_active ? 'activated' : 'deactivated'} successfully`);
        fetchRoomsData();
      } else {
        setErrorMsg(data.error?.message || 'Failed to update image status');
      }
    } catch (err) {
      setErrorMsg('Failed to update image status');
    }
  };

  const handleMoveImage = async (image: RoomImage, direction: 'up' | 'down') => {
    if (!selectedRoomType) return;
    const sorted = [...selectedRoomType.images].sort((a, b) => a.display_order - b.display_order);
    const index = sorted.findIndex(img => img.id === image.id);
    if (index === -1) return;

    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === sorted.length - 1) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const currentImg = sorted[index];
    const swapImg = sorted[targetIndex];

    // Swap display orders
    const currentOrder = currentImg.display_order;
    currentImg.display_order = swapImg.display_order;
    swapImg.display_order = currentOrder;

    try {
      setErrorMsg(null);
      const res = await fetch('/api/rooms/gallery', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk_update',
          images: [
            { id: currentImg.id, display_order: currentImg.display_order, is_active: currentImg.is_active },
            { id: swapImg.id, display_order: swapImg.display_order, is_active: swapImg.is_active }
          ]
        })
      });
      const data = await res.json();
      if (data.success) {
        fetchRoomsData();
      } else {
        setErrorMsg(data.error?.message || 'Reorder failed');
      }
    } catch (err) {
      setErrorMsg('Failed to swap image display orders');
    }
  };

  // Bulk actions
  const handleBulkDelete = async () => {
    if (selectedImages.length === 0) return;
    if (!confirm(`Are you sure you want to delete ${selectedImages.length} selected images?`)) return;

    try {
      setErrorMsg(null);
      const res = await fetch(`/api/rooms/gallery?ids=${selectedImages.join(',')}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setSuccessMsg(`Successfully deleted ${selectedImages.length} image(s)`);
        setSelectedImages([]);
        fetchRoomsData();
      } else {
        setErrorMsg(data.error?.message || 'Bulk delete failed');
      }
    } catch (err) {
      setErrorMsg('Failed to execute bulk delete');
    }
  };

  const handleBulkStatus = async (activate: boolean) => {
    if (selectedImages.length === 0 || !selectedRoomType) return;
    const imagesToUpdate = selectedRoomType.images
      .filter(img => selectedImages.includes(img.id))
      .map(img => ({
        id: img.id,
        display_order: img.display_order,
        is_active: activate
      }));

    try {
      setErrorMsg(null);
      const res = await fetch('/api/rooms/gallery', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk_update',
          images: imagesToUpdate
        })
      });
      const data = await res.json();
      if (data.success) {
        setSuccessMsg(`Bulk status changed to ${activate ? 'active' : 'inactive'}`);
        setSelectedImages([]);
        fetchRoomsData();
      } else {
        setErrorMsg(data.error?.message || 'Bulk update failed');
      }
    } catch (err) {
      setErrorMsg('Failed to execute bulk update');
    }
  };

  const toggleSelectImage = (id: string) => {
    setSelectedImages(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const formatSize = (bytes: number | null): string => {
    if (bytes === null || bytes === undefined) return '0 Bytes';
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  return (
    <div className="space-y-6 p-6 max-w-7xl mx-auto">
      {/* Header and Storage Summary */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white flex items-center gap-2">
            <BedDouble className="h-6 w-6 text-indigo-600 dark:text-indigo-400" />
            Room Types & Galleries
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Manage your marketing room photos, order arrangements, and descriptive features used by JJ Nexus.
          </p>
        </div>

        {/* Storage usage panel */}
        {storage && (
          <div className="flex items-center gap-4 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-3 rounded-xl shadow-xs min-w-[280px]">
            <HardDrive className="h-8 w-8 text-neutral-400 shrink-0" />
            {storage.configured && storage.total_bytes !== null && storage.max_bytes !== null ? (
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between text-xs font-semibold mb-1">
                  <span>Storage Usage</span>
                  <span>{formatSize(storage.total_bytes)} / {formatSize(storage.max_bytes)}</span>
                </div>
                <div className="w-full bg-neutral-200 dark:bg-neutral-800 h-1.5 rounded-full overflow-hidden">
                  <div 
                    className="bg-indigo-600 dark:bg-indigo-400 h-full transition-all duration-300"
                    style={{ width: `${Math.min(100, (storage.total_bytes / storage.max_bytes) * 100)}%` }}
                  />
                </div>
                <p className="text-[10px] text-neutral-400 mt-1 font-mono">
                  {storage.file_count} active room assets uploaded
                </p>
              </div>
            ) : (
              <div className="flex-1 min-w-0">
                <span className="text-xs font-semibold block text-neutral-500 dark:text-neutral-400">Storage Usage</span>
                <p className="text-[11px] text-neutral-400 mt-1 italic">
                  Storage statistics unavailable
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left column: Room Types list */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-neutral-50/50 dark:bg-neutral-900/30 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4">
            <h2 className="text-sm font-bold text-neutral-900 dark:text-white uppercase tracking-wider mb-3">
              Room Categories
            </h2>
            {loading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
              </div>
            ) : (
              <div className="space-y-2">
                {roomTypes.map((rt) => {
                  const isSelected = selectedRoomType?.id === rt.id;
                  const cover = rt.images.find(img => img.display_order === 1) || rt.images[0];
                  return (
                    <div 
                      key={rt.id}
                      onClick={() => selectRoomType(rt)}
                      className={`flex gap-3 p-3 rounded-lg border transition-all cursor-pointer select-none items-center ${
                        isSelected 
                          ? 'border-indigo-600 dark:border-indigo-500 bg-indigo-50/20 dark:bg-indigo-950/15'
                          : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-neutral-300 dark:hover:border-neutral-700'
                      }`}
                    >
                      <div className="relative h-12 w-16 bg-neutral-100 dark:bg-neutral-800 rounded overflow-hidden shrink-0 border border-neutral-200 dark:border-neutral-800">
                        {cover ? (
                          <Image 
                            src={cover.public_url} 
                            alt={rt.name}
                            fill
                            className="object-cover"
                            sizes="64px"
                            unoptimized
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <ImageIcon className="h-4 w-4 text-neutral-400" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <h3 className="font-semibold text-sm truncate">{rt.name}</h3>
                          <ChevronRight className="h-4 w-4 text-neutral-400" />
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 font-mono mt-0.5">
                          ₹{rt.base_price}/night
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right column: Selected room type details and gallery */}
        <div className="lg:col-span-8 space-y-6">
          {errorMsg && (
            <div className="bg-red-50/60 dark:bg-red-950/10 border border-red-200 dark:border-red-900/50 rounded-xl p-4 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <p className="text-sm text-red-800 dark:text-red-300">{errorMsg}</p>
            </div>
          )}
          {successMsg && (
            <div className="bg-emerald-50/60 dark:bg-emerald-950/10 border border-emerald-200 dark:border-emerald-900/50 rounded-xl p-4 flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <p className="text-sm text-emerald-800 dark:text-emerald-300">{successMsg}</p>
            </div>
          )}

          {selectedRoomType ? (
            <div className="space-y-6">
              
              {/* Room details header card */}
              <div className="bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 relative overflow-hidden">
                <div className="flex flex-col md:flex-row justify-between md:items-start gap-4">
                  <div>
                    <h2 className="text-xl font-bold">{selectedRoomType.name}</h2>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 max-w-2xl leading-relaxed">
                      {selectedRoomType.description || 'No description provided. Click Configure below to add attributes.'}
                    </p>
                    <div className="flex flex-wrap gap-2 mt-4 text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                      <span className="bg-white dark:bg-neutral-800 px-2 py-1 rounded border border-neutral-200 dark:border-neutral-700">Capacity: {selectedRoomType.capacity} Guests</span>
                      <span className="bg-white dark:bg-neutral-800 px-2 py-1 rounded border border-neutral-200 dark:border-neutral-700">Bed: {selectedRoomType.bed_type}</span>
                      <span className="bg-white dark:bg-neutral-800 px-2 py-1 rounded border border-neutral-200 dark:border-neutral-700">Size: {selectedRoomType.room_size}</span>
                      <span className="bg-white dark:bg-neutral-800 px-2 py-1 rounded border border-neutral-200 dark:border-neutral-700">{selectedRoomType.breakfast_included ? 'Breakfast Included' : 'No Breakfast'}</span>
                    </div>
                    {selectedRoomType.amenities.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {selectedRoomType.amenities.map(a => (
                          <span key={a} className="bg-indigo-50/50 dark:bg-indigo-950/20 text-indigo-700 dark:text-indigo-400 px-1.5 py-0.5 rounded text-[10px] border border-indigo-100 dark:border-indigo-900/50">
                            {a}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <button 
                    onClick={() => handleEditRoomType(selectedRoomType)}
                    className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs font-semibold px-3 py-1.5 rounded-lg shadow-xs hover:bg-neutral-50 dark:hover:bg-neutral-700/50 shrink-0 self-start"
                  >
                    Configure RAG details
                  </button>
                </div>
              </div>

              {/* Configure room details Form */}
              {isEditingRoomType && (
                <form onSubmit={handleSaveRoomType} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 space-y-4 shadow-sm animate-fade-in">
                  <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
                    <h3 className="font-bold text-sm">Configure Room Attributes for AI Recommendations</h3>
                    <button type="button" onClick={() => setIsEditingRoomType(false)} className="text-neutral-400 hover:text-neutral-600">
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div>
                      <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-400">Room Name</label>
                      <input 
                        type="text" 
                        value={rtForm.name} 
                        onChange={e => setRtForm({...rtForm, name: e.target.value})} 
                        className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded p-2 focus:ring-1 focus:ring-indigo-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-400">Base Price (₹ / night)</label>
                      <input 
                        type="number" 
                        value={rtForm.base_price} 
                        onChange={e => setRtForm({...rtForm, base_price: parseFloat(e.target.value)})} 
                        className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded p-2 focus:ring-1 focus:ring-indigo-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-400">Bed Type</label>
                      <input 
                        type="text" 
                        value={rtForm.bed_type} 
                        onChange={e => setRtForm({...rtForm, bed_type: e.target.value})} 
                        className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded p-2 focus:ring-1 focus:ring-indigo-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-400">Room Size (e.g. 350 sq ft)</label>
                      <input 
                        type="text" 
                        value={rtForm.room_size} 
                        onChange={e => setRtForm({...rtForm, room_size: e.target.value})} 
                        className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded p-2 focus:ring-1 focus:ring-indigo-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-400">Capacity (Guest Count)</label>
                      <input 
                        type="number" 
                        value={rtForm.capacity} 
                        onChange={e => setRtForm({...rtForm, capacity: parseInt(e.target.value)})} 
                        className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded p-2 focus:ring-1 focus:ring-indigo-500 outline-none"
                      />
                    </div>
                    <div className="flex items-center h-full pt-4">
                      <label className="flex items-center gap-2 cursor-pointer font-semibold text-neutral-600 dark:text-neutral-400">
                        <input 
                          type="checkbox" 
                          checked={rtForm.breakfast_included} 
                          onChange={e => setRtForm({...rtForm, breakfast_included: e.target.checked})} 
                          className="h-4 w-4 rounded border-neutral-200 text-indigo-600 focus:ring-indigo-500"
                        />
                        Breakfast Included
                      </label>
                    </div>
                    <div className="md:col-span-2">
                      <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-400">Amenities (comma-separated)</label>
                      <input 
                        type="text" 
                        value={rtForm.amenities} 
                        onChange={e => setRtForm({...rtForm, amenities: e.target.value})} 
                        placeholder="Wi-Fi, AC, Smart TV, Minibar, Ocean View" 
                        className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded p-2 focus:ring-1 focus:ring-indigo-500 outline-none"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-400">Cancellation Policy</label>
                      <textarea 
                        value={rtForm.cancellation_policy} 
                        onChange={e => setRtForm({...rtForm, cancellation_policy: e.target.value})} 
                        className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded p-2 focus:ring-1 focus:ring-indigo-500 outline-none h-16 resize-none"
                      />
                    </div>
                    <div className="md:col-span-2 text-xs">
                      <label className="block font-semibold mb-1 text-neutral-600 dark:text-neutral-400 font-mono">Room Description</label>
                      <textarea 
                        value={rtForm.description} 
                        onChange={e => setRtForm({...rtForm, description: e.target.value})} 
                        className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded p-2 focus:ring-1 focus:ring-indigo-500 outline-none h-20 resize-none"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 text-xs font-semibold pt-2">
                    <button type="button" onClick={() => setIsEditingRoomType(false)} className="px-3 py-1.5 border border-neutral-200 dark:border-neutral-700 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800">
                      Cancel
                    </button>
                    <button type="submit" className="bg-indigo-600 dark:bg-indigo-500 text-white px-4 py-1.5 rounded-lg shadow-xs hover:bg-indigo-700">
                      Save configurations
                    </button>
                  </div>
                </form>
              )}

              {/* Upload Drop Zone */}
              <div 
                onDragOver={handleDragOver}
                onDrop={handleDrop}
                onClick={triggerUploadClick}
                className="border-2 border-dashed border-neutral-200 dark:border-neutral-800 rounded-xl p-8 flex flex-col items-center justify-center cursor-pointer hover:bg-neutral-50/50 dark:hover:bg-neutral-900/30 transition-colors group select-none relative overflow-hidden"
              >
                <input 
                  type="file"
                  multiple
                  accept=".jpg,.jpeg,.png,.webp"
                  onChange={handleFileUpload}
                  ref={fileInputRef}
                  className="hidden"
                />
                
                {uploading ? (
                  <div className="space-y-4 text-center">
                    <Loader2 className="h-8 w-8 animate-spin text-indigo-600 dark:text-indigo-400 mx-auto" />
                    <p className="text-sm font-semibold text-neutral-600 dark:text-neutral-400">Uploading and compressing assets...</p>
                    <div className="w-48 bg-neutral-200 dark:bg-neutral-800 h-1.5 rounded-full overflow-hidden mx-auto">
                      <div className="bg-indigo-600 h-full transition-all duration-200" style={{ width: `${uploadProgress}%` }} />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2 text-center">
                    <div className="bg-neutral-100 dark:bg-neutral-800 h-12 w-12 rounded-full flex items-center justify-center mx-auto group-hover:scale-105 transition-transform">
                      <Upload className="h-6 w-6 text-neutral-500" />
                    </div>
                    <div className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
                      Drag & drop room photos here, or <span className="text-indigo-600 dark:text-indigo-400">browse files</span>
                    </div>
                    <p className="text-[10px] text-neutral-400">
                      Supports JPEG, PNG, WEBP (up to 10MB per file). Automatic client-side optimization applied.
                    </p>
                  </div>
                )}
              </div>

              {/* Room Allocation Section */}
              <div className="space-y-4 border-t border-neutral-200 dark:border-neutral-800 pt-6">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm flex items-center gap-2">
                    <DoorOpen className="h-4 w-4 text-neutral-400" />
                    Room Allocation ({allocations.length} rooms)
                  </h3>
                  <button
                    onClick={openAddAllocModal}
                    className="inline-flex items-center gap-1.5 bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-950 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add New Room
                  </button>
                </div>

                {/* Search & Filters */}
                <div className="flex flex-col sm:flex-row gap-3 bg-neutral-50/50 dark:bg-neutral-900/20 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3">
                  <div className="relative flex-1">
                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-neutral-400" />
                    <input
                      type="text"
                      placeholder="Search room number..."
                      value={allocSearch}
                      onChange={e => setAllocSearch(e.target.value)}
                      className="w-full bg-white dark:bg-neutral-800 pl-8 pr-3 py-1.5 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-neutral-400"
                    />
                  </div>
                  <select
                    value={allocStatusFilter}
                    onChange={e => setAllocStatusFilter(e.target.value)}
                    className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg px-2 py-1.5 text-xs focus:outline-none"
                  >
                    <option value="all">All Status</option>
                    {Object.entries(STATUS_BADGES).map(([key, val]) => (
                      <option key={key} value={key}>{val.label}</option>
                    ))}
                  </select>
                  <button
                    onClick={() => setAllocAvailabilityFilter(!allocAvailabilityFilter)}
                    className={`whitespace-nowrap px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                      allocAvailabilityFilter
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-300 dark:border-emerald-700'
                        : 'bg-white dark:bg-neutral-800 text-neutral-500 border-neutral-200 dark:border-neutral-700 hover:border-neutral-300'
                    }`}
                  >
                    {allocAvailabilityFilter ? '✓ Only Available' : 'All Availability'}
                  </button>
                  <select
                    value={allocFloorFilter}
                    onChange={e => setAllocFloorFilter(e.target.value)}
                    className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg px-2 py-1.5 text-xs focus:outline-none"
                  >
                    <option value="all">All Floors</option>
                    {uniqueFloors.map(f => (
                      <option key={f} value={String(f)}>Floor {f}</option>
                    ))}
                  </select>
                  <select
                    value={allocSort}
                    onChange={e => setAllocSort(e.target.value)}
                    className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg px-2 py-1.5 text-xs focus:outline-none"
                  >
                    <option value="display_order">Sort: Default</option>
                    <option value="room_number">Sort: Room Number</option>
                    <option value="price">Sort: Price</option>
                    <option value="status">Sort: Status</option>
                    <option value="newest">Sort: Newest</option>
                    <option value="oldest">Sort: Oldest</option>
                  </select>
                </div>

                {/* Allocations Table */}
                {allocLoading ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
                  </div>
                ) : filteredAllocations.length === 0 ? (
                  <div className="bg-neutral-50 dark:bg-neutral-900/30 border border-neutral-200 dark:border-neutral-800 rounded-xl p-8 text-center text-xs text-neutral-400">
                    {allocations.length === 0
                      ? 'No rooms allocated yet. Click "Add New Room" to create one.'
                      : 'No rooms match the current filters.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-neutral-50 dark:bg-neutral-900/50 border-b border-neutral-200 dark:border-neutral-800">
                          <th className="w-8 p-2"></th>
                          <th className="p-2 text-left font-semibold text-neutral-600 dark:text-neutral-400">Room</th>
                          <th className="p-2 text-left font-semibold text-neutral-600 dark:text-neutral-400">Floor</th>
                          <th className="p-2 text-left font-semibold text-neutral-600 dark:text-neutral-400">Type</th>
                          <th className="p-2 text-left font-semibold text-neutral-600 dark:text-neutral-400">Status</th>
                          <th className="p-2 text-left font-semibold text-neutral-600 dark:text-neutral-400">Max Guests</th>
                          <th className="p-2 text-left font-semibold text-neutral-600 dark:text-neutral-400">Price</th>
                          <th className="p-2 text-left font-semibold text-neutral-600 dark:text-neutral-400">Current Booking</th>
                          <th className="p-2 text-right font-semibold text-neutral-600 dark:text-neutral-400">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/50">
                        {filteredAllocations.map((alloc, index) => {
                          const badge = STATUS_BADGES[alloc.status];
                          const currBooking = currentBookings.get(alloc.room_number);
                          const price = alloc.price_override || alloc.base_price;
                          return (
                            <tr
                              key={alloc.id}
                              draggable
                              onDragStart={() => handleDragStart(index)}
                              onDragEnter={() => handleDragEnter(index)}
                              onDragEnd={handleDragEnd}
                              onDragOver={e => e.preventDefault()}
                              className={`hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors ${
                                dragOverItem === index ? 'border-t-2 border-indigo-500 dark:border-indigo-400' : ''
                              }`}
                            >
                              <td className="p-2 cursor-grab active:cursor-grabbing">
                                <GripVertical className="h-3.5 w-3.5 text-neutral-300" />
                              </td>
                              <td className="p-2">
                                <div className="flex items-center gap-2">
                                  <DoorOpen className="h-3.5 w-3.5 text-neutral-400 shrink-0" />
                                  <span className="font-semibold">{alloc.room_number}</span>
                                </div>
                              </td>
                              <td className="p-2">
                                <div className="flex items-center gap-1.5">
                                  <Building className="h-3 w-3 text-neutral-400" />
                                  <span>Floor {alloc.floor}</span>
                                  {alloc.wing && <span className="text-neutral-400">- {alloc.wing}</span>}
                                </div>
                              </td>
                              <td className="p-2">
                                <span className="text-neutral-600 dark:text-neutral-400">{alloc.bed_type}</span>
                              </td>
                              <td className="p-2">
                                <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold ${badge.bg} ${badge.text}`}>
                                  <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                                  {badge.label}
                                </span>
                              </td>
                              <td className="p-2 font-mono">
                                <div className="flex items-center gap-1">
                                  <Users className="h-3 w-3 text-neutral-400" />
                                  {alloc.capacity}
                                </div>
                              </td>
                              <td className="p-2">
                                <div className="flex items-center gap-1 font-mono font-semibold">
                                  <IndianRupee className="h-3 w-3 text-neutral-400" />
                                  {Number(price).toLocaleString()}
                                  {alloc.price_override && <span className="text-[9px] text-amber-500">(override)</span>}
                                </div>
                              </td>
                              <td className="p-2">
                                {currBooking ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-blue-600 dark:text-blue-400">
                                    <BookOpen className="h-3 w-3" />
                                    {currBooking}
                                  </span>
                                ) : (
                                  <span className="text-neutral-400">—</span>
                                )}
                              </td>
                              <td className="p-2 text-right">
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    onClick={() => openEditAllocModal(alloc)}
                                    className="h-6 w-6 rounded border border-neutral-200 dark:border-neutral-700 flex items-center justify-center text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
                                    title="Edit"
                                  >
                                    <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                    </svg>
                                  </button>
                                  <button
                                    onClick={() => handleDuplicateAlloc(alloc)}
                                    className="h-6 w-6 rounded border border-neutral-200 dark:border-neutral-700 flex items-center justify-center text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
                                    title="Duplicate"
                                  >
                                    <Copy className="h-3 w-3" />
                                  </button>
                                  <button
                                    onClick={() => setViewHistoryAlloc(alloc)}
                                    className="h-6 w-6 rounded border border-neutral-200 dark:border-neutral-700 flex items-center justify-center text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition-colors"
                                    title="View History"
                                  >
                                    <Clock className="h-3 w-3" />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteAlloc(alloc.id)}
                                    className="h-6 w-6 rounded border border-neutral-200 dark:border-neutral-700 flex items-center justify-center text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                                    title="Delete"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Gallery Panel */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
                  <h3 className="font-bold text-sm flex items-center gap-2">
                    <ImageIcon className="h-4 w-4 text-neutral-400" />
                    Photo Gallery ({selectedRoomType.images.length})
                  </h3>

                  {/* Bulk Operations Toolbar */}
                  {selectedImages.length > 0 && (
                    <div className="flex items-center gap-2 bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/50 px-2 py-1 rounded-lg text-xs font-semibold animate-fade-in">
                      <span className="text-indigo-700 dark:text-indigo-400 mr-2">{selectedImages.length} selected</span>
                      <button onClick={() => handleBulkStatus(true)} className="text-indigo-600 hover:text-indigo-800 hover:underline">Activate</button>
                      <button onClick={() => handleBulkStatus(false)} className="text-indigo-600 hover:text-indigo-800 hover:underline">Deactivate</button>
                      <button onClick={handleBulkDelete} className="text-red-600 hover:text-red-800 hover:underline flex items-center gap-1">
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                      <button onClick={() => setSelectedImages([])} className="text-neutral-400 hover:text-neutral-600 ml-2">Cancel</button>
                    </div>
                  )}
                </div>

                {selectedRoomType.images.length === 0 ? (
                  <div className="bg-neutral-50 dark:bg-neutral-900/30 border border-neutral-200 dark:border-neutral-800 rounded-xl p-12 text-center text-xs text-neutral-400">
                    No images uploaded yet. Drop photos to start.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                    {selectedRoomType.images.map((img, idx) => {
                      const isSelected = selectedImages.includes(img.id);
                      const isCover = img.display_order === 1;
                      return (
                        <div 
                          key={img.id}
                          className={`relative rounded-xl border overflow-hidden group transition-all bg-white dark:bg-neutral-900 ${
                            isSelected 
                              ? 'border-indigo-600 ring-1 ring-indigo-500' 
                              : 'border-neutral-200 dark:border-neutral-800'
                          }`}
                        >
                          {/* Selector Checkbox */}
                          <button 
                            onClick={() => toggleSelectImage(img.id)}
                            className={`absolute top-2 left-2 z-10 h-5 w-5 rounded-md flex items-center justify-center border shadow-xs transition-colors ${
                              isSelected 
                                ? 'bg-indigo-600 border-indigo-600 text-white' 
                                : 'bg-white/80 border-neutral-300 hover:bg-white text-transparent'
                            }`}
                          >
                            <Check className="h-3 w-3 stroke-[3px]" />
                          </button>

                          {/* Image preview click area */}
                          <div 
                            onClick={() => setPreviewImage(img.public_url)}
                            className="relative h-36 bg-neutral-100 dark:bg-neutral-800 cursor-pointer overflow-hidden"
                          >
                            <Image 
                              src={img.public_url} 
                              alt={img.alt_text || 'Room photo'}
                              fill
                              className="object-cover group-hover:scale-105 transition-transform duration-300"
                              sizes="(max-width: 768px) 50vw, 33vw"
                              unoptimized
                            />
                            {!img.is_active && (
                              <div className="absolute inset-0 bg-neutral-950/60 flex items-center justify-center z-5">
                                <span className="text-[10px] uppercase tracking-wider font-bold bg-red-600 text-white px-2 py-0.5 rounded shadow-xs">
                                  Inactive
                                </span>
                              </div>
                            )}
                            {isCover && (
                              <div className="absolute top-2 right-2 z-10">
                                <span className="text-[9px] uppercase tracking-wider font-black bg-indigo-600 text-white px-1.5 py-0.5 rounded shadow-xs flex items-center gap-1">
                                  <Sparkles className="h-2 w-2" /> Cover
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Display Order Controls */}
                          <div className="p-2 border-t border-neutral-100 dark:border-neutral-800/80 flex items-center justify-between text-xs">
                            <span className="font-mono text-neutral-400 text-[10px]">Order: #{img.display_order}</span>
                            <div className="flex gap-1">
                              <button 
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMoveImage(img, 'up')}
                                className="h-6 w-6 rounded border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-30"
                              >
                                <ArrowUp className="h-3 w-3" />
                              </button>
                              <button 
                                type="button"
                                disabled={idx === selectedRoomType.images.length - 1}
                                onClick={() => handleMoveImage(img, 'down')}
                                className="h-6 w-6 rounded border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-30"
                              >
                                <ArrowDown className="h-3 w-3" />
                              </button>
                            </div>
                          </div>

                          {/* Action Menu (Delete, Set Cover, Toggle Active) */}
                          <div className="p-2 bg-neutral-50/50 dark:bg-neutral-900/50 border-t border-neutral-100 dark:border-neutral-800/80 flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider">
                            <button 
                              onClick={() => handleToggleActive(img)}
                              className="text-neutral-500 hover:text-neutral-700"
                            >
                              {img.is_active ? 'Deactivate' : 'Activate'}
                            </button>
                            {!isCover && (
                              <button 
                                onClick={() => handleSetCover(img.id)}
                                className="text-indigo-600 hover:text-indigo-800"
                              >
                                Make Cover
                              </button>
                            )}
                            <button 
                              onClick={() => handleDeleteImage(img.id)}
                              className="text-red-500 hover:text-red-700"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

            </div>
          ) : (
            <div className="bg-neutral-50 dark:bg-neutral-900/30 border border-neutral-200 dark:border-neutral-800 rounded-xl p-16 text-center text-neutral-400">
              Select or configure a room type to manage the gallery.
            </div>
          )}
        </div>

      </div>

      {/* View History Modal */}
      <AnimatePresence>
        {viewHistoryAlloc && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setViewHistoryAlloc(null)}
              className="absolute inset-0 bg-black/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-md bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 shadow-xl space-y-4 text-neutral-900 dark:text-neutral-100"
            >
              <div className="flex items-start justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
                <div>
                  <h2 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                    <Clock className="h-5 w-5 text-indigo-500 dark:text-indigo-400" />
                    Room History: {viewHistoryAlloc.room_number}
                  </h2>
                </div>
                <button onClick={() => setViewHistoryAlloc(null)} className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors">
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3 text-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-[10px] font-semibold uppercase text-neutral-400 dark:text-neutral-500 block">Room Number</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{viewHistoryAlloc.room_number}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-semibold uppercase text-neutral-400 dark:text-neutral-500 block">Floor / Wing</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">Floor {viewHistoryAlloc.floor}{viewHistoryAlloc.wing ? ` - ${viewHistoryAlloc.wing}` : ''}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-[10px] font-semibold uppercase text-neutral-400 dark:text-neutral-500 block">Bed Type</span>
                    <span className="text-neutral-700 dark:text-neutral-300">{viewHistoryAlloc.bed_type}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-semibold uppercase text-neutral-400 dark:text-neutral-500 block">Capacity</span>
                    <span className="text-neutral-700 dark:text-neutral-300">{viewHistoryAlloc.capacity} guests</span>
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-semibold uppercase text-neutral-400 dark:text-neutral-500 block">Status</span>
                  {(() => {
                    const badge = STATUS_BADGES[viewHistoryAlloc.status];
                    return (
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold mt-1 ${badge.bg} ${badge.text}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                        {badge.label}
                      </span>
                    );
                  })()}
                </div>

                <div className="border-t border-neutral-100 dark:border-neutral-900 pt-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-neutral-400 dark:text-neutral-500">Created</span>
                    <span className="font-mono text-neutral-600 dark:text-neutral-400">{new Date(viewHistoryAlloc.created_at).toLocaleString()}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-neutral-400 dark:text-neutral-500">Last Updated</span>
                    <span className="font-mono text-neutral-600 dark:text-neutral-400">{new Date(viewHistoryAlloc.updated_at).toLocaleString()}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-neutral-400 dark:text-neutral-500">Display Order</span>
                    <span className="font-mono text-neutral-600 dark:text-neutral-400">#{viewHistoryAlloc.display_order}</span>
                  </div>
                </div>

                {viewHistoryAlloc.notes && (
                  <div className="border-t border-neutral-100 dark:border-neutral-900 pt-3">
                    <span className="text-[10px] font-semibold uppercase text-neutral-400 dark:text-neutral-500 block mb-1">Notes</span>
                    <p className="text-xs text-neutral-700 dark:text-neutral-300 bg-neutral-50 dark:bg-neutral-900 rounded-lg p-2.5">{viewHistoryAlloc.notes}</p>
                  </div>
                )}

                {viewHistoryAlloc.staff_notes && (
                  <div className="border-t border-neutral-100 dark:border-neutral-900 pt-3">
                    <span className="text-[10px] font-semibold uppercase text-neutral-400 dark:text-neutral-500 block mb-1">Staff Notes</span>
                    <p className="text-xs text-amber-700 dark:text-amber-450 bg-neutral-50 dark:bg-neutral-900 rounded-lg p-2.5">{viewHistoryAlloc.staff_notes}</p>
                  </div>
                )}
              </div>

              <div className="border-t border-neutral-100 dark:border-neutral-900 pt-3 flex justify-end">
                <button
                  onClick={() => setViewHistoryAlloc(null)}
                  className="rounded-lg border border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900 text-neutral-500 dark:text-neutral-400 px-4 py-2 text-xs font-semibold transition-colors"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Room Allocation Modal */}
      <AnimatePresence>
        {showAllocModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowAllocModal(false)}
              className="absolute inset-0 bg-black/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 shadow-xl space-y-5 text-neutral-900 dark:text-neutral-100"
            >
              <div className="flex items-start justify-between border-b border-neutral-100 dark:border-neutral-900 pb-4">
                <div>
                  <h2 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                    <DoorOpen className="h-5 w-5 text-indigo-550 dark:text-indigo-400" />
                    {editingAlloc ? `Edit Room ${editingAlloc.room_number}` : 'Add New Room'}
                  </h2>
                  <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                    {editingAlloc ? 'Modify room details and configuration.' : `Create a new physical room for ${selectedRoomType?.name || 'this room type'}.`}
                  </p>
                </div>
                <button onClick={() => setShowAllocModal(false)} className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors">
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleAllocSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Room Number *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. 101, 202A"
                      value={allocForm.room_number}
                      onChange={e => setAllocForm({...allocForm, room_number: e.target.value})}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 dark:placeholder-neutral-600 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Floor *</label>
                    <input
                      type="number"
                      required
                      min="0"
                      value={allocForm.floor}
                      onChange={e => setAllocForm({...allocForm, floor: parseInt(e.target.value) || 0})}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Wing / Block</label>
                    <input
                      type="text"
                      placeholder="e.g. East Wing, Tower A"
                      value={allocForm.wing}
                      onChange={e => setAllocForm({...allocForm, wing: e.target.value})}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 dark:placeholder-neutral-600 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Room Type</label>
                    <div className="w-full bg-neutral-100/50 dark:bg-neutral-900/50 text-sm border border-neutral-200 dark:border-neutral-850 rounded-lg px-3 py-2 text-neutral-700 dark:text-neutral-300 font-medium">
                      {selectedRoomType?.name || 'N/A'}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Bed Type *</label>
                    <select
                      value={allocForm.bed_type}
                      onChange={e => setAllocForm({...allocForm, bed_type: e.target.value})}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    >
                      <option value="King Bed">King Bed</option>
                      <option value="Queen Bed">Queen Bed</option>
                      <option value="Double Bed">Double Bed</option>
                      <option value="Twin Beds">Twin Beds</option>
                      <option value="Single Bed">Single Bed</option>
                      <option value="Sofa Bed">Sofa Bed</option>
                      <option value="Bunk Beds">Bunk Beds</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Max Guests *</label>
                    <input
                      type="number"
                      required
                      min="1"
                      value={allocForm.capacity}
                      onChange={e => setAllocForm({...allocForm, capacity: parseInt(e.target.value) || 1})}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Status *</label>
                    <select
                      value={allocForm.status}
                      onChange={e => setAllocForm({...allocForm, status: e.target.value as any})}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    >
                      {Object.entries(STATUS_BADGES).map(([key, val]) => (
                        <option key={key} value={key}>{val.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Base Price (₹) *</label>
                    <input
                      type="number"
                      required
                      min="0"
                      value={allocForm.base_price}
                      onChange={e => setAllocForm({...allocForm, base_price: parseFloat(e.target.value) || 0})}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Price Override (₹)</label>
                    <input
                      type="number"
                      min="0"
                      placeholder="Optional custom price"
                      value={allocForm.price_override}
                      onChange={e => setAllocForm({...allocForm, price_override: e.target.value})}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 dark:placeholder-neutral-600 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Amenities Override</label>
                  <input
                    type="text"
                    placeholder="Wi-Fi, AC, Smart TV (comma separated, overrides room type amenities)"
                    value={allocForm.amenities_override}
                    onChange={e => setAllocForm({...allocForm, amenities_override: e.target.value})}
                    className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 dark:placeholder-neutral-600 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Special Notes (Guest-facing)</label>
                    <textarea
                      rows={2}
                      placeholder="Any special notes for guests about this room"
                      value={allocForm.notes}
                      onChange={e => setAllocForm({...allocForm, notes: e.target.value})}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 dark:placeholder-neutral-600 focus:outline-none focus:ring-1 focus:ring-indigo-500/50 resize-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Internal Staff Notes</label>
                    <textarea
                      rows={2}
                      placeholder="Internal notes for housekeeping/maintenance"
                      value={allocForm.staff_notes}
                      onChange={e => setAllocForm({...allocForm, staff_notes: e.target.value})}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 dark:placeholder-neutral-600 focus:outline-none focus:ring-1 focus:ring-indigo-500/50 resize-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-3 border-t border-neutral-100 dark:border-neutral-900 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowAllocModal(false)}
                    className="rounded-lg border border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900 text-neutral-500 dark:text-neutral-400 px-4 py-2 text-xs font-semibold transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-950 px-4 py-2 text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    {editingAlloc ? 'Save Changes' : 'Add Room'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Image Preview Modal (Features 7 & 10) */}
      {previewImage && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/80 backdrop-blur-xs select-none"
          onClick={() => setPreviewImage(null)}
        >
          <button 
            onClick={() => setPreviewImage(null)}
            className="absolute top-4 right-4 text-white hover:text-neutral-300 z-50 h-8 w-8 rounded-full bg-black/40 flex items-center justify-center border border-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          
          <div 
            className="relative max-w-4xl max-h-[85vh] w-full mx-4 aspect-video rounded-2xl overflow-hidden shadow-2xl animate-scale-up"
            onClick={e => e.stopPropagation()}
          >
            <Image 
              src={previewImage} 
              alt="Preview Image"
              fill
              className="object-contain"
              unoptimized
            />
          </div>
        </div>
      )}
    </div>
  );
}
