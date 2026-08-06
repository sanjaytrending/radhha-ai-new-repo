'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  ChevronLeft, 
  ChevronRight, 
  Plus, 
  X, 
  AlertTriangle,
  User, 
  Trash,
  Hammer,
  Search,
  Filter
} from 'lucide-react';
import { csrfFetch } from '@/lib/security/csrf-client';

interface Room {
  id: string;
  room_number: string;
  room_type_id: string;
  room_type_name: string;
  base_price: string;
  status: string;
}

interface Booking {
  id: string;
  guest_id: string;
  room_id: string;
  booking_reference: string;
  check_in: string;
  check_out: string;
  status: 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled' | 'no_show';
  subtotal: string;
  tax_amount: string;
  discount_amount: string;
  total_amount: string;
  payment_status: 'pending' | 'paid' | 'partially_refunded' | 'refunded' | 'failed';
  source: string;
  guest_name: string;
  guest_phone: string;
  guest_email?: string;
  room_number: string;
}

interface RoomBlock {
  id: string;
  room_id: string;
  room_number: string;
  block_type: 'maintenance' | 'cleaning' | 'vip_hold' | 'internal_use';
  start_time: string;
  end_time: string;
  reason: string | null;
}


// Date utility functions using local time to avoid timezone issues
function parseLocalDate(dateStr: string): Date {
  const clean = dateStr.slice(0, 10);
  const [year, month, day] = clean.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function formatDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDaysArray(start: Date, count: number): Date[] {
  const arr = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    arr.push(d);
  }
  return arr;
}

const getDayName = (date: Date) => {
  return date.toLocaleDateString('en-US', { weekday: 'short' });
};
const getDayNumber = (date: Date) => {
  return date.getDate();
};
const getMonthName = (date: Date) => {
  return date.toLocaleDateString('en-US', { month: 'short' });
};

export default function BookingCalendar() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;

  const [rooms, setRooms] = useState<Room[]>([]);
  const [fetchedRoomTypes, setFetchedRoomTypes] = useState<any[]>([]);

  const [scrollTop, setScrollTop] = useState<number>(0);
  const scrollRafRef = React.useRef<number | null>(null);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const targetScrollTop = e.currentTarget.scrollTop;
    if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current);
    scrollRafRef.current = requestAnimationFrame(() => {
      setScrollTop(targetScrollTop);
    });
  };
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [roomBlocks, setRoomBlocks] = useState<RoomBlock[]>([]);
  const [loading, setLoading] = useState(true);

  // Zoom Level and Columns States
  const [zoomLevel, setZoomLevel] = useState<'7d' | '15d' | '30d' | '90d'>('15d');

  // Dragging Booking State
  const [draggedBooking, setDraggedBooking] = useState<Booking | null>(null);
  const [dragStartPos, setDragStartPos] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrentPos, setDragCurrentPos] = useState<{ x: number; y: number } | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null);
  const [dragHoverCell, setDragHoverCell] = useState<{ roomIndex: number; dayIndex: number } | null>(null);

  // Resizing Booking State
  const [resizedBooking, setResizedBooking] = useState<Booking | null>(null);
  const [resizeDirection, setResizeDirection] = useState<'left' | 'right' | null>(null);
  const [resizeStartPos, setResizeStartPos] = useState<{ x: number; y: number } | null>(null);
  const [resizeCurrentPos, setResizeCurrentPos] = useState<{ x: number; y: number } | null>(null);

  // Context Menu State
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; item: Booking | RoomBlock; isBlock: boolean } | null>(null);

  const containerRef = React.useRef<HTMLDivElement>(null);

  // Calendar parameters
  const [anchorDate, setAnchorDate] = useState<Date>(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  });
  const [viewDays, setViewDays] = useState<number>(15); // 7, 15, 30 or 90 days

  // Sync zoom level with view days
  useEffect(() => {
    if (zoomLevel === '7d') setViewDays(7);
    else if (zoomLevel === '15d') setViewDays(15);
    else if (zoomLevel === '30d') setViewDays(30);
    else if (zoomLevel === '90d') setViewDays(90);
  }, [zoomLevel]);

  // Dynamic container width tracking for auto-stretching 100% full-width grid
  const [containerWidth, setContainerWidth] = useState<number>(0);

  useEffect(() => {
    if (!containerRef.current) return;
    const updateWidth = () => {
      if (containerRef.current) {
        setContainerWidth(containerRef.current.clientWidth);
      }
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  const sidebarWidth = 240; // Enterprise room column (220-260px)
  const rowHeight = 90;     // Enterprise row height (80-90px)
  const headerHeight = 68;  // Enterprise date header height (60-70px)

  const getColWidth = () => {
    const minWidthMap = {
      '7d': 150,
      '15d': 120,
      '30d': 70,
      '90d': 36
    };
    const minWidth = minWidthMap[zoomLevel] || 120;

    if (containerWidth > 0 && viewDays > 0) {
      const availableWidth = containerWidth - sidebarWidth;
      if (availableWidth > 0) {
        const autoFitWidth = Math.floor(availableWidth / viewDays);
        return Math.max(minWidth, autoFitWidth);
      }
    }
    return minWidth;
  };
  const colWidth = getColWidth();


  // Rescheduling API function
  const updateBookingDatesAndRoom = async (bookingId: string, roomId: string, checkIn: string, checkOut: string) => {
    setIsSubmitting(true);
    try {
      const res = await csrfFetch(`/api/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          room_id: roomId,
          check_in: checkIn,
          check_out: checkOut,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast('Booking rescheduled successfully!', 'success');
        fetchCalendarData();
      } else {
        showToast(data.error || 'Failed to move booking.', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Error occurred while moving booking.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Pointer Down (Start Drag)
  const handlePointerDown = (e: React.PointerEvent, item: Booking, isBlock: boolean) => {
    if (isBlock) return;
    if ((e.target as HTMLElement).closest('.resize-handle')) return;
    
    e.preventDefault();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setDraggedBooking(item);
    setDragStartPos({ x: e.clientX, y: e.clientY });
    setDragCurrentPos({ x: e.clientX, y: e.clientY });
    setDragOffset({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
    
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  // Pointer Down on Resize Handle (Start Resize)
  const handleResizeStart = (e: React.PointerEvent, item: Booking, direction: 'left' | 'right') => {
    e.preventDefault();
    e.stopPropagation();
    setResizedBooking(item);
    setResizeDirection(direction);
    setResizeStartPos({ x: e.clientX, y: e.clientY });
    setResizeCurrentPos({ x: e.clientX, y: e.clientY });
    
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  // Pointer Move (During Drag/Resize)
  const handlePointerMove = (e: React.PointerEvent) => {
    if (draggedBooking && dragStartPos) {
      setDragCurrentPos({ x: e.clientX, y: e.clientY });

      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const relativeX = e.clientX - rect.left + containerRef.current.scrollLeft;
        const relativeY = e.clientY - rect.top + containerRef.current.scrollTop;

        const hoverRow = Math.floor((relativeY - headerHeight) / rowHeight);
        const hoverCol = Math.floor((relativeX - sidebarWidth) / colWidth);

        if (hoverRow >= 0 && hoverRow < filteredRooms.length && hoverCol >= 0 && hoverCol < dates.length) {
          setDragHoverCell({ roomIndex: hoverRow, dayIndex: hoverCol });
        } else {
          setDragHoverCell(null);
        }
      }
    } else if (resizedBooking && resizeStartPos) {
      setResizeCurrentPos({ x: e.clientX, y: e.clientY });
    }
  };

  // Pointer Up (End Drag/Resize)
  const handlePointerUp = async (e: React.PointerEvent) => {
    if (draggedBooking) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      const booking = draggedBooking;
      const hover = dragHoverCell;

      setDraggedBooking(null);
      setDragStartPos(null);
      setDragCurrentPos(null);
      setDragOffset(null);
      setDragHoverCell(null);

      if (hover) {
        const targetRoom = filteredRooms[hover.roomIndex];
        const targetDate = formatDateISO(dates[hover.dayIndex]);
        const durationNights = getDaysBetween(booking.check_in, booking.check_out);
        
        const newCheckIn = targetDate;
        const newCheckOutDate = new Date(dates[hover.dayIndex]);
        newCheckOutDate.setDate(newCheckOutDate.getDate() + durationNights);
        const newCheckOut = formatDateISO(newCheckOutDate);

        const hasConflict = bookings.some(b => {
          if (b.id === booking.id) return false;
          if (b.status === 'cancelled') return false;
          if (b.room_id !== targetRoom.id) return false;
          return newCheckIn < b.check_out.slice(0, 10) && newCheckOut > b.check_in.slice(0, 10);
        });

        const hasBlockConflict = roomBlocks.some(blk => {
          if (blk.room_id !== targetRoom.id) return false;
          const blkStart = formatDateISO(new Date(blk.start_time));
          const blkEnd = formatDateISO(new Date(blk.end_time));
          return newCheckIn < blkEnd && newCheckOut > blkStart;
        });

        if (hasConflict || hasBlockConflict) {
          showToast('Conflict detected: Target room is occupied or blocked.', 'error');
          return;
        }

        await updateBookingDatesAndRoom(booking.id, targetRoom.id, newCheckIn, newCheckOut);
      }
    } else if (resizedBooking && resizeStartPos && resizeCurrentPos && resizeDirection) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      const booking = resizedBooking;
      const direction = resizeDirection;
      const dx = resizeCurrentPos.x - resizeStartPos.x;

      setResizedBooking(null);
      setResizeDirection(null);
      setResizeStartPos(null);
      setResizeCurrentPos(null);

      const daysShifted = Math.round(dx / colWidth);
      if (daysShifted === 0) return;

      let newCheckIn = booking.check_in;
      let newCheckOut = booking.check_out;

      if (direction === 'left') {
        const d = parseLocalDate(booking.check_in);
        d.setDate(d.getDate() + daysShifted);
        newCheckIn = formatDateISO(d);
      } else {
        const d = parseLocalDate(booking.check_out);
        d.setDate(d.getDate() + daysShifted);
        newCheckOut = formatDateISO(d);
      }

      if (newCheckIn >= newCheckOut) {
        showToast('Invalid dates: Check-in must be before check-out.', 'error');
        return;
      }

      const hasConflict = bookings.some(b => {
        if (b.id === booking.id) return false;
        if (b.status === 'cancelled') return false;
        if (b.room_id !== booking.room_id) return false;
        return newCheckIn < b.check_out.slice(0, 10) && newCheckOut > b.check_in.slice(0, 10);
      });

      const hasBlockConflict = roomBlocks.some(blk => {
        if (blk.room_id !== booking.room_id) return false;
        const blkStart = formatDateISO(new Date(blk.start_time));
        const blkEnd = formatDateISO(new Date(blk.end_time));
        return newCheckIn < blkEnd && newCheckOut > blkStart;
      });

      if (hasConflict || hasBlockConflict) {
        showToast('Conflict detected: Resized date overlaps with another booking or block.', 'error');
        return;
      }

      await updateBookingDatesAndRoom(booking.id, booking.room_id, newCheckIn, newCheckOut);
    }
  };

  // Custom Context Menu Actions
  const handleContextMenu = (e: React.MouseEvent, item: Booking | RoomBlock, isBlock: boolean) => {
    e.preventDefault();
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left + containerRef.current.scrollLeft;
      const y = e.clientY - rect.top + containerRef.current.scrollTop;
      setContextMenu({ x, y, item, isBlock });
    }
  };

  // Close context menu on general click
  useEffect(() => {
    const handleCloseMenu = () => setContextMenu(null);
    window.addEventListener('click', handleCloseMenu);
    return () => window.removeEventListener('click', handleCloseMenu);
  }, []);

  const getDayOffset = (dateStr: string, startDate: Date) => {
    const d = parseLocalDate(dateStr);
    const start = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
    const diffTime = d.getTime() - start.getTime();
    return Math.round(diffTime / (1000 * 60 * 60 * 24));
  };

  const getDaysBetween = (checkInStr: string, checkOutStr: string) => {
    const checkIn = parseLocalDate(checkInStr);
    const checkOut = parseLocalDate(checkOutStr);
    const diffTime = checkOut.getTime() - checkIn.getTime();
    return Math.round(diffTime / (1000 * 60 * 60 * 24));
  };

  const isCellOccupied = (roomId: string, dateStr: string) => {
    const hasBooking = bookings.some(b => 
      b.room_id === roomId && 
      b.status !== 'cancelled' && 
      b.check_in.slice(0, 10) <= dateStr && 
      b.check_out.slice(0, 10) > dateStr
    );
    if (hasBooking) return true;

    const hasBlock = roomBlocks.some(blk => {
      const blkStart = formatDateISO(new Date(blk.start_time));
      const blkEnd = formatDateISO(new Date(blk.end_time));
      return blk.room_id === roomId && blkStart <= dateStr && blkEnd > dateStr;
    });
    return hasBlock;
  };

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [roomTypeFilter, setRoomTypeFilter] = useState('All');

  // Modals state
  const [selectedCell, setSelectedCell] = useState<{ room: Room; date: string } | null>(null);
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [selectedBlock, setSelectedBlock] = useState<RoomBlock | null>(null);

  // Form states
  const [isCreatingBooking, setIsCreatingBooking] = useState(true); // Toggle booking vs block in creation modal
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [checkOutDate, setCheckOutDate] = useState('');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [amountPaid, setAmountPaid] = useState('0');
  const [bookingSource, setBookingSource] = useState('staff');
  
  // Room block form state
  const [blockType, setBlockType] = useState<'maintenance' | 'cleaning' | 'vip_hold' | 'internal_use'>('maintenance');
  const [blockEndDate, setBlockEndDate] = useState('');
  const [blockReason, setBlockReason] = useState('');

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Toast notification state
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
  };

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  // Booking edit states
  const [isEditing, setIsEditing] = useState(false);
  const [editGuestName, setEditGuestName] = useState('');
  const [editGuestPhone, setEditGuestPhone] = useState('');
  const [editGuestEmail, setEditGuestEmail] = useState('');
  const [editCheckIn, setEditCheckIn] = useState('');
  const [editCheckOut, setEditCheckOut] = useState('');
  const [editRoomId, setEditRoomId] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  // New Booking Modal states
  const [isNewBookingModalOpen, setIsNewBookingModalOpen] = useState(false);
  const [newGuestName, setNewGuestName] = useState('');
  const [newGuestPhone, setNewGuestPhone] = useState('');
  const [newGuestEmail, setNewGuestEmail] = useState('');
  const [newRoomTypeId, setNewRoomTypeId] = useState('');
  const [newRoomId, setNewRoomId] = useState('');
  const [newCheckIn, setNewCheckIn] = useState('');
  const [newCheckOut, setNewCheckOut] = useState('');
  const [newNumGuests, setNewNumGuests] = useState('1');
  const [newStatus, setNewStatus] = useState<'pending' | 'confirmed' | 'cancelled'>('confirmed');
  const [newDiscountAmount, setNewDiscountAmount] = useState('0');
  const [newAmountPaid, setNewAmountPaid] = useState('0');
  const [newPaymentMethod, setNewPaymentMethod] = useState('Cash');

  function startEditingBooking(booking: Booking) {
    setEditGuestName(booking.guest_name);
    setEditGuestPhone(booking.guest_phone || '');
    setEditGuestEmail(booking.guest_email || '');
    setEditCheckIn(booking.check_in);
    setEditCheckOut(booking.check_out);
    setEditRoomId(booking.room_id);
    setEditError(null);
    setIsEditing(true);
  }

  async function handleEditBookingSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBooking) return;
    setIsSubmitting(true);
    setEditError(null);

    // Overbooking and conflict checks (client-side validation first)
    const conflicting = bookings.some(b => {
      if (b.id === selectedBooking.id) return false;
      if (b.status === 'cancelled') return false;
      if (b.room_id !== editRoomId) return false;

      // Overlap calculation: (StartA < EndB) and (EndA > StartB)
      return editCheckIn < b.check_out && editCheckOut > b.check_in;
    });

    const conflictingBlock = roomBlocks.some(blk => {
      if (blk.room_id !== editRoomId) return false;
      const blkStart = formatDateISO(new Date(blk.start_time));
      const blkEnd = formatDateISO(new Date(blk.end_time));
      return editCheckIn < blkEnd && editCheckOut > blkStart;
    });

    if (conflicting || conflictingBlock) {
      setEditError('Conflict detected: This room is already occupied or blocked during selected dates.');
      setIsSubmitting(false);
      return;
    }

    try {
      const res = await csrfFetch(`/api/bookings/${selectedBooking.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          check_in: editCheckIn,
          check_out: editCheckOut,
          room_id: editRoomId,
          guest_name: editGuestName,
          guest_phone: editGuestPhone,
          guest_email: editGuestEmail,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setIsEditing(false);
        setSelectedBooking(null);
        fetchCalendarData();
        showToast('Booking updated successfully!', 'success');
      } else {
        setEditError(data.error || 'Failed to update booking.');
      }
    } catch (err: any) {
      setEditError(err.message || 'Error occurred while saving booking.');
    } finally {
      setIsSubmitting(false);
    }
  }

  // Derived room types configuration with pricing mapping
  const uniqueRoomTypesMap: Record<string, { id: string; name: string; price: string }> = {};

  // First seed map with fetched room types from API
  fetchedRoomTypes.forEach((rt: any) => {
    if (rt.id) {
      uniqueRoomTypesMap[rt.id] = {
        id: rt.id,
        name: rt.name,
        price: String(rt.base_price || '0'),
      };
    }
  });

  // Then populate/supplement with active rooms
  rooms.forEach((r) => {
    if (r.room_type_id && !uniqueRoomTypesMap[r.room_type_id]) {
      uniqueRoomTypesMap[r.room_type_id] = {
        id: r.room_type_id,
        name: r.room_type_name,
        price: r.base_price,
      };
    }
  });

  const derivedRoomTypes = Object.values(uniqueRoomTypesMap);

  const handleNewBookingClick = () => {
    const todayStr = formatDateISO(new Date());
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = formatDateISO(tomorrow);

    setNewCheckIn(todayStr);
    setNewCheckOut(tomorrowStr);
    setNewGuestName('');
    setNewGuestPhone('');
    setNewGuestEmail('');
    setNewNumGuests('1');
    setNewStatus('confirmed');
    setNewDiscountAmount('0');
    setNewAmountPaid('0');
    setNewPaymentMethod('Cash');
    setFormError(null);

    const roomTypesList = Object.values(uniqueRoomTypesMap);
    if (roomTypesList.length > 0) {
      const firstType = roomTypesList[0];
      setNewRoomTypeId(firstType.id);
      const matchingRooms = rooms.filter(r => r.room_type_id === firstType.id);
      if (matchingRooms.length > 0) {
        setNewRoomId(matchingRooms[0].id);
      } else {
        setNewRoomId('');
      }
    } else {
      setNewRoomTypeId('');
      setNewRoomId('');
    }

    setIsNewBookingModalOpen(true);
  };

  const handleRoomTypeChange = (typeId: string) => {
    setNewRoomTypeId(typeId);
    const matchingRooms = rooms.filter(r => r.room_type_id === typeId);
    if (matchingRooms.length > 0) {
      setNewRoomId(matchingRooms[0].id);
    } else {
      setNewRoomId('');
    }
  };

  const handleNewBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoomId) {
      setFormError('Please select a valid room.');
      return;
    }
    setIsSubmitting(true);
    setFormError(null);

    // Overbooking and conflict checks
    const conflicting = bookings.some(b => {
      if (b.status === 'cancelled') return false;
      if (b.room_id !== newRoomId) return false;
      return newCheckIn < b.check_out && newCheckOut > b.check_in;
    });

    const conflictingBlock = roomBlocks.some(blk => {
      if (blk.room_id !== newRoomId) return false;
      const blkStart = formatDateISO(new Date(blk.start_time));
      const blkEnd = formatDateISO(new Date(blk.end_time));
      return newCheckIn < blkEnd && newCheckOut > blkStart;
    });

    if (conflicting || conflictingBlock) {
      setFormError('Conflict detected: This room is already occupied or blocked during selected dates.');
      setIsSubmitting(false);
      return;
    }

    try {
      const res = await csrfFetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          guest_name: newGuestName,
          guest_phone: newGuestPhone || undefined,
          guest_email: newGuestEmail || undefined,
          room_id: newRoomId,
          check_in: newCheckIn,
          check_out: newCheckOut,
          discount_amount: newDiscountAmount,
          payment_method: newPaymentMethod,
          amount_paid: newAmountPaid,
          status: newStatus,
          source: 'staff',
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setIsNewBookingModalOpen(false);
        fetchCalendarData();
        showToast(`Booking created successfully! Ref: ${data.booking?.booking_reference || ''}`, 'success');
      } else {
        setFormError(data.error || 'Failed to create booking.');
      }
    } catch (err: any) {
      setFormError(err.message || 'Error occurred while saving booking.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const dates = getDaysArray(anchorDate, viewDays);

  async function fetchCalendarData() {
    try {
      setLoading(true);
      const roomsRes = await csrfFetch(`/api/rooms?hotel_id=${hotelId}`);
      const bookingsRes = await csrfFetch(`/api/bookings?hotel_id=${hotelId}`);
      const blocksRes = await csrfFetch(`/api/bookings/blocks?hotel_id=${hotelId}`);
      const roomTypesRes = await csrfFetch(`/api/rooms/types?hotel_id=${hotelId}`);

      const roomsData = await roomsRes.json();
      const bookingsData = await bookingsRes.json();
      const blocksData = await blocksRes.json();
      const roomTypesData = await roomTypesRes.json().catch(() => ({}));

      if (roomsData.success) setRooms(roomsData.rooms);
      if (bookingsData.success) setBookings(bookingsData.bookings);
      if (blocksData.success) setRoomBlocks(blocksData.room_blocks);
      if (roomTypesData.success && roomTypesData.room_types) setFetchedRoomTypes(roomTypesData.room_types);
    } catch (err) {
      console.error('[Fetch Calendar Data Failed]:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (hotelId) fetchCalendarData();
  }, [hotelId]);

  const handlePrev = () => {
    const newAnchor = new Date(anchorDate);
    newAnchor.setDate(anchorDate.getDate() - viewDays);
    setAnchorDate(newAnchor);
  };

  const handleNext = () => {
    const newAnchor = new Date(anchorDate);
    newAnchor.setDate(anchorDate.getDate() + viewDays);
    setAnchorDate(newAnchor);
  };

  const handleToday = () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    setAnchorDate(today);
  };

  // Keyboard navigation shortcuts for receptionist efficiency
  useEffect(() => {
    const handleCalendarShortcuts = (e: KeyboardEvent) => {
      // Do not trigger when input is active
      const activeEl = document.activeElement;
      if (
        activeEl && 
        (activeEl.tagName === 'INPUT' || 
         activeEl.tagName === 'TEXTAREA' || 
         activeEl.getAttribute('contenteditable') === 'true')
      ) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        handleToday();
      } else if (e.key === '1') {
        e.preventDefault();
        setViewDays(15);
      } else if (e.key === '2') {
        e.preventDefault();
        setViewDays(30);
      } else if (e.key === 'Escape' || e.key === 'Esc') {
        e.preventDefault();
        setSelectedCell(null);
        setSelectedBooking(null);
        setSelectedBlock(null);
      }
    };

    window.addEventListener('keydown', handleCalendarShortcuts);
    return () => window.removeEventListener('keydown', handleCalendarShortcuts);
  }, [anchorDate, viewDays]);

  const handleCellClick = (room: Room, dateStr: string) => {
    setSelectedCell({ room, date: dateStr });
    
    // Reset forms
    setGuestName('');
    setGuestPhone('');
    setGuestEmail('');
    setDiscountAmount('0');
    setPaymentMethod('Cash');
    setAmountPaid('0');
    setBookingSource('staff');
    setFormError(null);

    // Set default check-out date to next day
    const checkIn = parseLocalDate(dateStr);
    const nextDay = new Date(checkIn);
    nextDay.setDate(checkIn.getDate() + 1);
    setCheckOutDate(formatDateISO(nextDay));

    // Reset room block form
    setBlockType('maintenance');
    setBlockEndDate(formatDateISO(nextDay));
    setBlockReason('');
  };

  const handleCreateBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCell) return;
    setIsSubmitting(true);
    setFormError(null);

    try {
      const res = await csrfFetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          guest_name: guestName,
          guest_phone: guestPhone || undefined,
          guest_email: guestEmail || undefined,
          room_id: selectedCell.room.id,
          check_in: selectedCell.date,
          check_out: checkOutDate,
          discount_amount: discountAmount,
          payment_method: paymentMethod,
          amount_paid: amountPaid,
          source: bookingSource,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create booking');
      }

      fetchCalendarData();
      setSelectedCell(null);
      showToast(`Booking created successfully! Ref: ${data.booking?.booking_reference || ''}`, 'success');
    } catch (err: any) {
      setFormError(err.message || 'Error occurred');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateBlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCell) return;
    setIsSubmitting(true);
    setFormError(null);

    try {
      const res = await csrfFetch('/api/bookings/blocks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          room_id: selectedCell.room.id,
          block_type: blockType,
          start_time: `${selectedCell.date}T12:00:00`,
          end_time: `${blockEndDate}T11:00:00`,
          reason: blockReason,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create block');
      }

      fetchCalendarData();
      setSelectedCell(null);
      showToast('Room block hold created successfully!', 'success');
    } catch (err: any) {
      setFormError(err.message || 'Error occurred');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStatusTransition = async (bookingId: string, newStatus: string) => {
    try {
      const res = await csrfFetch(`/api/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          status: newStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to transition status');

      await fetchCalendarData();
      setSelectedBooking(null);
      showToast(`Booking status updated to ${newStatus}!`, 'success');
    } catch (err: any) {
      alert(`Error: ${err.message}`);
    }
  };

  // Filter rooms
  const uniqueRoomTypes = Array.from(new Set(rooms.map(r => r.room_type_name)));
  const filteredRooms = rooms.filter(room => {
    const matchesSearch = room.room_number.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          room.room_type_name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesType = roomTypeFilter === 'All' || room.room_type_name === roomTypeFilter;
    return matchesSearch && matchesType;
  });

  const getStatusColor = (status: Booking['status']) => {
    switch (status) {
      case 'confirmed':
        return 'bg-blue-600 text-white border-blue-500 shadow-sm hover:bg-blue-500 dark:bg-blue-600 dark:border-blue-400 dark:text-white';
      case 'checked_in':
        return 'bg-emerald-600 text-white border-emerald-500 shadow-sm hover:bg-emerald-500 dark:bg-emerald-600 dark:border-emerald-400 dark:text-white';
      case 'checked_out':
      case 'cancelled':
        return 'bg-slate-600 text-slate-200 border-slate-500 shadow-2xs hover:bg-slate-500 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-200';
      case 'pending':
        return 'bg-purple-600 text-white border-purple-500 shadow-sm hover:bg-purple-500 dark:bg-purple-600 dark:border-purple-400 dark:text-white';
      case 'no_show':
        return 'bg-rose-700 text-white border-rose-600 shadow-2xs dark:bg-rose-800 dark:border-rose-500 dark:text-white';
      default:
        return 'bg-blue-600 text-white border-blue-500';
    }
  };

  const getBlockColor = (type: RoomBlock['block_type']) => {
    switch (type) {
      case 'maintenance':
        return 'bg-amber-600 text-white border-amber-500 shadow-sm [background-image:repeating-linear-gradient(-45deg,rgba(255,255,255,0.15)_0px,rgba(255,255,255,0.15)_8px,transparent_8px,transparent_16px)] dark:bg-amber-700 dark:border-amber-400';
      case 'cleaning':
        return 'bg-teal-600 text-white border-teal-500 shadow-sm dark:bg-teal-700 dark:border-teal-400';
      case 'vip_hold':
      case 'internal_use':
        return 'bg-rose-600 text-white border-rose-500 shadow-sm dark:bg-rose-700 dark:border-rose-400';
    }
  };

  return (
    <div className="space-y-6">
      {/* Calendar Header Control Row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Booking Calendar</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Live room occupancy schedule, maintenance holds, and front-desk planning.</p>
        </div>

        {/* Calendar Nav Hotkeys list */}
        <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-900 px-2 py-1 rounded text-[10px] text-slate-500 font-mono border border-slate-200 dark:border-slate-800">
          <span className="font-semibold text-slate-400">Navigation Hotkeys:</span>
          <span><kbd className="bg-white dark:bg-slate-800 border px-1 rounded shadow-2xs">←</kbd> Prev</span>
          <span><kbd className="bg-white dark:bg-slate-800 border px-1 rounded shadow-2xs">→</kbd> Next</span>
          <span><kbd className="bg-white dark:bg-slate-800 border px-1 rounded shadow-2xs">T</kbd> Today</span>
          <span><kbd className="bg-white dark:bg-slate-800 border px-1 rounded shadow-2xs">1</kbd> 15d</span>
          <span><kbd className="bg-white dark:bg-slate-800 border px-1 rounded shadow-2xs">2</kbd> 30d</span>
          <span><kbd className="bg-white dark:bg-slate-800 border px-1 rounded shadow-2xs">Esc</kbd> Clear</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Zoom Levels */}
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-1">
            {(['7d', '15d', '30d', '90d'] as const).map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setZoomLevel(z)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-all ${
                  zoomLevel === z
                    ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                    : 'text-slate-500 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {z.toUpperCase()}
              </button>
            ))}
          </div>

          {/* Nav Controls */}
          <div className="flex items-center gap-1">
            <button
              onClick={handlePrev}
              className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 hover:bg-slate-50 dark:hover:bg-slate-900"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={handleToday}
              className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-900"
            >
              Today
            </button>
            <button
              onClick={handleNext}
              className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 hover:bg-slate-50 dark:hover:bg-slate-900"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* New Booking Action */}
          <button
            onClick={handleNewBookingClick}
            className="rounded-lg bg-blue-600 hover:bg-blue-500 text-white dark:bg-blue-600 dark:hover:bg-blue-500 px-3.5 py-2 text-xs font-bold transition-colors flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="h-4 w-4" />
            New Booking
          </button>
        </div>
      </div>

      {/* Filter and search bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-2xs">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search room number or type..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-transparent pl-9 pr-4 py-2 text-sm border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-400"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-slate-400" />
          <select
            value={roomTypeFilter}
            onChange={(e) => setRoomTypeFilter(e.target.value)}
            className="bg-transparent border border-slate-200 dark:border-slate-800 rounded-lg text-sm px-3 py-2 focus:outline-none"
          >
            <option value="All">All Room Types</option>
            {uniqueRoomTypes.map((type) => (
              <option key={type} value={type}>{type}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Grid Table Container - Clean background (Issue 6 Fix) */}
      <div 
        ref={containerRef}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onScroll={handleScroll}
        className="w-full overflow-auto border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-950 relative select-none shadow-xl h-[calc(100vh-170px)] min-h-[500px]"
      >
        <div 
          className="relative min-w-full" 
          style={{ 
            width: `${sidebarWidth + dates.length * colWidth}px`,
            height: `${headerHeight + filteredRooms.length * rowHeight}px` 
          }}
        >
          {/* Timeline Dates Header (Issue 4 Fix: Thu / 06 Aug format) */}
          <div 
            className="sticky top-0 z-30 flex border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 shadow-xs"
            style={{ height: `${headerHeight}px`, width: '100%' }}
          >
            {/* Sticky Room Sidebar Header Corner */}
            <div 
              className="sticky left-0 top-0 z-40 bg-slate-100 dark:bg-slate-850 border-r border-slate-200 dark:border-slate-800 flex flex-col justify-center px-4 font-bold text-xs text-slate-800 dark:text-slate-200 shadow-xs"
              style={{ width: `${sidebarWidth}px`, minWidth: `${sidebarWidth}px`, height: `${headerHeight}px` }}
            >
              <div className="flex items-center justify-between font-extrabold text-xs tracking-tight">
                <span>Rooms ({filteredRooms.length})</span>
                <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                  {zoomLevel.toUpperCase()}
                </span>
              </div>
              <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                Timeline Grid
              </div>
            </div>
            {dates.map((date) => {
              const dateStr = formatDateISO(date);
              const isToday = dateStr === formatDateISO(new Date());
              const isWeekend = date.getDay() === 0 || date.getDay() === 6;
              const formattedDayNum = String(getDayNumber(date)).padStart(2, '0');

              return (
                <div
                  key={date.toISOString()}
                  className={`flex-shrink-0 border-r border-slate-200 dark:border-slate-800/80 flex flex-col justify-center items-center relative transition-colors ${
                    isToday 
                      ? 'bg-blue-500/15 dark:bg-blue-600/20 font-bold text-blue-600 dark:text-blue-400 ring-1 ring-inset ring-blue-500/30' 
                      : isWeekend
                      ? 'bg-slate-100/70 dark:bg-slate-900/90 text-slate-700 dark:text-slate-300'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400'
                  }`}
                  style={{ width: `${colWidth}px`, minWidth: `${colWidth}px`, maxWidth: `${colWidth}px`, height: '100%' }}
                >
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {getDayName(date)}
                  </div>
                  <div className="text-sm font-extrabold text-slate-900 dark:text-white leading-tight mt-0.5">
                    {formattedDayNum} {getMonthName(date)}
                  </div>

                  {isToday && (
                    <span className="absolute bottom-1 px-1.5 py-0.2 text-[8px] font-black uppercase tracking-widest bg-blue-600 text-white rounded-full shadow-2xs">
                      TODAY
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Timeline Grid Body */}
          <div 
            className="relative"
            style={{ 
              height: `${filteredRooms.length * rowHeight}px`,
              width: '100%',
              overflow: 'visible'
            }}
          >
            {loading ? (
              /* Issue 13 Fix: Skeleton rows during loading */
              <div className="p-4 space-y-3">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="flex items-center gap-4 animate-pulse">
                    <div className="w-[240px] h-[70px] bg-slate-200 dark:bg-slate-800 rounded-lg" />
                    <div className="flex-1 h-[70px] bg-slate-100 dark:bg-slate-900 rounded-lg" />
                  </div>
                ))}
              </div>
            ) : filteredRooms.length === 0 ? (
              /* Issue 14 Fix: Empty state banner */
              <div 
                className="absolute inset-0 flex flex-col items-center justify-center text-sm text-slate-500 dark:text-slate-400 font-medium"
                style={{ height: '200px' }}
              >
                <p>No reservations for this period.</p>
                <button onClick={handleToday} className="mt-2 text-xs text-blue-600 font-semibold hover:underline">
                  Jump to Today
                </button>
              </div>
            ) : (
              (() => {
                const viewportHeight = containerRef.current?.clientHeight || 600;
                const visibleStartIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - 3);
                const visibleEndIdx = Math.min(filteredRooms.length, Math.ceil((scrollTop + viewportHeight) / rowHeight) + 3);
                return filteredRooms.slice(visibleStartIdx, visibleEndIdx).map((room, sliceIdx) => {
                  const roomIndex = visibleStartIdx + sliceIdx;
                  return (
                    <MemoizedRoomRow
                      key={room.id}
                      room={room}
                      roomIndex={roomIndex}
                      rowHeight={rowHeight}
                      sidebarWidth={sidebarWidth}
                      colWidth={colWidth}
                      dates={dates}
                      bookings={bookings.filter(b => String(b.room_id) === String(room.id) && b.status !== 'cancelled')}
                      roomBlocks={roomBlocks.filter(b => String(b.room_id) === String(room.id))}
                      anchorDate={anchorDate}
                      viewDays={viewDays}
                      isHoveredRow={dragHoverCell?.roomIndex === roomIndex}
                      hoverDayIndex={dragHoverCell?.roomIndex === roomIndex ? dragHoverCell.dayIndex : null}
                      draggedBooking={draggedBooking}
                      dragStartPos={dragStartPos}
                      dragCurrentPos={dragCurrentPos}
                      dragOffset={dragOffset}
                      resizedBooking={resizedBooking}
                      resizeStartPos={resizeStartPos}
                      resizeCurrentPos={resizeCurrentPos}
                      resizeDirection={resizeDirection}
                      handleCellClick={handleCellClick}
                      handlePointerDown={handlePointerDown}
                      handleContextMenu={handleContextMenu}
                      setSelectedBooking={setSelectedBooking}
                      setSelectedBlock={setSelectedBlock}
                      handleResizeStart={handleResizeStart}
                      isCellOccupied={isCellOccupied}
                      formatDateISO={formatDateISO}
                      getDaysBetween={getDaysBetween}
                      getDayOffset={getDayOffset}
                      getStatusColor={getStatusColor}
                      getBlockColor={getBlockColor}
                    />
                  );
                });
              })()
            )}
          </div>

          {/* Right-click Context Menu */}
          {contextMenu && (
            <div
              className="absolute z-50 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg shadow-lg py-1 text-xs text-neutral-850 dark:text-neutral-200 pointer-events-auto"
              style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px`, minWidth: '130px' }}
              onClick={(e) => e.stopPropagation()}
            >
              {contextMenu.isBlock ? (
                <>
                  <button
                    onClick={() => { setSelectedBlock(contextMenu.item as RoomBlock); setContextMenu(null); }}
                    className="w-full text-left px-3 py-2 hover:bg-neutral-50 dark:hover:bg-neutral-800 font-medium"
                  >
                    View Details
                  </button>
                  <button
                    onClick={async () => {
                      const block = contextMenu.item as RoomBlock;
                      if (confirm('Are you sure you want to delete this block hold?')) {
                        setLoading(true);
                        try {
                          const res = await csrfFetch('/api/bookings/blocks', {
                            method: 'DELETE',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ block_id: block.id, hotel_id: hotelId }),
                          });
                          if (res.ok) {
                            showToast('Room block hold deleted.', 'success');
                            fetchCalendarData();
                          } else {
                            const data = await res.json();
                            showToast(data.error || 'Failed to delete block.', 'error');
                          }
                        } catch (err: any) {
                          showToast(err.message || 'Error occurred.', 'error');
                        } finally {
                          setLoading(false);
                        }
                      }
                      setContextMenu(null);
                    }}
                    className="w-full text-left px-3 py-2 text-rose-600 hover:bg-neutral-50 dark:hover:bg-neutral-800 font-medium border-t border-neutral-100 dark:border-neutral-800"
                  >
                    Delete Hold
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => { setSelectedBooking(contextMenu.item as Booking); setIsEditing(false); setContextMenu(null); }}
                    className="w-full text-left px-3 py-2 hover:bg-neutral-50 dark:hover:bg-neutral-800 font-medium"
                  >
                    View Details
                  </button>
                  <button
                    onClick={() => { setSelectedBooking(contextMenu.item as Booking); setIsEditing(true); startEditingBooking(contextMenu.item as Booking); setContextMenu(null); }}
                    className="w-full text-left px-3 py-2 hover:bg-neutral-50 dark:hover:bg-neutral-800 font-medium"
                  >
                    Edit Details
                  </button>
                  <button
                    onClick={() => { handleStatusTransition((contextMenu.item as Booking).id, 'checked_in'); setContextMenu(null); }}
                    disabled={(contextMenu.item as Booking).status !== 'confirmed'}
                    className="w-full text-left px-3 py-2 hover:bg-neutral-50 dark:hover:bg-neutral-800 font-medium disabled:opacity-40"
                  >
                    Check In
                  </button>
                  <button
                    onClick={() => { handleStatusTransition((contextMenu.item as Booking).id, 'checked_out'); setContextMenu(null); }}
                    disabled={(contextMenu.item as Booking).status !== 'checked_in'}
                    className="w-full text-left px-3 py-2 hover:bg-neutral-50 dark:hover:bg-neutral-800 font-medium disabled:opacity-40"
                  >
                    Check Out
                  </button>
                  <button
                    onClick={() => { handleStatusTransition((contextMenu.item as Booking).id, 'cancelled'); setContextMenu(null); }}
                    disabled={['cancelled', 'checked_out'].includes((contextMenu.item as Booking).status)}
                    className="w-full text-left px-3 py-2 text-rose-600 hover:bg-neutral-50 dark:hover:bg-neutral-800 font-medium disabled:opacity-40 border-t border-neutral-100 dark:border-neutral-800"
                  >
                    Cancel Booking
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* AnimatePresence for overlays */}
      <AnimatePresence>
        {/* Detail Booking Popup */}
        {selectedBooking && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedBooking(null)}
              className="absolute inset-0 bg-black/40 backdrop-blur-xs"
            />
            {/* Box */}
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-md bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 shadow-xl space-y-6"
            >
              {isEditing ? (
                /* EDIT FORM */
                <form onSubmit={handleEditBookingSubmit} className="space-y-4">
                  <div className="flex items-start justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
                    <div>
                      <h2 className="text-base font-bold">Edit Booking: {selectedBooking.booking_reference}</h2>
                    </div>
                    <button 
                      type="button"
                      onClick={() => setIsEditing(false)} 
                      className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {editError && (
                    <div className="rounded-lg bg-rose-50 text-rose-800 dark:bg-rose-950/30 dark:text-rose-300 p-3 text-xs flex items-center gap-2 border border-rose-100 dark:border-rose-900/50">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>{editError}</span>
                    </div>
                  )}

                  <div className="space-y-3">
                    <div>
                      <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Guest Full Name *</label>
                      <input
                        type="text"
                        required
                        value={editGuestName}
                        onChange={(e) => setEditGuestName(e.target.value)}
                        className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">WhatsApp / Phone</label>
                        <input
                          type="tel"
                          value={editGuestPhone}
                          onChange={(e) => setEditGuestPhone(e.target.value)}
                          className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Email Address</label>
                        <input
                          type="email"
                          value={editGuestEmail}
                          onChange={(e) => setEditGuestEmail(e.target.value)}
                          className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Check-in Date *</label>
                        <input
                          type="date"
                          required
                          value={editCheckIn}
                          onChange={(e) => setEditCheckIn(e.target.value)}
                          className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Check-out Date *</label>
                        <input
                          type="date"
                          required
                          value={editCheckOut}
                          onChange={(e) => setEditCheckOut(e.target.value)}
                          className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Assigned Room *</label>
                      <select
                        value={editRoomId}
                        onChange={(e) => setEditRoomId(e.target.value)}
                        className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                      >
                        {rooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            Room {r.room_number} - {r.room_type_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 border-t border-neutral-100 dark:border-neutral-900 pt-4">
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="rounded-lg border border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900 px-4 py-2 text-xs font-semibold"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-950 px-4 py-2 text-xs font-bold transition-colors disabled:opacity-50"
                    >
                      {isSubmitting ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </form>
              ) : (
                /* DETAIL VIEW */
                <>
                  <div className="flex items-start justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
                    <div>
                      <span className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${getStatusColor(selectedBooking.status)}`}>
                        {selectedBooking.status.replace('_', ' ')}
                      </span>
                      <h2 className="text-base font-bold mt-2">Reservation {selectedBooking.booking_reference}</h2>
                    </div>
                    <button 
                      onClick={() => setSelectedBooking(null)} 
                      className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="space-y-4 text-sm">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <span className="text-[10px] font-semibold uppercase text-neutral-400 block">Guest Name</span>
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5 mt-1">
                          <User className="h-4 w-4 text-neutral-400" />
                          {selectedBooking.guest_name}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-semibold uppercase text-neutral-400 block">Contact Phone</span>
                        <span className="font-mono text-neutral-800 dark:text-neutral-200 mt-1 block">
                          {selectedBooking.guest_phone || 'None'}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <span className="text-[10px] font-semibold uppercase text-neutral-400 block">Check-in Date</span>
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200 mt-1 block">{selectedBooking.check_in}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-semibold uppercase text-neutral-400 block">Check-out Date</span>
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200 mt-1 block">{selectedBooking.check_out}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <span className="text-[10px] font-semibold uppercase text-neutral-400 block">Assigned Room</span>
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200 mt-1 block">Room {selectedBooking.room_number}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-semibold uppercase text-neutral-400 block">Booking Source</span>
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200 mt-1 block capitalize">{selectedBooking.source}</span>
                      </div>
                    </div>

                    <div className="border-t border-neutral-100 dark:border-neutral-900 pt-4 flex items-center justify-between">
                      <div>
                        <span className="text-[10px] font-semibold uppercase text-neutral-400 block">Pricing Total</span>
                        <span className="text-base font-bold text-neutral-800 dark:text-neutral-200 mt-0.5 block">${selectedBooking.total_amount}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-semibold uppercase text-neutral-400 block text-right">Payment Status</span>
                        <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200 block capitalize text-right mt-0.5">{selectedBooking.payment_status}</span>
                      </div>
                    </div>
                  </div>

                  {/* Status Actions */}
                  <div className="flex flex-wrap gap-2 border-t border-neutral-100 dark:border-neutral-900 pt-4">
                    {selectedBooking.status !== 'cancelled' && selectedBooking.status !== 'checked_out' && (
                      <button 
                        onClick={() => startEditingBooking(selectedBooking)}
                        className="flex-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-950 py-2 text-xs font-bold transition-colors"
                      >
                        Edit Details
                      </button>
                    )}
                    {selectedBooking.status === 'pending' && (
                      <button 
                        onClick={() => handleStatusTransition(selectedBooking.id, 'confirmed')}
                        className="flex-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white py-2 text-xs font-bold transition-colors"
                      >
                        Confirm
                      </button>
                    )}
                    {selectedBooking.status === 'confirmed' && (
                      <button 
                        onClick={() => handleStatusTransition(selectedBooking.id, 'checked_in')}
                        className="flex-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white py-2 text-xs font-bold transition-colors"
                      >
                        Check In
                      </button>
                    )}
                    {selectedBooking.status === 'checked_in' && (
                      <button 
                        onClick={() => handleStatusTransition(selectedBooking.id, 'checked_out')}
                        className="flex-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white py-2 text-xs font-bold transition-colors"
                      >
                        Check Out
                      </button>
                    )}
                    {selectedBooking.status !== 'cancelled' && selectedBooking.status !== 'checked_out' && (
                      <button 
                        onClick={() => handleStatusTransition(selectedBooking.id, 'cancelled')}
                        className="rounded-lg border border-red-200 hover:bg-red-50 text-red-600 dark:border-red-900/50 dark:hover:bg-red-950/20 px-3 py-2 text-xs font-bold transition-colors"
                      >
                        Cancel
                      </button>
                    )}
                    <a
                      href={`/dashboard/guests/${selectedBooking.guest_id}`}
                      className="rounded-lg border border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900 px-3 py-2 text-xs font-bold text-center block"
                    >
                      Guest CRM Profile
                    </a>
                  </div>
                </>
              )}
            </motion.div>
          </div>
        )}

        {/* Room Block Popup */}
        {selectedBlock && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedBlock(null)}
              className="absolute inset-0 bg-black/40 backdrop-blur-xs"
            />
            {/* Box */}
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-md bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 shadow-xl space-y-6"
            >
              <div className="flex items-start justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
                <div>
                  <span className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold uppercase bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300`}>
                    Room Block
                  </span>
                  <h2 className="text-base font-bold mt-2">Room {selectedBlock.room_number} Maintenance Hold</h2>
                </div>
                <button 
                  onClick={() => setSelectedBlock(null)} 
                  className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-4 text-sm">
                <div>
                  <span className="text-[10px] font-semibold uppercase text-neutral-400 block">Block Reason / Category</span>
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200 mt-1 block capitalize">
                    {selectedBlock.block_type.replace('_', ' ')}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className="text-[10px] font-semibold uppercase text-neutral-400 block">Start Date/Time</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200 mt-1 block">
                      {new Date(selectedBlock.start_time).toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-semibold uppercase text-neutral-400 block">End Date/Time</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200 mt-1 block">
                      {new Date(selectedBlock.end_time).toLocaleString()}
                    </span>
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-semibold uppercase text-neutral-400 block">Remarks</span>
                  <p className="mt-1 text-neutral-700 dark:text-neutral-300 font-mono text-xs bg-neutral-50 dark:bg-neutral-900 p-2.5 rounded-lg border border-neutral-100 dark:border-neutral-900">
                    {selectedBlock.reason || 'No specific descriptions provided.'}
                  </p>
                </div>
              </div>

              <div className="border-t border-neutral-100 dark:border-neutral-900 pt-4 flex gap-2">
                <button
                  onClick={async () => {
                    if (confirm('Cancel and remove this room block hold?')) {
                      try {
                        const res = await csrfFetch(`/api/bookings/blocks`, {
                          method: 'DELETE',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ block_id: selectedBlock.id, hotel_id: hotelId }),
                        });
                        if (!res.ok) throw new Error('Deletion failed');
                        await fetchCalendarData();
                        setSelectedBlock(null);
                      } catch (err: any) {
                        alert(err.message);
                      }
                    }
                  }}
                  className="w-full flex justify-center items-center gap-1.5 rounded-lg border border-red-200 hover:bg-red-50 text-red-600 dark:border-red-950 dark:hover:bg-red-950/20 py-2.5 text-xs font-bold transition-colors"
                >
                  <Trash className="h-3.5 w-3.5" />
                  Remove Block Hold
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Creation Dialog Drawer Modal */}
        {selectedCell && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedCell(null)}
              className="absolute inset-0 bg-black/40 backdrop-blur-xs"
            />
            {/* Box */}
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-lg bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 shadow-xl space-y-6"
            >
              <div className="flex items-start justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
                <div>
                  <h2 className="text-base font-bold">New Operation: Room {selectedCell.room.room_number}</h2>
                  <p className="text-xs text-neutral-400 mt-0.5">Start Date: {selectedCell.date}</p>
                </div>
                <button 
                  onClick={() => setSelectedCell(null)} 
                  className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Mode Toggle tabs */}
              <div className="grid grid-cols-2 bg-neutral-100 dark:bg-neutral-900 p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => setIsCreatingBooking(true)}
                  className={`py-1.5 text-xs font-semibold rounded-md transition-all ${isCreatingBooking ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-xs' : 'text-neutral-500'}`}
                >
                  Create Booking
                </button>
                <button
                  type="button"
                  onClick={() => setIsCreatingBooking(false)}
                  className={`py-1.5 text-xs font-semibold rounded-md transition-all ${!isCreatingBooking ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-xs' : 'text-neutral-500'}`}
                >
                  Add Room Block (Maintenance)
                </button>
              </div>

              {formError && (
                <div className="rounded-lg bg-rose-50 text-rose-800 dark:bg-rose-950/30 dark:text-rose-300 p-3 text-xs flex items-center gap-2 border border-rose-100 dark:border-rose-900/50">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {isCreatingBooking ? (
                /* CREATE BOOKING FORM */
                <form onSubmit={handleCreateBookingSubmit} className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Guest Full Name *</label>
                      <input
                        type="text"
                        required
                        placeholder="John Doe"
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-neutral-400"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">WhatsApp / Phone</label>
                      <input
                        type="tel"
                        placeholder="+1234567890"
                        value={guestPhone}
                        onChange={(e) => setGuestPhone(e.target.value)}
                        className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-neutral-400"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Email Address</label>
                      <input
                        type="email"
                        placeholder="john@example.com"
                        value={guestEmail}
                        onChange={(e) => setGuestEmail(e.target.value)}
                        className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-neutral-400"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Check-out Date *</label>
                      <input
                        type="date"
                        required
                        value={checkOutDate}
                        onChange={(e) => setCheckOutDate(e.target.value)}
                        className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Source</label>
                      <select
                        value={bookingSource}
                        onChange={(e) => setBookingSource(e.target.value)}
                        className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                      >
                        <option value="staff">Staff Walk-In</option>
                        <option value="phone_call">Phone Call</option>
                        <option value="website">Website</option>
                        <option value="whatsapp">WhatsApp</option>
                        <option value="ota">OTA Portal</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Discount ($)</label>
                      <input
                        type="number"
                        min="0"
                        value={discountAmount}
                        onChange={(e) => setDiscountAmount(e.target.value)}
                        className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Amount Paid ($)</label>
                      <input
                        type="number"
                        min="0"
                        value={amountPaid}
                        onChange={(e) => setAmountPaid(e.target.value)}
                        className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 border-t border-neutral-100 dark:border-neutral-900 pt-4">
                    <button
                      type="button"
                      onClick={() => setSelectedCell(null)}
                      className="rounded-lg border border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900 px-4 py-2 text-xs font-semibold"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-950 px-4 py-2 text-xs font-bold transition-colors disabled:opacity-50"
                    >
                      {isSubmitting ? 'Creating Reservation...' : 'Complete Booking'}
                    </button>
                  </div>
                </form>
              ) : (
                /* CREATE ROOM BLOCK FORM */
                <form onSubmit={handleCreateBlockSubmit} className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Block Type *</label>
                      <select
                        value={blockType}
                        onChange={(e) => setBlockType(e.target.value as any)}
                        className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                      >
                        <option value="maintenance">Maintenance Hold</option>
                        <option value="cleaning">Housekeeping / Cleaning</option>
                        <option value="vip_hold">VIP / Group Block Hold</option>
                        <option value="internal_use">Internal Management Use</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">End Date *</label>
                      <input
                        type="date"
                        required
                        value={blockEndDate}
                        onChange={(e) => setBlockEndDate(e.target.value)}
                        className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Remarks & Details *</label>
                    <textarea
                      required
                      rows={3}
                      placeholder="Describe issue (e.g. AC cooling fail / deep bathroom clean hold)..."
                      value={blockReason}
                      onChange={(e) => setBlockReason(e.target.value)}
                      className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none font-mono focus:ring-1 focus:ring-neutral-400"
                    />
                  </div>

                  <div className="flex justify-end gap-2 border-t border-neutral-100 dark:border-neutral-900 pt-4">
                    <button
                      type="button"
                      onClick={() => setSelectedCell(null)}
                      className="rounded-lg border border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900 px-4 py-2 text-xs font-semibold"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-950 px-4 py-2 text-xs font-bold transition-colors disabled:opacity-50"
                    >
                      {isSubmitting ? 'Securing Hold...' : 'Create Block Hold'}
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        )}

        {/* Centered New Booking Modal (Zinc / Black Dark Theme) */}
        {isNewBookingModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsNewBookingModalOpen(false)}
              className="absolute inset-0 bg-black/40 backdrop-blur-xs"
            />
            {/* Box */}
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-lg bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 shadow-xl space-y-6 text-neutral-900 dark:text-neutral-100"
            >
              <div className="flex items-start justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
                <div>
                  <h2 className="text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                    <Plus className="h-5 w-5 text-indigo-500 dark:text-indigo-400" />
                    New Booking Reservation
                  </h2>
                  <p className="text-[11px] text-neutral-450 dark:text-neutral-500 mt-0.5">Pre-filled with database room types and dynamic price lookups.</p>
                </div>
                <button 
                  onClick={() => setIsNewBookingModalOpen(false)} 
                  className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {formError && (
                <div className="rounded-lg bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300 p-3 text-xs flex items-center gap-2 border border-rose-100 dark:border-rose-900/50">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500 dark:text-rose-455" />
                  <span>{formError}</span>
                </div>
              )}

              <form onSubmit={handleNewBookingSubmit} className="space-y-4">
                {/* Guest Details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Guest Full Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Sanjay Kumar"
                      value={newGuestName}
                      onChange={(e) => setNewGuestName(e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 dark:placeholder-neutral-600 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">WhatsApp / Phone</label>
                    <input
                      type="tel"
                      placeholder="e.g. +91 9876543210"
                      value={newGuestPhone}
                      onChange={(e) => setNewGuestPhone(e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 dark:placeholder-neutral-600 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Email Address</label>
                    <input
                      type="email"
                      placeholder="e.g. sanjay@example.com"
                      value={newGuestEmail}
                      onChange={(e) => setNewGuestEmail(e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 dark:placeholder-neutral-600 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Number of Guests *</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={newNumGuests}
                      onChange={(e) => setNewNumGuests(e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    />
                  </div>
                </div>

                {/* Room Configurations */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Room Type *</label>
                    <select
                      value={newRoomTypeId}
                      onChange={(e) => handleRoomTypeChange(e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    >
                      {derivedRoomTypes.length === 0 ? (
                        <option value="">No Room Types Available</option>
                      ) : (
                        derivedRoomTypes.map((type) => (
                          <option key={type.id} value={type.id}>{type.name}</option>
                        ))
                      )}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Room Number *</label>
                    <select
                      value={newRoomId}
                      onChange={(e) => setNewRoomId(e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    >
                      <option value="">Select Room</option>
                      {rooms
                        .filter((r) => r.room_type_id === newRoomTypeId)
                        .map((room) => (
                          <option key={room.id} value={room.id}>
                            Room {room.room_number}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Price per Night</label>
                    <div className="w-full bg-neutral-100/50 dark:bg-neutral-900/50 text-sm border border-neutral-200 dark:border-neutral-850 rounded-lg px-3 py-2 text-neutral-700 dark:text-neutral-300 font-semibold font-mono">
                      ₹{uniqueRoomTypesMap[newRoomTypeId]?.price || '0'}
                    </div>
                  </div>
                </div>

                {/* Dates */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Check-in Date *</label>
                    <input
                      type="date"
                      required
                      value={newCheckIn}
                      onChange={(e) => setNewCheckIn(e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Check-out Date *</label>
                    <input
                      type="date"
                      required
                      value={newCheckOut}
                      onChange={(e) => setNewCheckOut(e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    />
                  </div>
                </div>

                {/* Status and payment details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Booking Status *</label>
                    <select
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value as any)}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    >
                      <option value="confirmed">Confirmed</option>
                      <option value="pending">Pending</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-455 block">Discount (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={newDiscountAmount}
                      onChange={(e) => setNewDiscountAmount(e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-900 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
                    />
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex justify-end gap-3 border-t border-neutral-100 dark:border-neutral-900 pt-4">
                  <button
                    type="button"
                    onClick={() => setIsNewBookingModalOpen(false)}
                    className="rounded-lg border border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900 text-neutral-500 dark:text-neutral-400 px-4 py-2 text-xs font-semibold transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-950 px-4 py-2 text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    {isSubmitting ? 'Creating...' : 'Create Booking'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Premium Toast Notification (Orange & White style) */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className={`fixed bottom-6 right-6 z-[9999] flex items-center gap-3 bg-white dark:bg-neutral-900 border-l-4 ${
              toast.type === 'success' ? 'border-orange-500' : 'border-red-500'
            } shadow-xl rounded-r-lg px-4 py-3 min-w-[320px] max-w-[420px] border border-neutral-100 dark:border-neutral-800`}
          >
            <div className="flex-1">
              <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                {toast.type === 'success' ? 'Success' : 'Error'}
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 font-medium">
                {toast.message}
              </p>
            </div>
            <button
              onClick={() => setToast(null)}
              className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 transition-colors p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface MemoizedRoomRowProps {
  room: any;
  roomIndex: number;
  rowHeight: number;
  sidebarWidth: number;
  colWidth: number;
  dates: Date[];
  bookings: any[];
  roomBlocks: any[];
  anchorDate: Date;
  viewDays: number;
  isHoveredRow: boolean;
  hoverDayIndex: number | null;
  draggedBooking: any | null;
  dragStartPos: { x: number; y: number } | null;
  dragCurrentPos: { x: number; y: number } | null;
  dragOffset: { x: number; y: number } | null;
  resizedBooking: any | null;
  resizeStartPos: { x: number; y: number } | null;
  resizeCurrentPos: { x: number; y: number } | null;
  resizeDirection: 'left' | 'right' | null;
  handleCellClick: (room: any, dateStr: string) => void;
  handlePointerDown: (e: React.PointerEvent, item: any, isBlock: boolean) => void;
  handleContextMenu: (e: React.MouseEvent, item: any, isBlock: boolean) => void;
  setSelectedBooking: (booking: any | null) => void;
  setSelectedBlock: (block: any | null) => void;
  handleResizeStart: (e: React.PointerEvent, booking: any, direction: 'left' | 'right') => void;
  isCellOccupied: (roomId: string, dateStr: string) => boolean;
  formatDateISO: (d: Date) => string;
  getDaysBetween: (d1: string, d2: string) => number;
  getDayOffset: (d1: string, d2: Date) => number;
  getStatusColor: (status: any) => string;
  getBlockColor: (type: any) => string;
}

const RoomRowComponent: React.FC<MemoizedRoomRowProps> = ({
  room,
  roomIndex,
  rowHeight,
  sidebarWidth,
  colWidth,
  dates,
  bookings,
  roomBlocks,
  anchorDate,
  viewDays,
  isHoveredRow,
  hoverDayIndex,
  draggedBooking,
  dragStartPos,
  dragCurrentPos,
  dragOffset,
  resizedBooking,
  resizeStartPos,
  resizeCurrentPos,
  resizeDirection,
  handleCellClick,
  handlePointerDown,
  handleContextMenu,
  setSelectedBooking,
  setSelectedBlock,
  handleResizeStart,
  isCellOccupied,
  formatDateISO,
  getDaysBetween,
  getDayOffset,
  getStatusColor,
  getBlockColor,
}) => {
  const isEvenRow = roomIndex % 2 === 0;

  return (
    <div
      className={`absolute left-0 right-0 flex border-b border-slate-200 dark:border-slate-800 transition-colors group ${
        isEvenRow
          ? 'bg-slate-50/50 dark:bg-slate-950/60'
          : 'bg-white dark:bg-slate-900/40'
      } hover:bg-slate-100/60 dark:hover:bg-slate-800/40`}
      style={{
        top: `${roomIndex * rowHeight}px`,
        height: `${rowHeight}px`,
        width: '100%',
        overflow: 'visible',
      }}
    >
      {/* Sticky Room Sidebar Item (240px wide) */}
      <div
        className="sticky left-0 z-20 border-r border-slate-200 dark:border-slate-800 bg-slate-100/95 dark:bg-slate-900/95 backdrop-blur-xs text-left flex-shrink-0 flex items-center justify-between px-3.5 shadow-xs transition-colors group-hover:bg-slate-200/80 dark:group-hover:bg-slate-850"
        style={{ width: `${sidebarWidth}px`, minWidth: `${sidebarWidth}px`, height: '100%' }}
      >
        <div className="flex flex-col justify-center min-w-0 flex-1 py-1">
          <div className="flex items-center justify-between gap-1.5 mb-1">
            <span className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
              Room {room.room_number}
            </span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide border shrink-0 ${
              room.status === 'vacant'
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                : room.status === 'cleaning'
                ? 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/30'
                : room.status === 'maintenance'
                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30'
            }`}>
              {room.status || 'Vacant'}
            </span>
          </div>

          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate" title={room.room_type_name}>
            {room.room_type_name}
          </div>

          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1 flex items-center justify-between">
            <span>₹{Number(room.base_price || 0).toLocaleString('en-IN')}/night</span>
          </div>
        </div>
      </div>

      {/* Relative wrapper for day cells + booking pills for this room */}
      <div
        className="relative flex flex-shrink-0"
        style={{ width: `${dates.length * colWidth}px`, height: '100%', overflow: 'visible' }}
      >
        {/* Background day cells (Issue 5 & 8: Equal width + Today column highlight) */}
        {dates.map((date, dayIndex) => {
          const dateStr = formatDateISO(date);
          const isOccupied = isCellOccupied(room.id, dateStr);
          const isHovered = isHoveredRow && hoverDayIndex === dayIndex;
          const isToday = dateStr === formatDateISO(new Date());

          return (
            <div
              key={dateStr}
              onClick={isOccupied ? undefined : () => handleCellClick(room, dateStr)}
              className={`border-r border-slate-200 dark:border-slate-800 transition-colors flex-shrink-0 relative flex items-center justify-center ${
                isToday ? 'bg-blue-500/10 dark:bg-blue-600/15 ring-1 ring-inset ring-blue-500/20' : ''
              } ${
                isOccupied
                  ? 'bg-slate-50/20 dark:bg-slate-900/10'
                  : `hover:bg-slate-100 dark:hover:bg-slate-800/60 cursor-pointer ${isHovered ? 'bg-indigo-50/70 dark:bg-indigo-950/50' : ''}`
              }`}
              style={{ width: `${colWidth}px`, minWidth: `${colWidth}px`, maxWidth: `${colWidth}px`, height: '100%' }}
            >
              {!isOccupied && (
                <div className="absolute inset-0 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                  <span className="p-1 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    <Plus className="h-4 w-4" />
                  </span>
                </div>
              )}
            </div>
          );
        })}

        {/* Absolute Positioned Booking Cards (Issue 2 & 3 & 10 & 11) */}
        {bookings.map((booking) => {
          const leftDays = getDayOffset(booking.check_in, anchorDate);
          const durationNights = getDaysBetween(booking.check_in, booking.check_out);

          // Bounds checking
          if (leftDays + durationNights <= 0 || leftDays >= viewDays) return null;

          const visibleStart = Math.max(0, leftDays);
          const visibleEnd = Math.min(viewDays, leftDays + durationNights);
          const pillLeft = visibleStart * colWidth;
          const pillWidth = (visibleEnd - visibleStart) * colWidth;

          const pillHeight = 68; // Issue 7: 68px tall vertically centered card
          const pillTop = Math.round((rowHeight - pillHeight) / 2);

          const isDragged = draggedBooking?.id === booking.id;

          const customStyle: React.CSSProperties = {
            position: 'absolute',
            left: `${pillLeft}px`,
            width: `${pillWidth}px`,
            top: `${pillTop}px`,
            height: `${pillHeight}px`,
            pointerEvents: 'auto',
            zIndex: isDragged ? 100 : 10,
          };

          if (isDragged && dragStartPos && dragCurrentPos && dragOffset) {
            const dx = dragCurrentPos.x - dragStartPos.x;
            const dy = dragCurrentPos.y - dragStartPos.y;
            customStyle.transform = `translate(${dx}px, ${dy}px) scale(1.02)`;
            customStyle.opacity = 0.85;
            customStyle.boxShadow = '0 20px 25px -5px rgba(0, 0, 0, 0.4)';
          }

          const startsBefore = leftDays < 0;
          const endsAfter = leftDays + durationNights > viewDays;

          const hoverTooltip = `John Smith: ${booking.guest_name}\nRoom: ${room.room_number}\nCheck-In: ${booking.check_in.slice(0,10)}\nCheck-Out: ${booking.check_out.slice(0,10)}\nStatus: ${booking.status.replace('_', ' ')}\nPhone: ${booking.guest_phone || 'N/A'}`;

          return (
            <div
              key={booking.id}
              title={hoverTooltip}
              onPointerDown={(e) => handlePointerDown(e, booking, false)}
              onContextMenu={(e) => handleContextMenu(e, booking, false)}
              onClick={() => setSelectedBooking(booking)}
              className={`group rounded-lg border cursor-grab select-none shadow-md transition-all hover:scale-[1.005] hover:shadow-xl overflow-hidden flex flex-col justify-between absolute ${getStatusColor(booking.status)} ${
                startsBefore ? 'rounded-l-none border-l-dashed border-l-white/40 pl-2' : ''
              } ${endsAfter ? 'rounded-r-none border-r-dashed border-r-white/40 pr-2' : ''}`}
              style={customStyle}
            >
              {startsBefore && (
                <div className="absolute left-1 top-1/2 -translate-y-1/2 text-[10px] font-black text-white/90">◀</div>
              )}
              {endsAfter && (
                <div className="absolute right-1 top-1/2 -translate-y-1/2 text-[10px] font-black text-white/90">▶</div>
              )}

              {/* Enterprise Card Content Layout (Issue 10) */}
              <div className="flex flex-col h-full justify-between p-2">
                {/* Row 1: Guest Name + Status Badge */}
                <div className="flex items-center justify-between gap-1 min-w-0">
                  <span className="text-sm font-bold text-white truncate drop-shadow-xs">
                    {booking.guest_name}
                  </span>
                  <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-black/25 text-white/90 border border-white/10 shrink-0">
                    {booking.status.replace('_', ' ')}
                  </span>
                </div>

                {/* Row 2: Booking Reference & Room Number */}
                <div className="flex items-center justify-between gap-1 text-[11px] font-semibold font-mono text-white/90 truncate">
                  <span className="truncate">Ref: #{booking.booking_reference}</span>
                  <span className="text-[10px] font-bold bg-white/20 text-white px-1 rounded shrink-0">
                    Room {room.room_number}
                  </span>
                </div>

                {/* Row 3: Stay Dates */}
                <div className="flex items-center justify-between text-[10px] font-medium text-white/80 font-mono">
                  <span className="truncate">
                    {getMonthName(parseLocalDate(booking.check_in))} {getDayNumber(parseLocalDate(booking.check_in))} - {getMonthName(parseLocalDate(booking.check_out))} {getDayNumber(parseLocalDate(booking.check_out))}
                  </span>
                  <span className="font-bold text-[9px] bg-black/20 text-white px-1.5 py-0.2 rounded shrink-0 ml-1">
                    {durationNights}n
                  </span>
                </div>
              </div>

              {/* Drag Resizer Handles */}
              {!startsBefore && (
                <div
                  onPointerDown={(e) => handleResizeStart(e, booking, 'left')}
                  className="resize-handle absolute left-0 top-0 bottom-0 w-2.5 cursor-col-resize hover:bg-white/30 rounded-l-lg z-10"
                  title="Drag to resize check-in date"
                />
              )}
              {!endsAfter && (
                <div
                  onPointerDown={(e) => handleResizeStart(e, booking, 'right')}
                  className="resize-handle absolute right-0 top-0 bottom-0 w-2.5 cursor-col-resize hover:bg-white/30 rounded-r-lg z-10"
                  title="Drag to resize check-out date"
                />
              )}
            </div>
          );
        })}

        {/* Absolute Positioned Room Block Cards */}
        {roomBlocks.map((block) => {
          const blockStartStr = formatDateISO(new Date(block.start_time));
          const blockEndStr = formatDateISO(new Date(block.end_time));

          const leftDays = getDayOffset(blockStartStr, anchorDate);
          const durationNights = getDaysBetween(blockStartStr, blockEndStr);

          // Bounds checking
          if (leftDays + durationNights <= 0 || leftDays >= viewDays) return null;

          const visibleStart = Math.max(0, leftDays);
          const visibleEnd = Math.min(viewDays, leftDays + durationNights);
          const pillLeft = visibleStart * colWidth;
          const pillWidth = (visibleEnd - visibleStart) * colWidth;

          const pillHeight = 68;
          const pillTop = Math.round((rowHeight - pillHeight) / 2);

          const customStyle: React.CSSProperties = {
            position: 'absolute',
            left: `${pillLeft}px`,
            width: `${pillWidth}px`,
            top: `${pillTop}px`,
            height: `${pillHeight}px`,
            pointerEvents: 'auto',
            zIndex: 10,
          };

          const startsBefore = leftDays < 0;
          const endsAfter = leftDays + durationNights > viewDays;

          return (
            <div
              key={block.id}
              onContextMenu={(e) => handleContextMenu(e, block, true)}
              onClick={() => setSelectedBlock(block)}
              className={`group rounded-lg border p-2 text-xs font-semibold cursor-pointer shadow-md transition-all hover:scale-[1.005] hover:shadow-xl overflow-hidden flex flex-col justify-between absolute ${getBlockColor(block.block_type)} ${
                startsBefore ? 'rounded-l-none border-l-dashed border-l-white/40 pl-2' : ''
              } ${endsAfter ? 'rounded-r-none border-r-dashed border-r-white/40 pr-2' : ''}`}
              style={customStyle}
            >
              {startsBefore && (
                <div className="absolute left-1 top-1/2 -translate-y-1/2 text-[10px] font-black text-white/90">◀</div>
              )}
              {endsAfter && (
                <div className="absolute right-1 top-1/2 -translate-y-1/2 text-[10px] font-black text-white/90">▶</div>
              )}

              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1.5">
                  {block.block_type === 'maintenance' && <Hammer className="h-4 w-4 shrink-0 text-white" />}
                  <span className="text-xs font-bold capitalize truncate">{block.block_type.replace('_', ' ')}</span>
                </div>
                <span className="text-[9px] uppercase font-bold bg-black/20 px-1.5 py-0.5 rounded">HOLD</span>
              </div>

              <div className="text-[11px] text-white/90 truncate font-normal">
                {block.reason || 'Room unavailable'}
              </div>

              <div className="text-[10px] font-mono text-white/80">
                {blockStartStr} to {blockEndStr} ({durationNights}n)
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const MemoizedRoomRow = React.memo(RoomRowComponent);
