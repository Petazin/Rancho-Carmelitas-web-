'use client';

import { useEffect, useState, Suspense } from 'react';
import { supabase } from '@/lib/supabase';
import { compressImage } from '@/lib/image-compress';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { AdminEventQuotes } from '@/components/admin/AdminEventQuotes';
import {
  DEFAULT_MIN_ADVANCE_DAYS,
  DEFAULT_MIN_BOOKING_NIGHTS,
  parseBookingRulesFromSettings,
  validateCabinBookingRules,
} from '@/lib/booking-rules';
import {
  IVA_RATE,
  calculateFinancialBreakdown,
  calculateForwardTotal,
} from '@/lib/financial-calc';

interface Booking {
  id: string;
  guest_name: string;
  guest_email: string;
  guest_phone?: string;
  cabin_id: string;
  check_in: string;
  check_out: string;
  total_price: number;
  status: string;
  created_at: string;
  confirmed_at?: string;
  confirmed_by?: string;
  cabin?: { name: string };
  discount_applied?: number;
  admin_notes?: string;
  extra_guests_cost?: number;
  adults?: number;
  children?: number;
  payment_reference?: string;
  payment_amount?: number;
  payment_receipt_url?: string;
  plataforma_id?: string;
  plataforma_comision_aplicada?: number;
  admin_comision_porcentaje?: number;
  requires_invoice?: boolean;
  plataforma?: { nombre: string };
  admin_notified_conflict?: boolean;
  guest_rut?: string;
  vehicle_plate?: string;
  guest_nationality?: string;
  guest_preferences?: string;
  guest_birthdate?: string;
  booking_payments?: any[];
}

const parseLocalDate = (dateStr: string) => {
  if (!dateStr) return null;
  const cleanStr = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr;
  const parts = cleanStr.split('-');
  if (parts.length !== 3) return null;
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
};

const formatDateString = (dateInput: string | Date | undefined | null) => {
  if (!dateInput) return '';
  if (typeof dateInput === 'string') {
    return dateInput.includes('T') ? dateInput.split('T')[0] : dateInput;
  }
  const year = dateInput.getFullYear();
  const month = String(dateInput.getMonth() + 1).padStart(2, '0');
  const day = String(dateInput.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const formatMoney = (amount: number | undefined | null) => {
  if (amount === undefined || amount === null) return '$0';
  const formatted = new Intl.NumberFormat('es-CL', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  }).format(amount);
  return `$${formatted}`;
};

const formatRut = (rut: string) => {
  let clean = rut.replace(/[^0-9kK]/g, '').toUpperCase();
  if (clean.length === 0) return '';
  clean = clean.slice(0, 9);
  if (clean.length === 1) return clean;
  const dv = clean.slice(-1);
  const body = clean.slice(0, -1);
  let formattedBody = '';
  if (body.length > 6) {
    formattedBody = body.replace(/^(\d{1,2})(\d{3})(\d{3})$/, '$1.$2.$3');
  } else if (body.length > 3) {
    formattedBody = body.replace(/^(\d{1,3})(\d{3})$/, '$1.$2');
  } else {
    formattedBody = body;
  }
  return `${formattedBody}-${dv}`;
};

const getExtraGuestDetails = (
  cabin: any,
  checkIn: string,
  checkOut: string,
  adults: number,
  children: number,
  customExtraNights?: number,
  extraCheckIn?: string,
  extraCheckOut?: string
) => {
  if (!cabin) return null;
  const start = parseLocalDate(checkIn);
  const end = parseLocalDate(checkOut);
  const nights = (start && end && start < end)
    ? Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)))
    : 1;

  const totalGuests = (Number(adults) || 1) + (Number(children) || 0);
  const capacity = cabin.capacity || 2;
  const pricePerNight = cabin.price_per_night || 0;
  const surchargePercentage = cabin.extra_guest_surcharge_percentage || 100;

  const extraGuests = Math.max(0, totalGuests - capacity);
  const pricePerPerson = Math.round(pricePerNight / capacity);
  const calculatedSurcharge = Math.round(pricePerPerson * (surchargePercentage / 100));
  const surchargePerExtraPerson = Math.max(10000, calculatedSurcharge);
  const isMinFloorApplied = surchargePerExtraPerson === 10000 && calculatedSurcharge < 10000;

  // Cálculo de noches a partir de fechas explícitas de llegada y salida del adicional
  let calculatedNightsFromDates: number | null = null;
  if (extraCheckIn && extraCheckOut) {
    const eStart = parseLocalDate(extraCheckIn);
    const eEnd = parseLocalDate(extraCheckOut);
    if (eStart && eEnd && eStart < eEnd) {
      calculatedNightsFromDates = Math.ceil((eEnd.getTime() - eStart.getTime()) / (1000 * 60 * 60 * 24));
    }
  }

  let effectiveExtraNights = nights;
  if (calculatedNightsFromDates !== null) {
    effectiveExtraNights = Math.min(nights, Math.max(1, calculatedNightsFromDates));
  } else if (customExtraNights !== undefined && customExtraNights > 0) {
    effectiveExtraNights = Math.min(nights, customExtraNights);
  }

  const totalExtraCost = extraGuests * surchargePerExtraPerson * effectiveExtraNights;
  const totalBaseCabinCost = nights * pricePerNight;
  const totalSuggested = Math.floor((totalBaseCabinCost + totalExtraCost) / 10) * 10;

  return {
    nights,
    capacity,
    totalGuests,
    extraGuests,
    pricePerNight,
    pricePerPerson,
    surchargePercentage,
    calculatedSurcharge,
    surchargePerExtraPerson,
    isMinFloorApplied,
    effectiveExtraNights,
    extraCheckIn: extraCheckIn || checkIn,
    extraCheckOut: extraCheckOut || checkOut,
    totalBaseCabinCost,
    totalExtraCost,
    totalSuggested
  };
};

const calcularTarifaOficial = (
  cabin: any, 
  checkIn: string, 
  checkOut: string, 
  adults: number, 
  children: number,
  customExtraNights?: number,
  extraCheckIn?: string,
  extraCheckOut?: string
) => {
  const details = getExtraGuestDetails(cabin, checkIn, checkOut, adults, children, customExtraNights, extraCheckIn, extraCheckOut);
  return details ? details.totalSuggested : 0;
};

const getBookingBreakdown = (booking: Booking) => {
  return calculateFinancialBreakdown({
    totalCliente: booking.total_price || 0,
    requiresInvoice: !!booking.requires_invoice,
    platComPct: booking.plataforma_comision_aplicada || 0,
    adminComPct: booking.admin_comision_porcentaje || 0,
    discount: booking.discount_applied || 0,
  });
};

function ReservasContent() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [closures, setClosures] = useState<any[]>([]);
  const [closureConflicts, setClosureConflicts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [plataformas, setPlataformas] = useState<any[]>([]);
  const [defaultCommission, setDefaultCommission] = useState<string>('0');
  
  // Estados para la Edición de Reserva
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [editForm, setEditForm] = useState({
    cabin_id: '',
    check_in: '',
    check_out: '',
    adults: 1,
    children: 0,
    extra_stay_mode: 'full' as 'full' | 'partial',
    extra_nights: '' as string | number,
    extra_check_in: '',
    extra_check_out: '',
    discount_type: 'fixed',
    discount_value: '' as string | number,
    admin_notes: '',
    plataforma_id: '',
    plataforma_comision_aplicada: '' as string | number,
    admin_comision_porcentaje: '' as string | number,
    requires_invoice: false,
    precio_base: '' as string | number,
    guest_rut: '',
    vehicle_plate: '',
    guest_nationality: '',
    guest_preferences: '',
    guest_birthdate: ''
  });
  const [availableCabins, setAvailableCabins] = useState<any[]>([]);
  const [minBookingNights, setMinBookingNights] = useState<number>(DEFAULT_MIN_BOOKING_NIGHTS);
  const [minAdvanceBookingDays, setMinAdvanceBookingDays] = useState<number>(DEFAULT_MIN_ADVANCE_DAYS);

  // Estados para Modal de Creación Manual
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    guest_name: '',
    guest_email: '',
    guest_phone: '',
    cabin_id: '',
    check_in: '',
    check_out: '',
    adults: 1,
    children: 0,
    extra_stay_mode: 'full' as 'full' | 'partial',
    extra_nights: '' as string | number,
    extra_check_in: '',
    extra_check_out: '',
    requires_invoice: false,
    total_price: '',
    discount_type: 'fixed',
    discount_value: '0',
    plataforma_id: '',
    plataforma_comision_aplicada: '0',
    admin_comision_porcentaje: '0',
    admin_notes: '',
    status: 'Pendiente',
    guest_rut: '',
    vehicle_plate: '',
    guest_nationality: '',
    guest_preferences: '',
    guest_birthdate: ''
  });
  const [isCreating, setIsCreating] = useState(false);
  const [allowOverCapacity, setAllowOverCapacity] = useState(false);

  // Estados para Modal Unificado (Cabaña vs Recinto Completo)
  const [createBookingType, setCreateBookingType] = useState<'cabin' | 'venue'>('cabin');
  const [venuePricingTiers, setVenuePricingTiers] = useState<any[]>([
    { id: 'tier-1', name: 'Paseo Estándar (hasta 20 personas)', min_guests: 1, max_guests: 20, base_price: 190000, included_guests: 20, extra_guest_fee: 0 },
    { id: 'tier-2', name: 'Paseo Mediano (21 a 40 personas)', min_guests: 21, max_guests: 40, base_price: 250000, included_guests: 40, extra_guest_fee: 0 },
    { id: 'tier-3', name: 'Paseo Grande (41 a 70 personas)', min_guests: 41, max_guests: 70, base_price: 350000, included_guests: 70, extra_guest_fee: 0 }
  ]);
  const [venueBouncyCastleFee, setVenueBouncyCastleFee] = useState<number>(5000);
  const [venueDepositPercentage, setVenueDepositPercentage] = useState<number>(50);
  const [venueMaxCapacity, setVenueMaxCapacity] = useState<number>(70);
  const [occupiedVenueDates, setOccupiedVenueDates] = useState<string[]>([]);
  const [isCreatingVenue, setIsCreatingVenue] = useState(false);
  const [venueForm, setVenueForm] = useState({
    event_date: '',
    start_time: '10:00',
    end_time: '18:00',
    group_type: 'paseo_curso',
    group_name: '',
    organizer_name: '',
    organizer_email: '',
    organizer_phone: '',
    organizer_rut: '',
    adults_count: 15,
    children_count: 0,
    under_3_years_count: 0,
    has_bouncy_castle: false,
    admin_notes: '',
    status: 'Confirmada',
    deposit_paid: '',
    payment_method: 'Transferencia',
    payment_reference: '',
    includes_support_cabin: false,
    support_cabin_id: '',
    support_cabin_extra_fee: '0'
  });

  const [existingBookingsForSelectedCabin, setExistingBookingsForSelectedCabin] = useState<any[]>([]);
  const [loadingCabinOcupancy, setLoadingCabinOcupancy] = useState(false);
  const [currentCalendarDate, setCurrentCalendarDate] = useState(new Date());
  const [currentVenueCalendarDate, setCurrentVenueCalendarDate] = useState(new Date());
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [bookingToCancel, setBookingToCancel] = useState<Booking | null>(null);
  const [cancelForm, setCancelForm] = useState({
    sendEmail: true,
    sendWhatsapp: true,
    reasonType: 'no_payment' as 'no_payment' | 'conflict' | 'other'
  });
  const [isCanceling, setIsCanceling] = useState(false);

  // Nuevos estados para PMS Avanzado (Fase 2)
  const [paymentsModalOpen, setPaymentsModalOpen] = useState(false);
  const [selectedBookingForPayments, setSelectedBookingForPayments] = useState<Booking | null>(null);
  const [pmsPaymentForm, setPmsPaymentForm] = useState({
    amount: '',
    payment_method: 'Transferencia',
    reference: '',
    notes: '',
    receiptFile: null as File | null
  });
  const [isAddingPayment, setIsAddingPayment] = useState(false);

  const [checkInModalOpen, setCheckInModalOpen] = useState(false);
  const [selectedBookingForCheckIn, setSelectedBookingForCheckIn] = useState<Booking | null>(null);
  const [checkInForm, setCheckInForm] = useState({
    guest_rut: '',
    vehicle_plate: '',
    guest_nationality: '',
    guest_preferences: '',
    guest_birthdate: ''
  });
  const [isProcessingCheckIn, setIsProcessingCheckIn] = useState(false);

  const [checkOutModalOpen, setCheckOutModalOpen] = useState(false);
  const [selectedBookingForCheckOut, setSelectedBookingForCheckOut] = useState<Booking | null>(null);
  const [checkOutNotes, setCheckOutNotes] = useState('');
  const [isProcessingCheckOut, setIsProcessingCheckOut] = useState(false);

  // Estado para filtros de reportabilidad contable
  const [reportYear, setReportYear] = useState<string>(new Date().getFullYear().toString());
  const [reportMonth, setReportMonth] = useState<string>((new Date().getMonth() + 1).toString());
  const [reportType, setReportType] = useState<'todos' | 'cabanas' | 'eventos'>('todos');
  const [showProjectedDetails, setShowProjectedDetails] = useState<boolean>(true);
  const [reportEventQuotes, setReportEventQuotes] = useState<any[]>([]);

  // Estado para sincronización automática de Mercado Pago
  const [isSyncingMP, setIsSyncingMP] = useState(false);

  const handleSyncMercadoPago = async (silent = false) => {
    if (!silent) setIsSyncingMP(true);
    try {
      const res = await fetch('/api/mercadopago/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const result = await res.json();
      if (result.syncedCount > 0) {
        await fetchBookings();
        if (!silent) {
          alert(`¡Sincronización Exitosa! Se acreditaron ${result.syncedCount} nuevo(s) pago(s) online.`);
        }
      } else if (!silent) {
        alert('Sincronización al día: todos los pagos online ya están acreditados en el sistema.');
      }
    } catch (err: any) {
      if (!silent) {
        alert('Error al sincronizar pagos online: ' + err.message);
      }
    } finally {
      if (!silent) setIsSyncingMP(false);
    }
  };

  useEffect(() => {
    handleSyncMercadoPago(true);
  }, []);

  useEffect(() => {
    if (createModalOpen && createForm.cabin_id) {
      fetchCabinOcupancy(createForm.cabin_id);
    }
  }, [createModalOpen, createForm.cabin_id]);

  useEffect(() => {
    if (editingBooking && editForm.cabin_id) {
      fetchCabinOcupancy(editForm.cabin_id, editingBooking.id);
    }
  }, [editingBooking, editForm.cabin_id]);

  const [existingClosuresForSelectedCabin, setExistingClosuresForSelectedCabin] = useState<any[]>([]);

  async function fetchCabinOcupancy(cabinId: string, excludeBookingId?: string) {
    setLoadingCabinOcupancy(true);
    
    // Cargar reservas activas
    let query = supabase
      .from('bookings')
      .select('check_in, check_out')
      .eq('cabin_id', cabinId)
      .neq('status', 'Cancelada');

    if (excludeBookingId) {
      query = query.neq('id', excludeBookingId);
    }

    const { data: bookingsData } = await query;
    
    // Cargar cierres temporales
    const { data: closuresData } = await supabase
      .from('cabin_closures')
      .select('cabin_id, start_date, end_date, reason')
      .or(`cabin_id.eq.${cabinId},cabin_id.is.null`);

    setExistingBookingsForSelectedCabin(bookingsData || []);
    setExistingClosuresForSelectedCabin(closuresData || []);
    setLoadingCabinOcupancy(false);
  }

  // Asegurar que siempre haya una cabaña seleccionada por defecto al abrir el modal
  useEffect(() => {
    if (createModalOpen && availableCabins.length > 0) {
      const cabinId = createForm.cabin_id || availableCabins[0].id;
      const cabin = availableCabins.find(c => c.id === cabinId);
      if (cabin && (!createForm.cabin_id || !createForm.total_price)) {
        setCreateForm(prev => ({
          ...prev,
          cabin_id: cabinId,
          total_price: prev.total_price || cabin.price_per_night.toString()
        }));
      }
    }
  }, [createModalOpen, availableCabins, createForm.cabin_id, createForm.total_price]);

  const isDateBookedAdmin = (dateStr: string) => {
    return existingBookingsForSelectedCabin.some(b => {
      return dateStr >= b.check_in && dateStr < b.check_out;
    });
  };

  const getPhysicalClosure = (dateStr: string) => {
    return existingClosuresForSelectedCabin.find(c => {
      const inRange = dateStr >= c.start_date && dateStr <= c.end_date;
      return inRange && !c.reason?.toLowerCase().includes('evento exclusivo recinto');
    });
  };

  const getVenueEventClosure = (dateStr: string) => {
    return existingClosuresForSelectedCabin.find(c => {
      const inRange = dateStr >= c.start_date && dateStr <= c.end_date;
      return inRange && c.reason?.toLowerCase().includes('evento exclusivo recinto');
    });
  };

  // Cierre físico estricto (mantención/reparación de cabaña)
  const isDateClosedAdmin = (dateStr: string) => {
    return !!getPhysicalClosure(dateStr);
  };

  // Evento diurno de recinto completo (bloqueo público, pero autorizable en PMS bajo excepción conversada)
  const isDateVenueEventAdmin = (dateStr: string) => {
    return !isDateClosedAdmin(dateStr) && !!getVenueEventClosure(dateStr);
  };

  const getClosureReasonAdmin = (dateStr: string) => {
    const closure = existingClosuresForSelectedCabin.find(c => dateStr >= c.start_date && dateStr <= c.end_date);
    return closure ? closure.reason : '';
  };

  const isDateInSelectedRangeAdmin = (dateStr: string) => {
    const checkIn = createForm.check_in;
    const checkOut = createForm.check_out;
    if (checkIn && checkOut) {
      return dateStr > checkIn && dateStr < checkOut;
    }
    return false;
  };

  const handleDateClickAdmin = (dateStr: string) => {
    // Solo bloquea clic si ya está reservada por otro huésped o tiene cierre físico de mantención
    if (isDateBookedAdmin(dateStr) || isDateClosedAdmin(dateStr)) return;

    const checkIn = createForm.check_in;
    const checkOut = createForm.check_out;

    if (!checkIn || (checkIn && checkOut)) {
      // Seleccionó inicio
      handleCreateFormChange({ check_in: dateStr, check_out: '' });
    } else if (checkIn && !checkOut) {
      if (dateStr < checkIn) {
        // Seleccionó fecha anterior, reiniciar checkIn
        handleCreateFormChange({ check_in: dateStr, check_out: '' });
      } else if (dateStr === checkIn) {
        // Clic en el mismo día
        handleCreateFormChange({ check_in: '', check_out: '' });
      } else {
        // Verificar solapamiento en el medio (reservas o cierres físicos)
        const inDate = new Date(checkIn);
        const outDate = new Date(dateStr);
        let hasOverlap = false;
        
        for (const b of existingBookingsForSelectedCabin) {
            const bIn = new Date(b.check_in);
            const bOut = new Date(b.check_out);
            if (inDate < bOut && outDate > bIn) {
                hasOverlap = true;
                break;
            }
        }

        if (!hasOverlap) {
            for (const c of existingClosuresForSelectedCabin) {
                // Si es un evento de recinto, el administrador puede pasar por encima (excepción conversada)
                if (c.reason?.toLowerCase().includes('evento exclusivo recinto')) continue;
                const cIn = new Date(c.start_date);
                const cOut = new Date(c.end_date);
                if (inDate <= cOut && outDate >= cIn) {
                    hasOverlap = true;
                    break;
                }
            }
        }

        if (hasOverlap) {
            // Solapamiento detectado, reiniciar checkIn a esta fecha
            handleCreateFormChange({ check_in: dateStr, check_out: '' });
        } else {
            handleCreateFormChange({ check_out: dateStr });
        }
      }
    }
  };

  const renderCalendarAdmin = () => {
    const year = currentCalendarDate.getFullYear();
    const month = currentCalendarDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay(); // 0 is Sunday
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayStr = new Date().toISOString().split('T')[0];
    
    const days = [];
    
    for (let i = 0; i < firstDay; i++) {
        days.push(<div key={`empty-admin-${i}`} className="p-2"></div>);
    }
    
    for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${year}-${String(month+1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        
        const isPast = dateStr < todayStr;
        const booked = isDateBookedAdmin(dateStr);
        const closed = isDateClosedAdmin(dateStr);
        const venueEvent = getVenueEventClosure(dateStr);
        const isVenueEvent = !closed && !booked && !!venueEvent;
        const closureReason = closed ? getClosureReasonAdmin(dateStr) : venueEvent ? venueEvent.reason : '';
        const isCheckIn = createForm.check_in === dateStr;
        const isCheckOut = createForm.check_out === dateStr;
        const inRange = isDateInSelectedRangeAdmin(dateStr);

        let cellClasses = "h-10 w-full flex items-center justify-center text-sm font-medium rounded-full transition-all cursor-pointer relative ";
        
        if (isPast) {
            cellClasses += "text-gray-300 hover:bg-gray-50"; // Permitir pasado por ser reserva manual de administrador
        } else if (booked) {
            cellClasses += "bg-red-50 text-red-400 line-through cursor-not-allowed";
        } else if (closed) {
            cellClasses += "bg-gray-105 text-gray-400 line-through cursor-not-allowed border border-dashed border-gray-300";
        } else if (isCheckIn || isCheckOut) {
            cellClasses += "bg-[#11d442] text-white shadow-md z-10 font-bold";
        } else if (inRange) {
            cellClasses += "bg-[#11d442]/10 text-[#11d442]";
        } else if (isVenueEvent) {
            cellClasses += "bg-purple-100 text-purple-900 border-2 border-dashed border-purple-400 hover:bg-purple-200 font-extrabold shadow-xs";
        } else {
            cellClasses += "text-gray-700 hover:bg-gray-100";
        }

        // Estilos para el background del rango visual conectivo
        let rangeBgClasses = "";
        if (isCheckIn && createForm.check_out) {
            rangeBgClasses = "absolute top-0 bottom-0 right-0 left-1/2 bg-[#11d442]/10 -z-10";
        } else if (isCheckOut && createForm.check_in) {
            rangeBgClasses = "absolute top-0 bottom-0 left-0 right-1/2 bg-[#11d442]/10 -z-10";
        } else if (inRange) {
            rangeBgClasses = "absolute top-0 bottom-0 left-0 right-0 bg-[#11d442]/10 -z-10";
        }

        const isSelectable = !booked && !closed;

        days.push(
            <div key={`day-admin-${d}`} className="relative py-1 px-0.5">
                {rangeBgClasses && <div className={rangeBgClasses}></div>}
                <button 
                  type="button"
                  onClick={() => isSelectable && handleDateClickAdmin(dateStr)}
                  disabled={!isSelectable}
                  className={cellClasses}
                  aria-label={dateStr}
                  title={isVenueEvent ? `⚠️ Evento de Recinto: ${closureReason}. Haz clic para autorizar estadía bajo Excepción Conversada.` : closed ? `Cerrado por: ${closureReason}` : undefined}
                >
                  {d}
                  {isVenueEvent && !isCheckIn && !isCheckOut && (
                    <span className="absolute bottom-0.5 w-1 h-1 bg-purple-700 rounded-full" />
                  )}
                </button>
            </div>
        );
    }
    
    return (
        <div className="bg-white rounded-2xl border border-gray-250 shadow-sm p-4 w-full">
            <div className="flex items-center justify-between mb-4">
                <button 
                  type="button"
                  onClick={() => setCurrentCalendarDate(new Date(year, month - 1, 1))}
                  className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-500 transition-colors"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                </button>
                <div className="font-bold text-gray-900 capitalize text-sm">
                  {currentCalendarDate.toLocaleString('es-ES', { month: 'long', year: 'numeric' })}
                </div>
                <button 
                  type="button"
                  onClick={() => setCurrentCalendarDate(new Date(year, month + 1, 1))}
                  className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-500 transition-colors"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                </button>
            </div>
            <div className="grid grid-cols-7 mb-2 text-center">
                {['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'].map(d => (
                    <div key={`header-admin-${d}`} className="text-xs font-bold text-gray-400">{d}</div>
                ))}
            </div>
            <div className="grid grid-cols-7 gap-y-1">
                {days}
            </div>
            <div className="flex flex-wrap gap-3 mt-4 text-[9px] font-bold uppercase text-gray-500 justify-center border-t pt-3 border-gray-100 animate-in fade-in">
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#11d442]"></span> Seleccionado</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-100 border border-red-200"></span> Reservado</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-gray-100 border border-dashed border-gray-300"></span> Cerrado Físico</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-purple-200 border border-purple-400"></span> 🟣 Evento Recinto (Permite Excepción)</span>
            </div>
        </div>
    );
  };

  const getVenueScheduleWarning = (startTime: string, endTime: string) => {
    if (!startTime || !endTime) return null;
    const [sh, sm] = startTime.split(':').map(Number);
    const [eh, em] = endTime.split(':').map(Number);
    if (isNaN(sh) || isNaN(sm) || isNaN(eh) || isNaN(em)) return null;

    const startMins = sh * 60 + sm;
    const endMins = eh * 60 + em;
    const diffMins = endMins - startMins;

    if (diffMins <= 0) {
      return {
        type: 'error',
        message: '⚠️ La hora de salida debe ser posterior a la hora de ingreso.'
      };
    }

    const durationHours = diffMins / 60;
    const warnings: string[] = [];

    if (endMins > 20 * 60) {
      warnings.push('La salida supera el límite estándar (máx 20:00 hrs)');
    }

    if (durationHours !== 8) {
      warnings.push(`Duración: ${durationHours % 1 === 0 ? durationHours : durationHours.toFixed(1)} hrs (estándar son 8 hrs)`);
    }

    if (warnings.length > 0) {
      return {
        type: 'warning',
        message: `ℹ️ ${warnings.join(' • ')}`
      };
    }

    return {
      type: 'success',
      message: '✓ Horario estándar de 8 horas cumplido (hasta las 20:00 hrs)'
    };
  };

  const renderVenueCalendarAdmin = () => {
    const year = currentVenueCalendarDate.getFullYear();
    const month = currentVenueCalendarDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay(); // 0 is Sunday
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayStr = new Date().toISOString().split('T')[0];
    
    const days = [];
    
    for (let i = 0; i < firstDay; i++) {
      days.push(<div key={`empty-venue-${i}`} className="p-2"></div>);
    }
    
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const isPast = dateStr < todayStr;
      const isOccupied = occupiedVenueDates.includes(dateStr);
      const isSelected = venueForm.event_date === dateStr;

      let cellClasses = "h-10 w-full flex items-center justify-center text-sm font-medium rounded-full transition-all relative ";

      if (isSelected) {
        cellClasses += "bg-purple-600 text-white shadow-md z-10 font-bold ring-2 ring-purple-300 cursor-pointer";
      } else if (isOccupied) {
        cellClasses += "bg-red-50 text-red-400 line-through cursor-not-allowed border border-red-100";
      } else if (isPast) {
        cellClasses += "text-gray-400 hover:bg-gray-100 cursor-pointer";
      } else {
        cellClasses += "text-gray-800 hover:bg-purple-100 hover:text-purple-700 cursor-pointer font-semibold";
      }

      days.push(
        <div key={`venue-day-${d}`} className="relative py-1 px-0.5">
          <button
            type="button"
            onClick={() => {
              if (isOccupied) {
                alert(`⚠️ La fecha ${dateStr} ya se encuentra ocupada por reservas de cabañas o evento de recinto.`);
                return;
              }
              setVenueForm(prev => ({ ...prev, event_date: dateStr }));
            }}
            className={cellClasses}
            aria-label={dateStr}
            title={
              isOccupied
                ? `⛔ Fecha Ocupada: Existen reservas o evento previo en esta fecha.`
                : isSelected
                ? `✓ Fecha Seleccionada: ${dateStr}`
                : `Disponible para arriendo de recinto: ${dateStr}`
            }
          >
            {d}
            {isOccupied && (
              <span className="absolute bottom-1 w-1 h-1 bg-red-400 rounded-full" />
            )}
            {isSelected && (
              <span className="absolute bottom-1 w-1.5 h-1.5 bg-white rounded-full" />
            )}
          </button>
        </div>
      );
    }

    return (
      <div className="bg-white rounded-2xl border border-purple-100 shadow-sm p-4 w-full">
        <div className="flex items-center justify-between mb-4">
          <button 
            type="button"
            onClick={() => setCurrentVenueCalendarDate(new Date(year, month - 1, 1))}
            className="p-1.5 hover:bg-purple-50 rounded-lg text-gray-500 hover:text-purple-700 transition-colors"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
          </button>
          <div className="font-bold text-gray-900 capitalize text-sm flex items-center gap-2">
            <span>🎪</span>
            <span>{currentVenueCalendarDate.toLocaleString('es-ES', { month: 'long', year: 'numeric' })}</span>
          </div>
          <button 
            type="button"
            onClick={() => setCurrentVenueCalendarDate(new Date(year, month + 1, 1))}
            className="p-1.5 hover:bg-purple-50 rounded-lg text-gray-500 hover:text-purple-700 transition-colors"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
          </button>
        </div>
        <div className="grid grid-cols-7 mb-2 text-center">
          {['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'].map(d => (
            <div key={`header-venue-${d}`} className="text-xs font-bold text-gray-400">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-1">
          {days}
        </div>
        <div className="flex flex-wrap gap-4 mt-4 text-[10px] font-bold uppercase text-gray-500 justify-center border-t pt-3 border-gray-100">
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-purple-600"></span> Día Seleccionado</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-100 border border-emerald-300"></span> Día Disponible</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-red-100 border border-red-300"></span> ⛔ Ocupado (Bloqueado)</span>
        </div>
      </div>
    );
  };


  const isDateInSelectedRangeEditAdmin = (dateStr: string) => {
    const checkIn = editForm.check_in;
    const checkOut = editForm.check_out;
    if (checkIn && checkOut) {
      return dateStr > checkIn && dateStr < checkOut;
    }
    return false;
  };

  const handleDateClickEditAdmin = (dateStr: string) => {
    if (isDateBookedAdmin(dateStr) || isDateClosedAdmin(dateStr)) return; // Solo ignora ocupados y cierres físicos

    const checkIn = editForm.check_in;
    const checkOut = editForm.check_out;

    if (!checkIn || (checkIn && checkOut)) {
      // Seleccionó inicio
      handleEditFormChange({ check_in: dateStr, check_out: '' });
    } else if (checkIn && !checkOut) {
      if (dateStr < checkIn) {
        // Seleccionó fecha anterior, reiniciar checkIn
        handleEditFormChange({ check_in: dateStr, check_out: '' });
      } else if (dateStr === checkIn) {
        // Clic en el mismo día
        handleEditFormChange({ check_in: '', check_out: '' });
      } else {
        // Verificar solapamiento en el medio (reservas o cierres físicos)
        const inDate = new Date(checkIn);
        const outDate = new Date(dateStr);
        let hasOverlap = false;
        
        for (const b of existingBookingsForSelectedCabin) {
            const bIn = new Date(b.check_in);
            const bOut = new Date(b.check_out);
            if (inDate < bOut && outDate > bIn) {
                hasOverlap = true;
                break;
            }
        }

        if (!hasOverlap) {
            for (const c of existingClosuresForSelectedCabin) {
                if (c.reason?.toLowerCase().includes('evento exclusivo recinto')) continue;
                const cIn = new Date(c.start_date);
                const cOut = new Date(c.end_date);
                if (inDate <= cOut && outDate >= cIn) {
                    hasOverlap = true;
                    break;
                }
            }
        }

        if (hasOverlap) {
            // Solapamiento detectado, reiniciar checkIn a esta fecha
            handleEditFormChange({ check_in: dateStr, check_out: '' });
        } else {
            handleEditFormChange({ check_out: dateStr });
        }
      }
    }
  };

  const renderCalendarEditAdmin = () => {
    const year = currentCalendarDate.getFullYear();
    const month = currentCalendarDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay(); // 0 is Sunday
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayStr = new Date().toISOString().split('T')[0];
    
    const days = [];
    
    for (let i = 0; i < firstDay; i++) {
        days.push(<div key={`empty-edit-admin-${i}`} className="p-2"></div>);
    }
    
    for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${year}-${String(month+1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        
        const isPast = dateStr < todayStr;
        const booked = isDateBookedAdmin(dateStr);
        const closed = isDateClosedAdmin(dateStr);
        const venueEvent = getVenueEventClosure(dateStr);
        const isVenueEvent = !closed && !booked && !!venueEvent;
        const closureReason = closed ? getClosureReasonAdmin(dateStr) : venueEvent ? venueEvent.reason : '';
        const isCheckIn = editForm.check_in === dateStr;
        const isCheckOut = editForm.check_out === dateStr;
        const inRange = isDateInSelectedRangeEditAdmin(dateStr);

        let cellClasses = "h-10 w-full flex items-center justify-center text-sm font-medium rounded-full transition-all cursor-pointer relative ";
        
        if (isPast) {
            cellClasses += "text-gray-300 hover:bg-gray-50"; // Permitir pasado por ser reserva manual de administrador
        } else if (booked) {
            cellClasses += "bg-red-50 text-red-400 line-through cursor-not-allowed";
        } else if (closed) {
            cellClasses += "bg-gray-105 text-gray-400 line-through cursor-not-allowed border border-dashed border-gray-300";
        } else if (isCheckIn || isCheckOut) {
            cellClasses += "bg-[#11d442] text-white shadow-md z-10 font-bold";
        } else if (inRange) {
            cellClasses += "bg-[#11d442]/10 text-[#11d442]";
        } else if (isVenueEvent) {
            cellClasses += "bg-purple-100 text-purple-900 border-2 border-dashed border-purple-400 hover:bg-purple-200 font-extrabold shadow-xs";
        } else {
            cellClasses += "text-gray-700 hover:bg-gray-100";
        }

        // Estilos para el background del rango visual conectivo
        let rangeBgClasses = "";
        if (isCheckIn && editForm.check_out) {
            rangeBgClasses = "absolute top-0 bottom-0 right-0 left-1/2 bg-[#11d442]/10 -z-10";
        } else if (isCheckOut && editForm.check_in) {
            rangeBgClasses = "absolute top-0 bottom-0 left-0 right-1/2 bg-[#11d442]/10 -z-10";
        } else if (inRange) {
            rangeBgClasses = "absolute top-0 bottom-0 left-0 right-0 bg-[#11d442]/10 -z-10";
        }

        const isSelectable = !booked && !closed;

        days.push(
            <div key={`day-edit-admin-${d}`} className="relative py-1 px-0.5">
                {rangeBgClasses && <div className={rangeBgClasses}></div>}
                <button 
                  type="button"
                  onClick={() => isSelectable && handleDateClickEditAdmin(dateStr)}
                  disabled={!isSelectable}
                  className={cellClasses}
                  aria-label={dateStr}
                  title={isVenueEvent ? `⚠️ Evento de Recinto: ${closureReason}. Haz clic para autorizar estadía bajo Excepción Conversada.` : closed ? `Cerrado por: ${closureReason}` : undefined}
                >
                  {d}
                  {isVenueEvent && !isCheckIn && !isCheckOut && (
                    <span className="absolute bottom-0.5 w-1 h-1 bg-purple-700 rounded-full" />
                  )}
                </button>
            </div>
        );
    }
    
    return (
        <div className="bg-white rounded-2xl border border-gray-250 shadow-sm p-4 w-full">
            <div className="flex items-center justify-between mb-4">
                <button 
                  type="button"
                  onClick={() => setCurrentCalendarDate(new Date(year, month - 1, 1))}
                  className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-500 transition-colors"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                </button>
                <div className="font-bold text-gray-900 capitalize text-sm">
                  {currentCalendarDate.toLocaleString('es-ES', { month: 'long', year: 'numeric' })}
                </div>
                <button 
                  type="button"
                  onClick={() => setCurrentCalendarDate(new Date(year, month + 1, 1))}
                  className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-500 transition-colors"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                </button>
            </div>
            <div className="grid grid-cols-7 mb-2 text-center">
                {['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'].map(d => (
                    <div key={`header-edit-admin-${d}`} className="text-xs font-bold text-gray-400">{d}</div>
                ))}
            </div>
            <div className="grid grid-cols-7 gap-y-1">
                {days}
            </div>
            <div className="flex flex-wrap gap-3 mt-4 text-[9px] font-bold uppercase text-gray-500 justify-center border-t pt-3 border-gray-100 animate-in fade-in">
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#11d442]"></span> Seleccionado</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-100 border border-red-200"></span> Reservado</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-gray-100 border border-dashed border-gray-300"></span> Cerrado Físico</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-purple-200 border border-purple-400"></span> 🟣 Evento Recinto (Permite Excepción)</span>
            </div>
        </div>
    );
  };

  const handleCreateFormChange = (updatedFields: Partial<typeof createForm>) => {
    if ('cabin_id' in updatedFields) {
      setAllowOverCapacity(false);
    }
    setCreateForm(prev => {
      const nextForm = { ...prev, ...updatedFields };
      const cabin = availableCabins.find(c => c.id === nextForm.cabin_id);
      
      if (updatedFields.extra_stay_mode === 'partial') {
        if (!nextForm.extra_check_in) nextForm.extra_check_in = nextForm.check_in;
        if (!nextForm.extra_check_out) nextForm.extra_check_out = nextForm.check_out;
      }

      const shouldRecalculate = 'cabin_id' in updatedFields || 
                                'check_in' in updatedFields || 
                                'check_out' in updatedFields || 
                                'adults' in updatedFields || 
                                'children' in updatedFields ||
                                'extra_stay_mode' in updatedFields ||
                                'extra_nights' in updatedFields ||
                                'extra_check_in' in updatedFields ||
                                'extra_check_out' in updatedFields;
      
      if (shouldRecalculate && cabin) {
        const isPartial = nextForm.extra_stay_mode === 'partial';
        const customNights = isPartial ? (Number(nextForm.extra_nights) || 0) : undefined;
        const eIn = isPartial ? nextForm.extra_check_in : undefined;
        const eOut = isPartial ? nextForm.extra_check_out : undefined;

        const suggested = (nextForm.check_in && nextForm.check_out)
          ? calcularTarifaOficial(
              cabin,
              nextForm.check_in,
              nextForm.check_out,
              nextForm.adults,
              nextForm.children,
              customNights,
              eIn,
              eOut
            )
          : (cabin.price_per_night || 0);
        
        nextForm.total_price = suggested.toString();
      }
      return nextForm;
    });
  };

  const handleEditFormChange = (updatedFields: Partial<typeof editForm>) => {
    setEditForm(prev => {
      const nextForm = { ...prev, ...updatedFields };
      const cabin = availableCabins.find(c => c.id === nextForm.cabin_id);
      
      if (updatedFields.extra_stay_mode === 'partial') {
        if (!nextForm.extra_check_in) nextForm.extra_check_in = nextForm.check_in;
        if (!nextForm.extra_check_out) nextForm.extra_check_out = nextForm.check_out;
      }

      const shouldRecalculate = 'cabin_id' in updatedFields || 
                                'check_in' in updatedFields || 
                                'check_out' in updatedFields ||
                                'adults' in updatedFields || 
                                'children' in updatedFields ||
                                'extra_stay_mode' in updatedFields ||
                                'extra_nights' in updatedFields ||
                                'extra_check_in' in updatedFields ||
                                'extra_check_out' in updatedFields;
      
      if (shouldRecalculate && cabin) {
        const isPartial = nextForm.extra_stay_mode === 'partial';
        const customNights = isPartial ? (Number(nextForm.extra_nights) || 0) : undefined;
        const eIn = isPartial ? nextForm.extra_check_in : undefined;
        const eOut = isPartial ? nextForm.extra_check_out : undefined;

        const suggested = (nextForm.check_in && nextForm.check_out)
          ? calcularTarifaOficial(
              cabin,
              nextForm.check_in,
              nextForm.check_out,
              Number(nextForm.adults) || 1,
              Number(nextForm.children) || 0,
              customNights,
              eIn,
              eOut
            )
          : (cabin.price_per_night || 0);
        
        nextForm.precio_base = suggested.toString();
      }
      return nextForm;
    });
  };


  // Estados para Modal de Confirmación de Pago
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [bookingToConfirm, setBookingToConfirm] = useState<Booking | null>(null);
  const [paymentForm, setPaymentForm] = useState({ amount: '', reference: '', receiptFile: null as File | null });
  const [isConfirming, setIsConfirming] = useState(false);

  const searchParams = useSearchParams();
  const bookingIdFilter = searchParams.get('id');
  const router = useRouter();

  const clearFilter = () => {
    router.push('/admin/reservas');
  };

  const filteredBookings = bookings.filter(b => !bookingIdFilter || b.id === bookingIdFilter);

  useEffect(() => {
    fetchBookings();
    fetchCabins();
    fetchPlataformas();
    fetchDefaultCommission();
    fetchVenueSettings();
    fetchOccupiedVenueDates();
  }, []);

  async function fetchVenueSettings() {
    try {
      const { data } = await supabase
        .from('settings')
        .select('key, value')
        .in('key', ['venue_pricing_tiers', 'venue_bouncy_castle_fee', 'venue_deposit_percentage', 'venue_max_capacity']);

      if (data) {
        data.forEach((item: any) => {
          if (item.key === 'venue_pricing_tiers') {
            try {
              const parsed = JSON.parse(item.value);
              if (Array.isArray(parsed) && parsed.length > 0) setVenuePricingTiers(parsed);
            } catch (e) {
              console.warn('Error al parsear venue_pricing_tiers:', e);
            }
          } else if (item.key === 'venue_bouncy_castle_fee') {
            const val = Number(item.value);
            if (!isNaN(val)) setVenueBouncyCastleFee(val);
          } else if (item.key === 'venue_deposit_percentage') {
            const val = Number(item.value);
            if (!isNaN(val)) setVenueDepositPercentage(val);
          } else if (item.key === 'venue_max_capacity') {
            const val = Number(item.value);
            if (!isNaN(val)) setVenueMaxCapacity(val);
          }
        });
      }
    } catch (e) {
      console.warn('Error cargando settings de recinto:', e);
    }
  }

  async function fetchOccupiedVenueDates() {
    try {
      const { data, error } = await supabase.rpc('get_occupied_venue_dates');
      if (!error && data) {
        setOccupiedVenueDates(data.map((item: { occupied_date: string }) => item.occupied_date));
      }
    } catch (e) {
      console.warn('Error cargando fechas ocupadas de recinto:', e);
    }
  }

  async function fetchDefaultCommission() {
    const { data } = await supabase
      .from('settings')
      .select('key, value')
      .in('key', ['default_admin_commission', 'min_booking_nights', 'min_advance_booking_days']);

    if (data) {
      const commRow = data.find((r: { key: string; value: string }) => r.key === 'default_admin_commission');
      if (commRow?.value) {
        setDefaultCommission(commRow.value);
      }
      const parsedRules = parseBookingRulesFromSettings(data);
      setMinBookingNights(parsedRules.minBookingNights);
      setMinAdvanceBookingDays(parsedRules.minAdvanceBookingDays);
    }
  }

  async function fetchCabins() {
    const { data } = await supabase.from('cabins').select('id, name, price_per_night, capacity, max_extra_guests, extra_guest_surcharge_percentage').order('name');
    setAvailableCabins(data || []);
  }

  async function fetchPlataformas() {
    const { data } = await supabase.from('plataformas').select('id, nombre, comision_porcentaje').order('nombre');
    setPlataformas(data || []);
  }

  async function fetchBookings() {
    const { data: bookingsData, error } = await supabase
      .from('bookings')
      .select(`
        *,
        cabin:cabins (name),
        plataforma:plataformas (nombre),
        booking_payments (*)
      `)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching bookings:', error);
      setLoading(false);
      return;
    }

    // Cargar cierres temporales
    const { data: closuresData } = await supabase
      .from('cabin_closures')
      .select(`
        *,
        cabin:cabins (name)
      `);

    // Cargar eventos (recinto completo 8h) y sus pagos para el Reporte Financiero unificado
    const { data: eventQuotesData } = await supabase
      .from('event_quotes')
      .select('*')
      .order('event_date', { ascending: false });

    const { data: eventPaymentsData, error: eventPaymentsErr } = await supabase
      .from('event_payments')
      .select('event_quote_id, amount');

    const eventPaymentsByQuote: Record<string, number> = {};
    if (!eventPaymentsErr && eventPaymentsData) {
      for (const p of eventPaymentsData) {
        eventPaymentsByQuote[p.event_quote_id] =
          (eventPaymentsByQuote[p.event_quote_id] || 0) + (Number(p.amount) || 0);
      }
    }

    const enrichedEvents = (eventQuotesData || []).map((eq: any) => ({
      ...eq,
      _totalPagado: eventPaymentsByQuote[eq.id] ?? (Number(eq.deposit_paid) || 0),
    }));
    setReportEventQuotes(enrichedEvents);

    const activeBookings = bookingsData || [];
    const activeClosures = closuresData || [];

    // Calcular colisiones
    const closureConflictsList: any[] = [];
    activeBookings.forEach((b: Booking) => {
      if (b.status === 'Cancelada') return;

      const matchingClosure = activeClosures.find((c: any) => {
        // Los eventos de recinto no son cierres físicos de cabaña; son arriendos diurnos bajo excepción conversada
        if (c.reason?.toLowerCase().includes('evento exclusivo recinto')) {
          return false;
        }

        const bIn = new Date(b.check_in);
        const bOut = new Date(b.check_out);
        const cIn = new Date(c.start_date);
        const cOut = new Date(c.end_date);

        // Cruce de fecha inclusivo para cierres
        const dateOverlap = bIn <= cOut && bOut >= cIn;
        const cabinMatches = !c.cabin_id || c.cabin_id === b.cabin_id;

        return dateOverlap && cabinMatches;
      });

      if (matchingClosure) {
        closureConflictsList.push({
          booking: b,
          closure: matchingClosure
        });
      }
    });

    setBookings(activeBookings);
    setClosures(activeClosures);
    setClosureConflicts(closureConflictsList);
    setLoading(false);
  }

  const getStatusColor = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'pendiente': return 'bg-yellow-100 text-yellow-700';
      case 'confirmada': return 'bg-orange-105 text-orange-700';
      case 'checkin': return 'bg-green-100 text-green-700';
      case 'checkout': return 'bg-blue-100 text-blue-700';
      case 'cancelada': return 'bg-red-100 text-red-700';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  const updateStatus = async (id: string, newStatus: string) => {
    const updatePayload: any = { status: newStatus };
    
    // Si pasa a Confirmada, registrar la fecha, hora y usuario.
    if (newStatus === 'Confirmada') {
      const { data: { user } } = await supabase.auth.getUser();
      updatePayload.confirmed_at = new Date().toISOString();
      updatePayload.confirmed_by = user?.email || 'Admin';
    } else {
      updatePayload.confirmed_at = null;
      updatePayload.confirmed_by = null;
    }

    const { error } = await supabase
      .from('bookings')
      .update(updatePayload)
      .eq('id', id);

    if (error) {
      alert('Error: ' + error.message);
    } else {
      setBookings(bookings.map(b => b.id === id ? { ...b, ...updatePayload } : b));
      fetchBookings();
    }
  };

  const handleStatusChange = (booking: Booking, newStatus: string) => {
    if (newStatus === 'Confirmada') {
      setBookingToConfirm(booking);
      
      const prevPayments = booking.booking_payments?.reduce((sum: number, p: any) => sum + p.amount, 0) || 0;
      const totalAbonadoPrevio = prevPayments === 0 && booking.payment_amount 
        ? booking.payment_amount 
        : prevPayments;
      
      const totalNeto = booking.total_price || 0;
      const sugerido50 = Math.round(totalNeto * 0.5);
      const faltaPara50 = Math.max(0, sugerido50 - totalAbonadoPrevio);
      const sugeridoFinal = faltaPara50 > 0 ? faltaPara50 : Math.max(0, totalNeto - totalAbonadoPrevio);

      setPaymentForm({ 
        amount: sugeridoFinal.toString(), 
        reference: '', 
        receiptFile: null 
      });
      setConfirmModalOpen(true);
    } else if (newStatus === 'Cancelada') {
      setBookingToCancel(booking);
      // Calcular si está expirada o en conflicto para preseleccionar la razón
      const hoursElapsed = Math.floor((new Date().getTime() - new Date(booking.created_at).getTime()) / (1000 * 60 * 60));
      const isExpired = booking.status === 'Pendiente' && hoursElapsed >= 24;
      const conflict = getOverbookingConflict(booking);

      let initialReason: 'no_payment' | 'conflict' | 'other' = 'other';
      if (isExpired) {
        initialReason = 'no_payment';
      } else if (conflict && !conflict.isPriority) {
        initialReason = 'conflict';
      }

      setCancelForm({
        sendEmail: true,
        sendWhatsapp: true,
        reasonType: initialReason
      });
      setCancelModalOpen(true);
    } else {
      updateStatus(booking.id, newStatus);
    }
  };

  const confirmCancelation = async () => {
    if (!bookingToCancel) return;
    setIsCanceling(true);
    try {
      const reasonLabels: Record<string, string> = {
        no_payment: 'Falta de Abono (Plazo 24h vencido)',
        conflict: 'Conflicto de Overbooking / Reubicación',
        other: 'Otro Motivo / Cancelación General'
      };
      const motivoDesc = reasonLabels[cancelForm.reasonType] || 'Cancelación General';
      const prevNotes = bookingToCancel.admin_notes ? `${bookingToCancel.admin_notes}\n` : '';
      const cancelNote = `${prevNotes}[Cancelada el ${new Date().toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} - Motivo: ${motivoDesc}]`;

      // 1. Actualizar estado a Cancelada en Supabase
      const { error } = await supabase
        .from('bookings')
        .update({ 
          status: 'Cancelada',
          confirmed_at: null,
          confirmed_by: null,
          admin_notes: cancelNote
        })
        .eq('id', bookingToCancel.id);

      if (error) throw error;

      // 2. Enviar correo de cancelación si está seleccionado
      if (cancelForm.sendEmail && bookingToCancel.guest_email) {
        fetch('/api/send-cancelation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            guestName: bookingToCancel.guest_name,
            guestEmail: bookingToCancel.guest_email,
            cabinName: bookingToCancel.cabin?.name || 'Cabaña',
            checkIn: new Date(bookingToCancel.check_in).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }),
            checkOut: new Date(bookingToCancel.check_out).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }),
            reasonType: cancelForm.reasonType,
            bookingId: bookingToCancel.id
          })
        }).catch(err => console.error('Error al enviar correo de cancelación:', err));
      }

      // 3. Abrir WhatsApp Web si está seleccionado y hay teléfono
      if (cancelForm.sendWhatsapp && bookingToCancel.guest_phone) {
        let rawPhone = bookingToCancel.guest_phone.replace(/\s+/g, '').replace('+', '');
        if (!rawPhone.startsWith('56') && rawPhone.length === 9) {
          rawPhone = '56' + rawPhone;
        }

        let mensajeText = '';
        if (cancelForm.reasonType === 'no_payment') {
          mensajeText = `Hola *${bookingToCancel.guest_name}*, te saludamos de *Rancho Carmelitas*. Te escribimos en relación a tu solicitud de reserva en la cabaña *${bookingToCancel.cabin?.name || 'Cabaña'}* para las fechas del ${new Date(bookingToCancel.check_in).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })} al ${new Date(bookingToCancel.check_out).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })}. Lamentablemente, debido a que expiró el plazo de 24 horas para registrar el abono del 50%, hemos liberado las fechas en el sistema. Si aún deseas alojarte con nosotros, por favor contáctanos de inmediato para verificar disponibilidad. ¡Muchas gracias!`;
        } else if (cancelForm.reasonType === 'conflict') {
          mensajeText = `Hola *${bookingToCancel.guest_name}*, te saludamos de *Rancho Carmelitas*. Nos contactamos sobre tu solicitud de reserva en la cabaña *${bookingToCancel.cabin?.name || 'Cabaña'}* (${new Date(bookingToCancel.check_in).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })} al ${new Date(bookingToCancel.check_out).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })}). Lamentablemente, se ha generado una colisión de fechas en nuestro sistema con una reserva confirmada anteriormente. Nos encantaría ofrecerte una reubicación en otra de nuestras hermosas cabañas disponibles o ajustar las fechas de tu estadía con un descuento especial. Quedamos a la espera de tu respuesta por esta vía para coordinar la mejor solución. ¡Disculpa las molestias!`;
        } else {
          mensajeText = `Hola *${bookingToCancel.guest_name}*, te escribimos de *Rancho Carmelitas* para informarte que lamentablemente hemos cancelado tu reserva para la cabaña *${bookingToCancel.cabin?.name || 'Cabaña'}* del ${new Date(bookingToCancel.check_in).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })} al ${new Date(bookingToCancel.check_out).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })}. Si tienes dudas o deseas reubicarte, por favor respóndenos por esta vía o llámanos directamente. ¡Muchas gracias!`;
        }

        const whatsappUrl = `https://web.whatsapp.com/send?phone=${rawPhone}&text=${encodeURIComponent(mensajeText)}`;
        window.open(whatsappUrl, '_blank');
      }

      // 4. Actualizar estado local
      setBookings(bookings.map(b => b.id === bookingToCancel.id ? { ...b, status: 'Cancelada', confirmed_at: undefined, confirmed_by: undefined } : b));
      setCancelModalOpen(false);
      setBookingToCancel(null);
      fetchBookings();
    } catch (err: any) {
      alert('Error al cancelar la reserva: ' + err.message);
    } finally {
      setIsCanceling(false);
    }
  };

  const confirmPaymentAndBooking = async () => {
    if (!bookingToConfirm) return;
    setIsConfirming(true);
    try {
      let receiptUrl = null;
      // 1. Upload receipt if exists
      if (paymentForm.receiptFile) {
        const compressedReceipt = await compressImage(paymentForm.receiptFile, 1000, 0.75);
        const fileExt = compressedReceipt.name.split('.').pop();
        const fileName = `${bookingToConfirm.id}-${Date.now()}.${fileExt}`;
        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('payment-receipts')
          .upload(fileName, compressedReceipt);
          
        if (uploadError) {
          console.error('Error al subir el comprobante:', uploadError);
          // throw uploadError; // Podríamos lanzar el error, o continuar sin imagen si falla.
        } else {
          const { data: { publicUrl } } = supabase.storage
            .from('payment-receipts')
            .getPublicUrl(fileName);
          receiptUrl = publicUrl;
        }
      }

      const { data: { user } } = await supabase.auth.getUser();

      // 2. Registrar el abono en la tabla relacional de auditoría de pagos (booking_payments)
      if (Number(paymentForm.amount) > 0) {
        const { error: paymentInsertError } = await supabase
          .from('booking_payments')
          .insert([{
            booking_id: bookingToConfirm.id,
            amount: Number(paymentForm.amount),
            payment_method: 'Transferencia',
            reference: paymentForm.reference || null,
            notes: '[Abono Inicial de Confirmación Rápida]',
            receipt_url: receiptUrl
          }]);
        
        if (paymentInsertError) {
          console.error('Error insertando en booking_payments:', paymentInsertError);
        }
      }
      
      const updatePayload: any = { 
        status: 'Confirmada',
        confirmed_at: new Date().toISOString(),
        confirmed_by: user?.email || 'Admin',
        payment_amount: Number(paymentForm.amount) || null,
        payment_reference: paymentForm.reference || null,
        payment_receipt_url: receiptUrl
      };

      const { error } = await supabase
        .from('bookings')
        .update(updatePayload)
        .eq('id', bookingToConfirm.id);

      if (error) throw error;

      // Actualizar UI
      setBookings(bookings.map(b => b.id === bookingToConfirm.id ? { ...b, ...updatePayload } : b));
      
      // Calcular abonos acumulados totales para enviar en el correo
      const prevPayments = bookingToConfirm.booking_payments?.reduce((sum: number, p: any) => sum + p.amount, 0) || 0;
      const totalAbonadoPrevio = prevPayments === 0 && bookingToConfirm.payment_amount 
        ? bookingToConfirm.payment_amount 
        : prevPayments;
      const nuevoAbonadoTotal = totalAbonadoPrevio + (Number(paymentForm.amount) || 0);
      const refFinal = paymentForm.reference || bookingToConfirm.payment_reference || 'N/A';

      // Enviar correo via API
      fetch('/api/send-payment-confirmation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestName: bookingToConfirm.guest_name,
          guestEmail: bookingToConfirm.guest_email,
          cabinName: bookingToConfirm.cabin?.name || 'Cabaña',
          checkIn: new Date(bookingToConfirm.check_in).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }),
          checkOut: new Date(bookingToConfirm.check_out).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }),
          totalPrice: bookingToConfirm.total_price || 0,
          discountApplied: bookingToConfirm.discount_applied || 0,
          extraGuestsCost: bookingToConfirm.extra_guests_cost || 0,
          paymentAmount: nuevoAbonadoTotal,
          paymentReference: refFinal,
          paymentReceiptUrl: receiptUrl || null,
          adults: bookingToConfirm.adults || 1,
          children: bookingToConfirm.children || 0,
          bookingId: bookingToConfirm.id,
          plataformaNombre: bookingToConfirm.plataforma?.nombre || null,
          plataformaComisionAplicada: bookingToConfirm.plataforma_comision_aplicada || 0,
          requiresInvoice: bookingToConfirm.requires_invoice || false
        })
      });

      setConfirmModalOpen(false);
      setBookingToConfirm(null);
      fetchBookings();
    } catch (err: any) {
      alert('Error confirmando pago: ' + err.message);
    } finally {
      setIsConfirming(false);
    }
  };

  // Función para agregar un pago al PMS en la tabla booking_payments
  const handleAddPmsPayment = async (bookingId: string, customAmount?: number, customMethod?: string, customReference?: string) => {
    setIsAddingPayment(true);
    try {
      let receiptUrl = null;
      const fileToUpload = pmsPaymentForm.receiptFile;
      const amountToRegister = customAmount ?? Number(pmsPaymentForm.amount);
      const methodToRegister = customMethod ?? pmsPaymentForm.payment_method;
      const referenceToRegister = customReference ?? pmsPaymentForm.reference;

      if (!amountToRegister || amountToRegister <= 0) {
        alert('Por favor introduce un monto válido mayor a 0.');
        setIsAddingPayment(false);
        return;
      }

      if (fileToUpload) {
        const compressedReceipt = await compressImage(fileToUpload, 1000, 0.75);
        const fileExt = compressedReceipt.name.split('.').pop();
        const fileName = `payment_${bookingId}_${Date.now()}.${fileExt}`;
        const { error: uploadError } = await supabase.storage
          .from('payment-receipts')
          .upload(fileName, compressedReceipt);

        if (uploadError) {
          console.error('Error al subir comprobante:', uploadError);
        } else {
          const { data: { publicUrl } } = supabase.storage
            .from('payment-receipts')
            .getPublicUrl(fileName);
          receiptUrl = publicUrl;
        }
      }

      const { data, error } = await supabase
        .from('booking_payments')
        .insert([{
          booking_id: bookingId,
          amount: amountToRegister,
          payment_method: methodToRegister,
          reference: referenceToRegister || null,
          notes: pmsPaymentForm.notes || null,
          receipt_url: receiptUrl
        }])
        .select()
        .single();

      if (error) throw error;

      // Recargar reservas para ver reflejado
      await fetchBookings();
      
      // Auto-confirmación inteligente al alcanzar o superar el 50% de abono
      const originalBooking = bookings.find(b => b.id === bookingId);
      let fueAutoConfirmada = false;
      
      if (originalBooking) {
        if (originalBooking.status === 'Pendiente') {
          const prevPayments = originalBooking.booking_payments?.reduce((sum: number, p: any) => sum + p.amount, 0) || 0;
          const totalAbonadoPrevio = prevPayments === 0 && originalBooking.payment_amount 
            ? originalBooking.payment_amount 
            : prevPayments;
          const nuevoAbonadoTotal = totalAbonadoPrevio + amountToRegister;
          const abonoRequerido50 = Math.round(originalBooking.total_price * 0.5);

          if (nuevoAbonadoTotal >= abonoRequerido50) {
            const { data: { user } } = await supabase.auth.getUser();
            const updatePayload = {
              status: 'Confirmada',
              confirmed_at: new Date().toISOString(),
              confirmed_by: user?.email || 'Admin Auto-Abono'
            };

            const { error: updateError } = await supabase
              .from('bookings')
              .update(updatePayload)
              .eq('id', bookingId);

            if (!updateError) {
              fueAutoConfirmada = true;
              
              // Actualizar localmente la referencia del modal si estuviera abierta
              if (selectedBookingForPayments && selectedBookingForPayments.id === bookingId) {
                setSelectedBookingForPayments(prev => prev ? {
                  ...prev,
                  status: 'Confirmada',
                  confirmed_at: updatePayload.confirmed_at,
                  confirmed_by: updatePayload.confirmed_by
                } : null);
              }

              // Disparar correo de confirmación de forma desatendida y asíncrona
              fetch('/api/send-payment-confirmation', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  guestName: originalBooking.guest_name,
                  guestEmail: originalBooking.guest_email,
                  cabinName: originalBooking.cabin?.name || 'Cabaña',
                  checkIn: new Date(originalBooking.check_in).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }),
                  checkOut: new Date(originalBooking.check_out).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }),
                  totalPrice: originalBooking.total_price || 0,
                  discountApplied: originalBooking.discount_applied || 0,
                  extraGuestsCost: originalBooking.extra_guests_cost || 0,
                  paymentAmount: nuevoAbonadoTotal,
                  paymentReference: referenceToRegister || 'Auto-Abono',
                  paymentReceiptUrl: receiptUrl || null,
                  adults: originalBooking.adults || 1,
                  children: originalBooking.children || 0,
                  bookingId: originalBooking.id,
                  plataformaNombre: originalBooking.plataforma?.nombre || null,
                  plataformaComisionAplicada: originalBooking.plataforma_comision_aplicada || 0,
                  requiresInvoice: originalBooking.requires_invoice || false
                })
              }).catch(e => console.error('Error al enviar correo automático de abono:', e));

              // Refrescar reservas en UI para reflejar el estado Confirmada
              await fetchBookings();
              
              alert(`💡 ¡Excelente! El abono acumulado (${formatMoney(nuevoAbonadoTotal)}) alcanza o supera el 50% de la tarifa total de la reserva (${formatMoney(abonoRequerido50)}).\n\nLa reserva ha sido PROMOVIDA AUTOMÁTICAMENTE al estado "Confirmada" y se ha disparado la notificación por correo al huésped.`);
            } else {
              console.error('Error al promover estado automáticamente:', updateError);
            }
          }
        } else if (originalBooking.status === 'Confirmada') {
          // Si ya está confirmada, simplemente notificar el nuevo abono registrado y el saldo restante
          const prevPayments = originalBooking.booking_payments?.reduce((sum: number, p: any) => sum + p.amount, 0) || 0;
          const totalAbonadoPrevio = prevPayments === 0 && originalBooking.payment_amount 
            ? originalBooking.payment_amount 
            : prevPayments;
          const nuevoAbonadoTotal = totalAbonadoPrevio + amountToRegister;

          fetch('/api/send-payment-confirmation', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              guestName: originalBooking.guest_name,
              guestEmail: originalBooking.guest_email,
              cabinName: originalBooking.cabin?.name || 'Cabaña',
              checkIn: new Date(originalBooking.check_in).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }),
              checkOut: new Date(originalBooking.check_out).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }),
              totalPrice: originalBooking.total_price || 0,
              discountApplied: originalBooking.discount_applied || 0,
              extraGuestsCost: originalBooking.extra_guests_cost || 0,
              paymentAmount: nuevoAbonadoTotal,
              paymentReference: referenceToRegister || 'Abono',
              paymentReceiptUrl: receiptUrl || null,
              adults: originalBooking.adults || 1,
              children: originalBooking.children || 0,
              bookingId: originalBooking.id,
              plataformaNombre: originalBooking.plataforma?.nombre || null,
              plataformaComisionAplicada: originalBooking.plataforma_comision_aplicada || 0,
              requiresInvoice: originalBooking.requires_invoice || false
            })
          }).catch(e => console.error('Error al enviar correo de abono adicional:', e));
        }
      }
      
      // Limpiar formulario de pago
      setPmsPaymentForm({
        amount: '',
        payment_method: 'Transferencia',
        reference: '',
        notes: '',
        receiptFile: null
      });

      // Si estábamos en el modal de pagos, actualizar la referencia seleccionada
      if (selectedBookingForPayments && selectedBookingForPayments.id === bookingId) {
        const payments = [...(selectedBookingForPayments.booking_payments || []), data];
        setSelectedBookingForPayments({
          ...selectedBookingForPayments,
          booking_payments: payments
        });
      }

      // Si estábamos en el modal de check-in, actualizar la referencia seleccionada
      if (selectedBookingForCheckIn && selectedBookingForCheckIn.id === bookingId) {
        const payments = [...(selectedBookingForCheckIn.booking_payments || []), data];
        setSelectedBookingForCheckIn({
          ...selectedBookingForCheckIn,
          booking_payments: payments
        });
      }

      alert('Pago registrado correctamente en la auditoría del sistema.');
    } catch (err: any) {
      alert('Error al registrar pago: ' + err.message);
    } finally {
      setIsAddingPayment(false);
    }
  };

  // Función para procesar el Check-In
  const handlePmsCheckIn = async () => {
    if (!selectedBookingForCheckIn) return;
    setIsProcessingCheckIn(true);
    try {
      // 1. Guardar ficha del huésped y cambiar estado a 'checkin'
      const { error: bookingError } = await supabase
        .from('bookings')
        .update({
          status: 'checkin',
          guest_rut: checkInForm.guest_rut || null,
          vehicle_plate: checkInForm.vehicle_plate || null,
          guest_nationality: checkInForm.guest_nationality || null,
          guest_preferences: checkInForm.guest_preferences || null,
          guest_birthdate: checkInForm.guest_birthdate || null,
          admin_notes: selectedBookingForCheckIn.admin_notes 
            ? `${selectedBookingForCheckIn.admin_notes} [Check-In realizado el ${new Date().toLocaleDateString('es-ES')}]`
            : `[Check-In realizado el ${new Date().toLocaleDateString('es-ES')}]`
        })
        .eq('id', selectedBookingForCheckIn.id);

      if (bookingError) throw bookingError;

      // 2. Cambiar cabaña a 'Ocupada'
      const { error: cabinError } = await supabase
        .from('cabins')
        .update({ housekeeping_status: 'Ocupada' })
        .eq('id', selectedBookingForCheckIn.cabin_id);

      if (cabinError) throw cabinError;

      setCheckInModalOpen(false);
      setSelectedBookingForCheckIn(null);
      await fetchBookings();
      alert('Check-In procesado con éxito. Huésped ingresado a cabaña y estado actualizado a Ocupada.');
    } catch (err: any) {
      alert('Error en Check-In: ' + err.message);
    } finally {
      setIsProcessingCheckIn(false);
    }
  };

  // Función para procesar el Check-Out
  const handlePmsCheckOut = async () => {
    if (!selectedBookingForCheckOut) return;
    setIsProcessingCheckOut(true);
    try {
      // 1. Cambiar estado de reserva a 'checkout'
      const { error: bookingError } = await supabase
        .from('bookings')
        .update({
          status: 'checkout',
          admin_notes: selectedBookingForCheckOut.admin_notes
            ? `${selectedBookingForCheckOut.admin_notes} [Check-Out: Llaves recibidas. Inspección realizada. Notas: ${checkOutNotes || 'Ninguna'}]`
            : `[Check-Out: Llaves recibidas. Inspección realizada. Notas: ${checkOutNotes || 'Ninguna'}]`
        })
        .eq('id', selectedBookingForCheckOut.id);

      if (bookingError) throw bookingError;

      // 2. Cambiar cabaña a 'Necesita Aseo'
      const { error: cabinError } = await supabase
        .from('cabins')
        .update({ housekeeping_status: 'Necesita Aseo' })
        .eq('id', selectedBookingForCheckOut.cabin_id);

      if (cabinError) throw cabinError;

      // 3. Enviar correo de despedida y agradecimiento en segundo plano (asíncrono)
      if (selectedBookingForCheckOut.guest_email) {
        fetch('/api/send-checkout-thankyou', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            guestName: selectedBookingForCheckOut.guest_name,
            guestEmail: selectedBookingForCheckOut.guest_email,
            cabinName: selectedBookingForCheckOut.cabin?.name || 'Cabaña',
            checkIn: new Date(selectedBookingForCheckOut.check_in).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }),
            checkOut: new Date(selectedBookingForCheckOut.check_out).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }),
            bookingId: selectedBookingForCheckOut.id,
          })
        }).catch(err => {
          console.error('[PMS Check-Out] Error al disparar el correo de agradecimiento:', err);
        });
      }

      setCheckOutModalOpen(false);
      setSelectedBookingForCheckOut(null);
      setCheckOutNotes('');
      await fetchBookings();
      alert('Check-Out procesado con éxito. Llaves devueltas, cabaña enviada a Housekeeping (Necesita Aseo) y correo de despedida enviado.');
    } catch (err: any) {
      alert('Error en Check-Out: ' + err.message);
    } finally {
      setIsProcessingCheckOut(false);
    }
  };

  const startEditing = (booking: Booking) => {
    setEditingBooking(booking);
    
    // Calcular el precio base original usando el helper financiero unificado
    const breakdown = getBookingBreakdown(booking);
    const baseOriginal = breakdown.precioBaseOriginal;

    setEditForm({
      cabin_id: booking.cabin_id,
      check_in: formatDateString(booking.check_in),
      check_out: formatDateString(booking.check_out),
      adults: booking.adults || 1,
      children: booking.children || 0,
      extra_stay_mode: 'full',
      extra_nights: '',
      extra_check_in: formatDateString(booking.check_in),
      extra_check_out: formatDateString(booking.check_out),
      discount_type: 'fixed',
      discount_value: booking.discount_applied ?? '',
      admin_notes: booking.admin_notes ?? '',
      plataforma_id: booking.plataforma_id ?? '',
      plataforma_comision_aplicada: booking.plataforma_comision_aplicada ?? '',
      admin_comision_porcentaje: booking.admin_comision_porcentaje || defaultCommission,
      requires_invoice: booking.requires_invoice || false,
      precio_base: Math.round(baseOriginal).toString(),
      guest_rut: booking.guest_rut ?? '',
      vehicle_plate: booking.vehicle_plate ?? '',
      guest_nationality: booking.guest_nationality ?? '',
      guest_preferences: booking.guest_preferences ?? '',
      guest_birthdate: booking.guest_birthdate ?? ''
    });
  };

  const saveEdit = async () => {
    if (!editingBooking) return;

    // 1. VALIDACIÓN ESTRICTA DE CIERRES TEMPORALES CON SOPORTE DE EXCEPCIÓN CONVERSADA
    const { data: cierresCol, error: cierresError } = await supabase
      .from('cabin_closures')
      .select('reason')
      .or(`cabin_id.eq.${editForm.cabin_id},cabin_id.is.null`)
      .lte('start_date', editForm.check_out)
      .gte('end_date', editForm.check_in);

    if (cierresError) throw cierresError;

    let exceptionApproved = false;
    if (cierresCol && cierresCol.length > 0) {
      const isVenueEvent = cierresCol.some(c => c.reason?.toLowerCase().includes('evento exclusivo recinto'));
      if (isVenueEvent) {
        const confirmException = window.confirm(
          `⚠️ ¡ATENCIÓN DE EXCEPCIÓN CONVERSADA!\n\n` +
          `En las fechas seleccionadas hay un EVENTO DE RECINTO COMPLETO:\n"${cierresCol[0].reason}".\n\n` +
          `¿Confirmas que esta excepción fue acordada y autorizada con el cliente para permitir el guardado?`
        );
        if (!confirmException) return;
        exceptionApproved = true;
      } else {
        alert(`❌ Error Absoluto: No se puede guardar la modificación debido a que la cabaña se encuentra bajo un CIERRE TEMPORAL programado por: "${cierresCol[0].reason}".`);
        return;
      }
    }

    // 2. VALIDACIÓN DE CAPACIDAD MÁXIMA
    const selectedCabin = availableCabins.find(c => c.id === editForm.cabin_id);
    const maxTotalGuests = selectedCabin ? (selectedCabin.capacity || 2) + (selectedCabin.max_extra_guests || 0) : 0;
    const totalGuestsRequested = Number(editForm.adults) + Number(editForm.children);
    if (selectedCabin && totalGuestsRequested > maxTotalGuests) {
      alert(`❌ Error: El total de huéspedes (${totalGuestsRequested}) excede la capacidad máxima permitida para la cabaña (${maxTotalGuests} personas). Ajusta la cantidad de huéspedes antes de guardar.`);
      return;
    }

    const isPartial = editForm.extra_stay_mode === 'partial';
    const customExtraNights = isPartial ? (Number(editForm.extra_nights) || 0) : undefined;
    const extraDetails = getExtraGuestDetails(
      selectedCabin,
      editForm.check_in,
      editForm.check_out,
      Number(editForm.adults) || 1,
      Number(editForm.children) || 0,
      customExtraNights,
      isPartial ? editForm.extra_check_in : undefined,
      isPartial ? editForm.extra_check_out : undefined
    );

    const precioBaseOriginal = Number(editForm.precio_base) || 0;
    let calculatedDiscount = 0;
    let finalNotes = editForm.admin_notes || '';
    if (exceptionApproved && cierresCol && cierresCol[0]) {
      finalNotes = `[EXCEPCIÓN AUTORIZADA: Huésped aceptó estadía durante Evento de Recinto (${cierresCol[0].reason})] ${finalNotes}`.trim();
    }

    // Glosa explicativa de adicionales en notas si aplica
    const extraGuestsCost = extraDetails ? extraDetails.totalExtraCost : 0;
    if (extraDetails && extraDetails.extraGuests > 0) {
      const modeStr = isPartial 
        ? `del ${editForm.extra_check_in || editForm.check_in} al ${editForm.extra_check_out || editForm.check_out} (${extraDetails.effectiveExtraNights} noches parciales)` 
        : `estadía completa (${extraDetails.effectiveExtraNights} noches)`;
      const floorStr = extraDetails.isMinFloorApplied ? ' [Piso mín $10k]' : '';
      const extraGlosa = `[Adicionales: ${extraDetails.extraGuests} pers. ${modeStr} x $${extraDetails.surchargePerExtraPerson.toLocaleString('es-CL')}/noche${floorStr} = $${extraGuestsCost.toLocaleString('es-CL')}]`;
      if (!finalNotes.includes(extraGlosa)) {
        finalNotes = finalNotes ? `${finalNotes} ${extraGlosa}` : extraGlosa;
      }
    }

    const numericValue = Number(editForm.discount_value) || 0;
    if (numericValue > 0) {
      if (editForm.discount_type === 'percentage') {
        calculatedDiscount = precioBaseOriginal * (numericValue / 100);
        const discountString = `[Descuento aplicado: ${numericValue}%]`;
        if (!finalNotes.includes(discountString)) {
          finalNotes = finalNotes ? `${finalNotes} ${discountString}` : discountString;
        }
      } else {
        calculatedDiscount = numericValue;
      }
    }

    // Calcular nuevo total a pagar por el huésped usando las fórmulas correctas
    const precioBaseNeto = Math.max(0, precioBaseOriginal - calculatedDiscount);
    const platId = editForm.plataforma_id;
    const platComPct = Number(editForm.plataforma_comision_aplicada) || 0;
    const adminComPct = Number(editForm.admin_comision_porcentaje) || 0;
    const isInvoice = !!editForm.requires_invoice;

    const { totalCliente: nuevoTotalAPagar } = calculateForwardTotal({
      precioBaseNeto,
      requiresInvoice: isInvoice,
      platComPct,
    });

    // Aquí actualizamos cabaña y/o fechas en Supabase
    const { error } = await supabase
      .from('bookings')
      .update({
        cabin_id: editForm.cabin_id,
        check_in: editForm.check_in,
        check_out: editForm.check_out,
        adults: Number(editForm.adults) || 1,
        children: Number(editForm.children) || 0,
        extra_guests_cost: extraGuestsCost,
        discount_applied: Math.round(calculatedDiscount),
        admin_notes: finalNotes,
        plataforma_id: platId || null,
        plataforma_comision_aplicada: platComPct,
        admin_comision_porcentaje: adminComPct,
        requires_invoice: editForm.requires_invoice,
        total_price: nuevoTotalAPagar,
        guest_rut: editForm.guest_rut || null,
        vehicle_plate: editForm.vehicle_plate || null,
        guest_nationality: editForm.guest_nationality || null,
        guest_preferences: editForm.guest_preferences || null,
        guest_birthdate: editForm.guest_birthdate || null
      })
      .eq('id', editingBooking.id);

    if (error) {
      alert('Error al actualizar: ' + error.message);
    } else {
      // Actualizamos el estado local
      const updatedCabin = availableCabins.find(c => c.id === editForm.cabin_id);
      const updatedPlataforma = plataformas.find(p => p.id === platId);
      setBookings(bookings.map(b => b.id === editingBooking.id 
        ? { 
            ...b, 
            cabin_id: editForm.cabin_id, 
            check_in: editForm.check_in, 
            check_out: editForm.check_out,
            adults: Number(editForm.adults) || 1,
            children: Number(editForm.children) || 0,
            extra_guests_cost: extraGuestsCost,
            discount_applied: Math.round(calculatedDiscount),
            admin_notes: finalNotes,
            plataforma_id: platId || undefined,
            plataforma_comision_aplicada: platComPct,
            admin_comision_porcentaje: adminComPct,
            requires_invoice: editForm.requires_invoice,
            total_price: nuevoTotalAPagar,
            cabin: updatedCabin ? { name: updatedCabin.name } : b.cabin,
            plataforma: updatedPlataforma ? { nombre: updatedPlataforma.nombre } : undefined,
            guest_rut: editForm.guest_rut || undefined,
            vehicle_plate: editForm.vehicle_plate || undefined,
            guest_nationality: editForm.guest_nationality || undefined,
            guest_preferences: editForm.guest_preferences || undefined,
            guest_birthdate: editForm.guest_birthdate || undefined
          } 
        : b
      ));
      setEditingBooking(null);
      fetchBookings();
    }
  };

  const createBooking = async () => {
    setIsCreating(true);
    try {
      // 1. VALIDACIÓN ESTRICTA DE CIERRES TEMPORALES CON SOPORTE DE EXCEPCIÓN CONVERSADA
      const { data: cierresCol, error: cierresError } = await supabase
        .from('cabin_closures')
        .select('reason')
        .or(`cabin_id.eq.${createForm.cabin_id},cabin_id.is.null`)
        .lte('start_date', createForm.check_out)
        .gte('end_date', createForm.check_in);

      if (cierresError) throw cierresError;

      let exceptionApproved = false;
      if (cierresCol && cierresCol.length > 0) {
        const isVenueEvent = cierresCol.some(c => c.reason?.toLowerCase().includes('evento exclusivo recinto'));
        if (isVenueEvent) {
          const confirmException = window.confirm(
            `⚠️ ¡ATENCIÓN DE EXCEPCIÓN CONVERSADA!\n\n` +
            `En las fechas seleccionadas hay un EVENTO DE RECINTO COMPLETO:\n"${cierresCol[0].reason}".\n\n` +
            `Según la directiva del dueño, las cabañas no se arriendan al público general salvo EXCEPCIONES CONVERSADAS explícitamente con el cliente (quien acepta la presencia del paseo/evento diurno).\n\n` +
            `¿Confirmas que esta excepción fue acordada y autorizada con el cliente para permitir el guardado?`
          );
          if (!confirmException) {
            setIsCreating(false);
            return;
          }
          exceptionApproved = true;
        } else {
          alert(`❌ Error Absoluto: No se puede guardar la reserva debido a que la cabaña se encuentra bajo un CIERRE TEMPORAL programado por: "${cierresCol[0].reason}".`);
          setIsCreating(false);
          return;
        }
      }

      // 2. VALIDACIÓN DE CAPACIDAD MÁXIMA
      const selectedCabin = availableCabins.find(c => c.id === createForm.cabin_id);
      const maxTotalGuests = selectedCabin ? (selectedCabin.capacity || 2) + (selectedCabin.max_extra_guests || 0) : 0;
      const totalGuestsRequested = Number(createForm.adults) + Number(createForm.children);
      if (selectedCabin && totalGuestsRequested > maxTotalGuests) {
        alert(`❌ Error: El total de huéspedes (${totalGuestsRequested}) excede la capacidad máxima permitida para la cabaña (${maxTotalGuests} personas). Ajusta la cantidad de huéspedes antes de guardar.`);
        setIsCreating(false);
        return;
      }

      const isPartialCreate = createForm.extra_stay_mode === 'partial';
      const customExtraNights = isPartialCreate ? (Number(createForm.extra_nights) || 0) : undefined;
      const extraDetails = getExtraGuestDetails(
        selectedCabin,
        createForm.check_in,
        createForm.check_out,
        Number(createForm.adults) || 1,
        Number(createForm.children) || 0,
        customExtraNights,
        isPartialCreate ? createForm.extra_check_in : undefined,
        isPartialCreate ? createForm.extra_check_out : undefined
      );

      const totalPriceNum = Number(createForm.total_price) || 0;
      let calculatedDiscount = 0;
      let finalNotes = createForm.admin_notes || '';
      if (exceptionApproved && cierresCol && cierresCol[0]) {
        finalNotes = `[EXCEPCIÓN AUTORIZADA: Huésped aceptó estadía durante Evento de Recinto (${cierresCol[0].reason})] ${finalNotes}`.trim();
      }

      const extraGuestsCost = extraDetails ? extraDetails.totalExtraCost : 0;
      if (extraDetails && extraDetails.extraGuests > 0) {
        const modeStr = isPartialCreate 
          ? `del ${createForm.extra_check_in || createForm.check_in} al ${createForm.extra_check_out || createForm.check_out} (${extraDetails.effectiveExtraNights} noches parciales)` 
          : `estadía completa (${extraDetails.effectiveExtraNights} noches)`;
        const floorStr = extraDetails.isMinFloorApplied ? ' [Piso mín $10k]' : '';
        const extraGlosa = `[Adicionales: ${extraDetails.extraGuests} pers. ${modeStr} x $${extraDetails.surchargePerExtraPerson.toLocaleString('es-CL')}/noche${floorStr} = $${extraGuestsCost.toLocaleString('es-CL')}]`;
        if (!finalNotes.includes(extraGlosa)) {
          finalNotes = finalNotes ? `${finalNotes} ${extraGlosa}` : extraGlosa;
        }
      }

      const numericValue = Number(createForm.discount_value) || 0;
      if (numericValue > 0) {
        if (createForm.discount_type === 'percentage') {
          calculatedDiscount = totalPriceNum * (numericValue / 100);
          const discountString = `[Descuento aplicado: ${numericValue}%]`;
          if (!finalNotes.includes(discountString)) {
            finalNotes = finalNotes ? `${finalNotes} ${discountString}` : discountString;
          }
        } else {
          calculatedDiscount = numericValue;
        }
      }

      const plataformaComisionNum = Number(createForm.plataforma_comision_aplicada) || 0;
      const adminComisionNum = Number(createForm.admin_comision_porcentaje) || 0;

      // Calcular nuevo total a pagar por el huésped usando las fórmulas correctas
      const precioBaseNeto = Math.max(0, totalPriceNum - calculatedDiscount);
      const platId = createForm.plataforma_id;
      const isInvoice = !!createForm.requires_invoice;

      const { totalCliente: nuevoTotalAPagar } = calculateForwardTotal({
        precioBaseNeto,
        requiresInvoice: isInvoice,
        platComPct: plataformaComisionNum,
      });

      const { data, error } = await supabase
        .from('bookings')
        .insert([{
          guest_name: createForm.guest_name,
          guest_email: createForm.guest_email,
          guest_phone: createForm.guest_phone || null,
          cabin_id: createForm.cabin_id,
          check_in: createForm.check_in,
          check_out: createForm.check_out,
          adults: Number(createForm.adults) || 1,
          children: Number(createForm.children) || 0,
          extra_guests_cost: extraGuestsCost,
          requires_invoice: createForm.requires_invoice,
          total_price: nuevoTotalAPagar,
          discount_applied: Math.round(calculatedDiscount),
          plataforma_id: platId || null,
          plataforma_comision_aplicada: plataformaComisionNum,
          admin_comision_porcentaje: adminComisionNum,
          admin_notes: finalNotes || null,
          status: createForm.status,
          guest_rut: createForm.guest_rut || null,
          vehicle_plate: createForm.vehicle_plate || null,
          guest_nationality: createForm.guest_nationality || null,
          guest_preferences: createForm.guest_preferences || null,
          guest_birthdate: createForm.guest_birthdate || null
        }])
        .select(`
          *,
          cabin:cabins (name),
          plataforma:plataformas (nombre)
        `)
        .single();

      if (error) throw error;

      // Despachar correos de notificación automática (confirmación al cliente + alerta a la administración)
      if (data?.guest_email) {
        try {
          fetch('/api/send-confirmation', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              guestName: data.guest_name,
              guestEmail: data.guest_email,
              cabinName: data.cabin?.name || 'Cabaña Rancho Carmelitas',
              checkIn: data.check_in,
              checkOut: data.check_out,
              totalPrice: data.total_price,
              bookingId: data.id
            })
          }).catch(mailErr => console.warn('[createBooking] Advertencia en segundo plano enviando correos:', mailErr));
        } catch (mailErr) {
          console.warn('[createBooking] Error enviando correo de confirmación:', mailErr);
        }
      }

      setBookings([data, ...bookings]);
      setCreateModalOpen(false);
    } catch (err: any) {
      alert('Error al crear la reserva: ' + err.message);
    } finally {
      setIsCreating(false);
    }
  };

  const calculateVenueQuoteDetails = () => {
    const adults = Number(venueForm.adults_count) || 0;
    const children = Number(venueForm.children_count) || 0;
    const under3 = Number(venueForm.under_3_years_count) || 0;
    const payingGuests = Math.max(1, adults + children);
    const totalGuests = payingGuests + under3;

    const tiers = venuePricingTiers.length > 0 ? venuePricingTiers : [
      { id: 'tier-1', name: 'Paseo Estándar (hasta 20 personas)', min_guests: 1, max_guests: 20, base_price: 190000, included_guests: 20, extra_guest_fee: 0 },
      { id: 'tier-2', name: 'Paseo Mediano (21 a 40 personas)', min_guests: 21, max_guests: 40, base_price: 250000, included_guests: 40, extra_guest_fee: 0 },
      { id: 'tier-3', name: 'Paseo Grande (41 a 70 personas)', min_guests: 41, max_guests: 70, base_price: 350000, included_guests: 70, extra_guest_fee: 0 }
    ];

    let matchedTier = tiers.find(t => payingGuests >= t.min_guests && payingGuests <= t.max_guests);
    if (!matchedTier && tiers.length > 0) {
      matchedTier = tiers[tiers.length - 1];
    }

    const basePrice = matchedTier ? Number(matchedTier.base_price) || 190000 : 190000;
    const tierName = matchedTier ? matchedTier.name : 'Tarifa Estándar';
    const bouncyFee = venueForm.has_bouncy_castle ? venueBouncyCastleFee : 0;
    const supportCabinFee = venueForm.includes_support_cabin ? (Number(venueForm.support_cabin_extra_fee) || 0) : 0;
    const totalAmount = basePrice + bouncyFee + supportCabinFee;
    const depositRequired = Math.round(totalAmount * (venueDepositPercentage / 100));

    return {
      payingGuests,
      totalGuests,
      matchedTier,
      tierName,
      basePrice,
      bouncyFee,
      supportCabinFee,
      totalAmount,
      depositRequired,
      isOverCapacity: totalGuests > venueMaxCapacity
    };
  };

  const handleCreateVenueBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!venueForm.event_date) {
      alert('Por favor selecciona la fecha del evento.');
      return;
    }
    if (!venueForm.organizer_name.trim()) {
      alert('Por favor ingresa el nombre del responsable u organizador.');
      return;
    }
    if (occupiedVenueDates.includes(venueForm.event_date)) {
      if (!confirm('⚠️ ATENCIÓN: La fecha seleccionada ya figura como OCUPADA en el sistema (por reservas de cabañas o eventos).\n\n¿Deseas continuar y registrar este evento de todas formas bajo tu autorización administrativa?')) {
        return;
      }
    }

    setIsCreatingVenue(true);
    try {
      const details = calculateVenueQuoteDetails();
      const { data: { user } } = await supabase.auth.getUser();
      const adminEmail = user?.email || 'Administración';

      const isConfirmed = venueForm.status === 'Confirmada';
      const depositPaidNum = (venueForm.deposit_paid !== '' && !isNaN(Number(venueForm.deposit_paid)))
        ? Math.max(0, Number(venueForm.deposit_paid))
        : 0;

      const payload = {
        event_date: venueForm.event_date,
        start_time: venueForm.start_time || '10:00:00',
        end_time: venueForm.end_time || '18:00:00',
        organizer_name: venueForm.organizer_name.trim(),
        organizer_email: venueForm.organizer_email.trim() || 'contacto@ranchocarmelitas.com',
        organizer_phone: venueForm.organizer_phone.trim() || 'N/A',
        organizer_rut: venueForm.organizer_rut.trim() || null,
        group_type: venueForm.group_type,
        group_name: venueForm.group_name.trim() || venueForm.organizer_name.trim(),
        total_guests: details.totalGuests,
        adults_count: Number(venueForm.adults_count) || 1,
        children_count: Number(venueForm.children_count) || 0,
        under_3_years_count: Number(venueForm.under_3_years_count) || 0,
        has_bouncy_castle: venueForm.has_bouncy_castle,
        bouncy_castle_fee: details.bouncyFee,
        extra_services_notes: venueForm.admin_notes.trim() || null,
        base_price: details.basePrice,
        extra_guests_cost: 0,
        total_amount: details.totalAmount,
        deposit_required: details.depositRequired,
        deposit_paid: depositPaidNum,
        status: venueForm.status,
        payment_method: depositPaidNum > 0 ? venueForm.payment_method : 'Pendiente de pago',
        payment_reference: venueForm.payment_reference.trim() || (isConfirmed ? (depositPaidNum > 0 ? 'Reserva manual directa en PMS' : 'Reserva manual directa sin abono inicial') : null),
        admin_notes: venueForm.admin_notes.trim() || null,
        approved_by: venueForm.status !== 'Cotizacion_Pendiente' ? adminEmail : null,
        approved_at: venueForm.status !== 'Cotizacion_Pendiente' ? new Date().toISOString() : null,
        includes_support_cabin: venueForm.includes_support_cabin,
        support_cabin_id: venueForm.includes_support_cabin ? (venueForm.support_cabin_id || null) : null,
        support_cabin_extra_fee: details.supportCabinFee,
        admin_comision_porcentaje: Number(defaultCommission) || 0
      };

      const { data: newQuote, error: insertError } = await supabase
        .from('event_quotes')
        .insert(payload)
        .select()
        .single();

      if (insertError) throw insertError;

      // Registrar abono inicial en historial separado event_payments si hay monto > 0
      if (newQuote && payload.deposit_paid > 0) {
        await supabase.from('event_payments').insert([{
          event_quote_id: newQuote.id,
          amount: payload.deposit_paid,
          payment_method: payload.payment_method || 'Transferencia',
          reference: payload.payment_reference || 'Reserva manual directa en PMS',
          notes: 'Abono inicial registrado al crear reserva manual',
          recorded_by: 'Administración'
        }]);
      }

      // Si se crea como Confirmada, asegurar cierre total en cabin_closures
      if (isConfirmed && newQuote) {
        const { data: existingClosure } = await supabase
          .from('cabin_closures')
          .select('id')
          .is('cabin_id', null)
          .eq('start_date', venueForm.event_date)
          .eq('end_date', venueForm.event_date)
          .maybeSingle();

        if (!existingClosure) {
          const { data: createdClosure, error: closureErr } = await supabase
            .from('cabin_closures')
            .insert({
              cabin_id: null,
              start_date: venueForm.event_date,
              end_date: venueForm.event_date,
              reason: `Evento Exclusivo Recinto: ${payload.group_name}`
            })
            .select('id')
            .single();

          if (!closureErr && createdClosure) {
            await supabase
              .from('event_quotes')
              .update({ associated_closure_id: createdClosure.id })
              .eq('id', newQuote.id);
          }
        }
      }

      // Notificación de email si el correo es real
      if (payload.organizer_email && !payload.organizer_email.includes('contacto@ranchocarmelitas.com')) {
        const mailAction = isConfirmed ? 'confirmed' : (venueForm.status === 'Aprobada' ? 'approved' : 'created');
        fetch('/api/send-event-quote-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: mailAction,
            quoteId: newQuote.id
          })
        }).catch(e => console.warn('[handleCreateVenueBooking] Error enviando correo:', e));
      }

      alert(
        isConfirmed
          ? '🎉 ¡Reserva de Recinto Completo creada y confirmada exitosamente! Todas las cabañas han quedado bloqueadas automáticamente para esa fecha.'
          : venueForm.status === 'Aprobada'
          ? '📧 ¡Cotización de Recinto Aprobada exitosamente! Se ha enviado el correo oficial con el enlace de pago al organizador para que abone el 50%.'
          : '✓ Cotización de Recinto Completo guardada en revisión exitosamente.'
      );

      setCreateModalOpen(false);
      await fetchBookings();
      await fetchOccupiedVenueDates();
      setActiveTab('eventos');
    } catch (err: any) {
      alert('Error al registrar reserva de recinto: ' + (err?.message || 'Error desconocido'));
    } finally {
      setIsCreatingVenue(false);
    }
  };

  const getOverbookingConflict = (booking: Booking) => {
    if (booking.status === 'Cancelada') return null;

    const startA = new Date(booking.check_in);
    const endA = new Date(booking.check_out);

    const collidingBookings = bookings.filter(other => {
      if (other.id === booking.id || other.status === 'Cancelada' || other.cabin_id !== booking.cabin_id) return false;
      const startB = new Date(other.check_in);
      const endB = new Date(other.check_out);
      return startA < endB && endA > startB;
    });

    if (collidingBookings.length === 0) return null;

    const allColliding = [booking, ...collidingBookings];

    // Ordenar: Confirmadas primero, luego por confirmed_at más antiguo. Si son pendientes, por created_at más antiguo.
    allColliding.sort((x, y) => {
      const xIsConf = x.status === 'Confirmada' ? 1 : 0;
      const yIsConf = y.status === 'Confirmada' ? 1 : 0;

      if (xIsConf !== yIsConf) {
        return yIsConf - xIsConf;
      }

      if (x.status === 'Confirmada') {
        const timeX = x.confirmed_at ? new Date(x.confirmed_at).getTime() : new Date(x.created_at).getTime();
        const timeY = y.confirmed_at ? new Date(y.confirmed_at).getTime() : new Date(y.created_at).getTime();
        return timeX - timeY;
      } else {
        const timeX = new Date(x.created_at).getTime();
        const timeY = new Date(y.created_at).getTime();
        return timeX - timeY;
      }
    });

    const priorityBooking = allColliding[0];
    const isPriority = priorityBooking.id === booking.id;

    return {
      hasConflict: true,
      isPriority,
      priorityBooking,
      otherBookings: allColliding.filter(x => x.id !== booking.id)
    };
  };

  const toggleConflictNotification = async (bookingId: string, currentStatus: boolean) => {
    const nextVal = !currentStatus;
    const { error } = await supabase
      .from('bookings')
      .update({ admin_notified_conflict: nextVal })
      .eq('id', bookingId);
      
    if (error) {
      alert('Error al actualizar notificación: ' + error.message);
    } else {
      setBookings(bookings.map(b => b.id === bookingId ? { ...b, admin_notified_conflict: nextVal } : b));
    }
  };




  const initialTab = searchParams.get('tab') === 'eventos' ? 'eventos' : 'todas';
  const [activeTab, setActiveTab] = useState<'todas' | 'conflictos' | 'contabilidad' | 'eventos'>(initialTab);

  useEffect(() => {
    const tab = searchParams.get('tab');
    const id = searchParams.get('id');
    if (tab === 'eventos' || tab === 'conflictos' || tab === 'contabilidad' || tab === 'todas') {
      setActiveTab(tab as any);
    } else if (id) {
      setActiveTab('todas');
    }
  }, [searchParams]);

  const checkHasClosureConflict = (b: Booking) => {
    if (b.status === 'Cancelada') return false;
    return closures.some((c: any) => {
      // Los eventos de recinto no son cierres físicos de cabaña; son arriendos diurnos bajo excepción conversada
      if (c.reason?.toLowerCase().includes('evento exclusivo recinto')) {
        return false;
      }
      const bIn = new Date(b.check_in);
      const bOut = new Date(b.check_out);
      const cIn = new Date(c.start_date);
      const cOut = new Date(c.end_date);
      const dateOverlap = bIn <= cOut && bOut >= cIn;
      const cabinMatches = !c.cabin_id || c.cabin_id === b.cabin_id;
      return dateOverlap && cabinMatches;
    });
  };

  const checkHasOverbookingConflict = (b: Booking) => {
    if (b.status === 'Cancelada') return false;
    const startA = new Date(b.check_in);
    const endA = new Date(b.check_out);
    return bookings.some(other => {
      if (other.id === b.id || other.status === 'Cancelada' || other.cabin_id !== b.cabin_id) return false;
      const startB = new Date(other.check_in);
      const endB = new Date(other.check_out);
      return startA < endB && endA > startB;
    });
  };

  const conflictiveBookingsCount = bookings.filter(b => checkHasClosureConflict(b) || checkHasOverbookingConflict(b)).length;

  const getFilteredAndTabbedBookings = () => {
    let result = bookings;
    if (bookingIdFilter) {
      result = bookings.filter(b => b.id === bookingIdFilter);
    }
    if (activeTab === 'conflictos') {
      result = result.filter(b => checkHasClosureConflict(b) || checkHasOverbookingConflict(b));
    }
    return result;
  };

  const finalDisplayedBookings = getFilteredAndTabbedBookings();

  const selectedCabinForCreate = availableCabins.find(c => c.id === createForm.cabin_id);
  const maxTotalGuestsForCreate = selectedCabinForCreate ? (selectedCabinForCreate.capacity || 2) + (selectedCabinForCreate.max_extra_guests || 0) : 0;
  const totalGuestsRequestedForCreate = Number(createForm.adults) + Number(createForm.children);
  const isCapacityExceededForCreate = selectedCabinForCreate && totalGuestsRequestedForCreate > maxTotalGuestsForCreate;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Gestión de Reservas</h2>
          <p className="text-gray-500">Administra todas las reservaciones de Rancho Carmelitas.</p>
        </div>

      {closureConflicts.length > 0 && (
        <div className="w-full bg-red-50 border-2 border-red-200 p-6 rounded-[24px] shadow-lg animate-pulse mb-4">
          <div className="flex items-start gap-4">
            <div className="text-3xl animate-bounce">🚨</div>
            <div className="flex-1 space-y-2">
              <h3 className="text-lg font-bold text-red-800 uppercase tracking-wide">
                ALERTA CRÍTICA: Hay {closureConflicts.length} Reservas en Conflicto con Cierres Temporales
              </h3>
              <p className="text-red-700 text-sm font-semibold">
                Existen reservas activas que colisionan con periodos en los que las cabañas han sido declaradas cerradas/desactivadas. Por favor, reubica las reservas afectadas o ajusta los cierres temporales de inmediato:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-xs text-red-600 font-bold">
                {closureConflicts.map((c, idx) => (
                  <li key={idx} className="hover:text-red-950 transition-colors">
                    Huésped: <Link href={`/admin/reservas?id=${c.booking.id}`} className="underline decoration-dashed hover:decoration-solid font-extrabold text-red-700 hover:text-red-950">
                      {c.booking.guest_name}
                    </Link> en <span className="font-extrabold">{c.booking.cabin?.name}</span> para las fechas del <span className="underline">{c.booking.check_in} al {c.booking.check_out}</span> (Motivo de cierre: "{c.closure.reason}")
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => handleSyncMercadoPago(false)}
            disabled={isSyncingMP}
            className="bg-white hover:bg-sky-50 text-sky-700 border border-sky-200 px-4 py-3 rounded-[12px] font-bold text-sm shadow-xs transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            title="Consulta en vivo a la pasarela de pagos por cobros acreditados y actualiza automáticamente los abonos"
          >
            <span className={isSyncingMP ? 'animate-spin inline-block' : ''}>🔄</span>
            <span>{isSyncingMP ? 'Sincronizando...' : 'Sincronizar Pagos Online'}</span>
          </button>

          <button
            onClick={() => {
              const defaultCabin = availableCabins[0];
              setCreateBookingType('cabin');
              setCreateForm({
                guest_name: '',
                guest_email: '',
                guest_phone: '',
                cabin_id: defaultCabin?.id || '',
                check_in: '',
                check_out: '',
                adults: 1,
                children: 0,
                extra_stay_mode: 'full',
                extra_nights: '',
                extra_check_in: '',
                extra_check_out: '',
                requires_invoice: false,
                total_price: defaultCabin?.price_per_night?.toString() || '',
                discount_type: 'fixed',
                discount_value: '0',
                plataforma_id: '',
                plataforma_comision_aplicada: '0',
                admin_comision_porcentaje: defaultCommission,
                admin_notes: '',
                status: 'Pendiente',
                guest_rut: '',
                vehicle_plate: '',
                guest_nationality: '',
                guest_preferences: '',
                guest_birthdate: ''
              });
              setVenueForm({
                event_date: '',
                start_time: '10:00',
                end_time: '18:00',
                group_type: 'paseo_curso',
                group_name: '',
                organizer_name: '',
                organizer_email: '',
                organizer_phone: '',
                organizer_rut: '',
                adults_count: 15,
                children_count: 0,
                under_3_years_count: 0,
                has_bouncy_castle: false,
                admin_notes: '',
                status: 'Confirmada',
                deposit_paid: '',
                payment_method: 'Transferencia',
                payment_reference: '',
                includes_support_cabin: false,
                support_cabin_id: '',
                support_cabin_extra_fee: '0'
              });
              setAllowOverCapacity(false);
              setCreateModalOpen(true);
            }}
            className="bg-[#11d442] hover:bg-[#0fb337] text-white px-5 py-3 rounded-[12px] font-bold text-sm shadow-md transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" />
            </svg>
            Nueva Reserva Manual
          </button>
        </div>
      </div>

      {bookingIdFilter && (
        <div className="bg-blue-50 border border-blue-100 rounded-3xl p-6 flex flex-col gap-4 animate-in slide-in-from-top-3 duration-300 shadow-sm">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-blue-100 flex items-center justify-center text-blue-600 shadow-inner">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
                </svg>
              </div>
              <div>
                <p className="text-base font-bold text-blue-900">Filtro Activo por Reserva</p>
                {(() => {
                  const filteredBooking = bookings.find(b => b.id === bookingIdFilter);
                  if (filteredBooking) {
                    return (
                      <p className="text-xs text-blue-700 font-medium">
                        Mostrando a: <strong className="text-blue-950 font-extrabold">{filteredBooking.guest_name}</strong> en <strong className="text-blue-950 font-extrabold">{filteredBooking.cabin?.name || 'Cabaña'}</strong> ({new Date(filteredBooking.check_in).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })} al {new Date(filteredBooking.check_out).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })})
                      </p>
                    );
                  }
                  return <p className="text-xs text-blue-600 font-medium">Mostrando la reserva seleccionada desde el Dashboard.</p>
                })()}
              </div>
            </div>
            <button 
              onClick={clearFilter}
              className="w-full md:w-auto px-5 py-2.5 bg-white hover:bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 transition-all shadow-sm active:scale-95"
            >
              Mostrar Todas las Reservas
            </button>
          </div>

          {/* Selector interactivo de reservas en conflicto para alternar rápidamente */}
          {bookings.filter(b => checkHasClosureConflict(b) || checkHasOverbookingConflict(b)).length > 0 && (
            <div className="pt-4 border-t border-blue-100 flex flex-col sm:flex-row items-start sm:items-center gap-3">
              <span className="text-xs font-bold text-blue-800 uppercase tracking-wider whitespace-nowrap">🔄 Alternar entre conflictos:</span>
              <select
                className="w-full sm:w-auto p-2.5 border border-blue-200 rounded-xl text-xs font-semibold text-blue-900 bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                value={bookingIdFilter || ''}
                onChange={e => {
                  if (e.target.value === 'todas') {
                    clearFilter();
                  } else {
                    router.push(`/admin/reservas?id=${e.target.value}`);
                  }
                }}
              >
                <option value="todas">Mostrar Todas</option>
                {bookings
                  .filter(b => checkHasClosureConflict(b) || checkHasOverbookingConflict(b))
                  .map(b => (
                    <option key={b.id} value={b.id}>
                      {b.guest_name} - {b.cabin?.name || 'Cabaña'} ({b.check_in} al {b.check_out})
                    </option>
                  ))
                }
              </select>
            </div>
          )}
        </div>
      )}

      {/* Pestañas de Navegación del Panel de Reservas */}
      <div className="flex border-b border-gray-200 gap-6">
        <button
          onClick={() => setActiveTab('todas')}
          className={`pb-4 text-sm font-bold transition-all relative ${activeTab === 'todas' ? 'text-[#11d442]' : 'text-gray-500 hover:text-gray-800'}`}
        >
          Todas las Reservas
        </button>
        <button
          onClick={() => setActiveTab('conflictos')}
          className={`pb-4 text-sm font-bold transition-all relative flex items-center gap-2 ${activeTab === 'conflictos' ? 'text-red-600' : 'text-gray-500 hover:text-gray-800'}`}
        >
          <span>⚠️ Reservas en Conflicto</span>
          {conflictiveBookingsCount > 0 && (
            <span className="bg-red-100 text-red-700 text-[10px] px-2 py-0.5 rounded-full font-extrabold animate-pulse">
              {conflictiveBookingsCount}
            </span>
          )}
          {activeTab === 'conflictos' && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-red-600 rounded-full" />}
        </button>
        <button
          onClick={() => setActiveTab('contabilidad')}
          className={`pb-4 text-sm font-bold transition-all relative flex items-center gap-2 ${activeTab === 'contabilidad' ? 'text-blue-600' : 'text-gray-500 hover:text-gray-800'}`}
        >
          <span>📊 Reporte Financiero & SII</span>
          {activeTab === 'contabilidad' && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 rounded-full" />}
        </button>
        <button
          onClick={() => setActiveTab('eventos')}
          className={`pb-4 text-sm font-bold transition-all relative flex items-center gap-2 ${activeTab === 'eventos' ? 'text-purple-600' : 'text-gray-500 hover:text-gray-800'}`}
        >
          <span>🎉 Arriendos de Recinto (8h)</span>
          {activeTab === 'eventos' && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-purple-600 rounded-full" />}
        </button>
      </div>

      {activeTab === 'contabilidad' ? (
        <div className="space-y-6">
          {(() => {
            // Años dinámicos (sin hardcodeo): unión de años en reservas, eventos y año actual
            const currentYear = new Date().getFullYear();
            const yearSet = new Set<number>([currentYear]);
            bookings.forEach(b => {
              if (b.check_in) {
                const y = Number(String(b.check_in).slice(0, 4));
                if (!Number.isNaN(y) && y > 2000) yearSet.add(y);
              }
            });
            reportEventQuotes.forEach(eq => {
              if (eq.event_date) {
                const y = Number(String(eq.event_date).slice(0, 4));
                if (!Number.isNaN(y) && y > 2000) yearSet.add(y);
              }
            });
            const availableYears = Array.from(yearSet).sort((a, b) => b - a);

            const formatShortDate = (dateStr?: string) => {
              if (!dateStr) return '—';
              const clean = String(dateStr).slice(0, 10);
              const parts = clean.split('-');
              if (parts.length !== 3) return clean;
              return `${parts[2]}/${parts[1]}/${parts[0]}`;
            };

            const matchesPeriod = (dateStr?: string) => {
              if (!dateStr) return false;
              const date = new Date(String(dateStr).slice(0, 10) + 'T00:00:00');
              if (Number.isNaN(date.getTime())) return false;
              const matchesYear = date.getFullYear().toString() === reportYear;
              const matchesMonth = reportMonth === 'all' || (date.getMonth() + 1).toString() === reportMonth;
              return matchesYear && matchesMonth;
            };

            type UnifiedRow = {
              id: string;
              kind: 'cabana' | 'evento';
              name: string;
              unit: string;
              dateLabel: string;
              sortDate: string;
              statusLabel: string;
              href: string;
              totalPagado: number;
              isRetainedDeposit: boolean;
              isReal: boolean;
              breakdown: ReturnType<typeof calculateFinancialBreakdown>;
            };

            const realRows: UnifiedRow[] = [];
            const projectedRows: UnifiedRow[] = [];

            // 1) Procesar Cabañas (bookings)
            if (reportType === 'todos' || reportType === 'cabanas') {
              bookings.forEach(b => {
                if (!matchesPeriod(b.check_in)) return;

                const sumPayments = b.booking_payments?.reduce((sum, p) => sum + (Number(p.amount) || 0), 0) || 0;
                const totalPagado = sumPayments > 0 ? sumPayments : (Number(b.payment_amount) || 0);
                const statusLower = (b.status || '').toLowerCase();
                const isCancelled = statusLower === 'cancelada';
                const isCompleted = statusLower === 'checkout';

                // Canceladas sin abono se excluyen por completo
                if (isCancelled && totalPagado <= 0) return;

                const isRetainedDeposit = isCancelled && totalPagado > 0;
                const isReal = isRetainedDeposit || (isCompleted && totalPagado > 0);
                const baseTotalCliente = isRetainedDeposit ? totalPagado : (Number(b.total_price) || 0);

                const breakdown = calculateFinancialBreakdown({
                  totalCliente: baseTotalCliente,
                  requiresInvoice: !!b.requires_invoice,
                  platComPct: Number(b.plataforma_comision_aplicada) || 0,
                  adminComPct: Number(b.admin_comision_porcentaje) || 0,
                  discount: Number(b.discount_applied) || 0,
                });

                const row: UnifiedRow = {
                  id: `cabana-${b.id}`,
                  kind: 'cabana',
                  name: b.guest_name,
                  unit: b.cabin?.name || 'Cabaña',
                  dateLabel: `${formatShortDate(b.check_in)} → ${formatShortDate(b.check_out)}`,
                  sortDate: String(b.check_in || ''),
                  statusLabel: isRetainedDeposit ? 'Cancelada (Abono retenido)' : (b.status || 'Pendiente'),
                  href: `/admin/reservas?id=${b.id}`,
                  totalPagado,
                  isRetainedDeposit,
                  isReal,
                  breakdown,
                };

                if (isReal) realRows.push(row);
                else projectedRows.push(row);
              });
            }

            // 2) Procesar Eventos de Recinto Completo (event_quotes)
            if (reportType === 'todos' || reportType === 'eventos') {
              reportEventQuotes.forEach(eq => {
                if (!matchesPeriod(eq.event_date)) return;

                const totalPagado = Number(eq._totalPagado) || 0;
                const statusLower = (eq.status || '').toLowerCase();
                const opLower = (eq.operational_status || '').toLowerCase();
                const isCancelled = statusLower === 'cancelada' || statusLower === 'rechazada';
                const isCompleted = opLower === 'finalizado';

                // Canceladas/Rechazadas sin abono se excluyen por completo
                if (isCancelled && totalPagado <= 0) return;

                const isRetainedDeposit = isCancelled && totalPagado > 0;
                const isReal = isRetainedDeposit || (isCompleted && totalPagado > 0);
                const baseTotalCliente = isRetainedDeposit ? totalPagado : (Number(eq.total_amount) || 0);

                const breakdown = calculateFinancialBreakdown({
                  totalCliente: baseTotalCliente,
                  requiresInvoice: !!eq.requires_invoice,
                  platComPct: Number(eq.plataforma_comision_aplicada) || 0,
                  adminComPct:
                    eq.admin_comision_porcentaje !== null && eq.admin_comision_porcentaje !== undefined
                      ? Number(eq.admin_comision_porcentaje)
                      : Number(defaultCommission) || 0,
                });

                const row: UnifiedRow = {
                  id: `evento-${eq.id}`,
                  kind: 'evento',
                  name: eq.group_name || eq.organizer_name || 'Evento Recinto',
                  unit: 'Recinto Completo (8h)',
                  dateLabel: formatShortDate(eq.event_date),
                  sortDate: String(eq.event_date || ''),
                  statusLabel: isRetainedDeposit
                    ? 'Cancelado (Abono retenido)'
                    : isCompleted
                    ? 'Finalizado'
                    : (eq.status || 'Pendiente'),
                  href: `/admin/reservas?tab=eventos&id=${eq.id}`,
                  totalPagado,
                  isRetainedDeposit,
                  isReal,
                  breakdown,
                };

                if (isReal) realRows.push(row);
                else projectedRows.push(row);
              });
            }

            // Orden cronológico más reciente primero
            realRows.sort((a, b) => b.sortDate.localeCompare(a.sortDate));
            projectedRows.sort((a, b) => a.sortDate.localeCompare(b.sortDate));

            const sumTotals = (rows: UnifiedRow[]) =>
              rows.reduce(
                (acc, r) => ({
                  totalCliente: acc.totalCliente + r.breakdown.totalCliente,
                  iva: acc.iva + r.breakdown.ivaMonto,
                  comisionCanales: acc.comisionCanales + r.breakdown.comisionPlataformaMonto,
                  comisionAdmin: acc.comisionAdmin + r.breakdown.adminComisionMonto,
                  netoDueno: acc.netoDueno + r.breakdown.pagoNetoDueño,
                }),
                { totalCliente: 0, iva: 0, comisionCanales: 0, comisionAdmin: 0, netoDueno: 0 }
              );

            const realTotals = sumTotals(realRows);
            const projectedTotals = sumTotals(projectedRows);
            const projectedWithDepositCount = projectedRows.filter(r => r.totalPagado > 0).length;
            const projectedWithoutDepositCount = projectedRows.length - projectedWithDepositCount;

            const renderFinancialTable = (rows: UnifiedRow[], emptyMessage: string) => (
              <div className="bg-white rounded-[24px] border border-gray-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="bg-gray-50 border-b border-gray-100 text-[11px] font-bold text-gray-500 uppercase">
                      <tr>
                        <th className="px-5 py-4">Huésped / Grupo</th>
                        <th className="px-5 py-4">Tipo / Unidad</th>
                        <th className="px-5 py-4 hidden md:table-cell">Fecha</th>
                        <th className="px-5 py-4">Boleta / IVA</th>
                        <th className="px-5 py-4">Total Cliente</th>
                        <th className="px-5 py-4">Comisión Canales</th>
                        <th className="px-5 py-4">Comisión Admin</th>
                        <th className="px-5 py-4 text-right">Neto Dueño</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-xs text-gray-700">
                      {rows.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-6 py-10 text-center text-gray-400 italic">
                            {emptyMessage}
                          </td>
                        </tr>
                      ) : (
                        rows.map(r => (
                          <tr key={r.id} className="hover:bg-gray-50/70 transition-colors">
                            <td className="px-5 py-4">
                              <Link
                                href={r.href}
                                className="font-bold text-blue-700 hover:text-blue-900 hover:underline inline-flex items-center gap-1"
                                title="Ir al detalle de la reserva"
                              >
                                {r.name}
                                <span className="text-[10px] opacity-70">↗</span>
                              </Link>
                              <div className="text-[10px] text-gray-500 mt-0.5 md:hidden">{r.dateLabel}</div>
                              <div className="flex flex-wrap gap-1 mt-1">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                                    r.isRetainedDeposit
                                      ? 'bg-amber-100 text-amber-800'
                                      : r.isReal
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : r.totalPagado > 0
                                      ? 'bg-blue-50 text-blue-700'
                                      : 'bg-gray-100 text-gray-500'
                                  }`}
                                >
                                  {r.isRetainedDeposit
                                    ? 'Abono retenido'
                                    : r.isReal
                                    ? r.statusLabel
                                    : r.totalPagado > 0
                                    ? `Con abono (${formatMoney(r.totalPagado)})`
                                    : 'Sin abono aún'}
                                </span>
                              </div>
                            </td>
                            <td className="px-5 py-4">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold ${
                                  r.kind === 'evento'
                                    ? 'bg-purple-50 text-purple-800 border border-purple-100'
                                    : 'bg-gray-50 text-gray-700 border border-gray-100'
                                }`}
                              >
                                {r.kind === 'evento' ? '🎉' : '🏡'} {r.unit}
                              </span>
                            </td>
                            <td className="px-5 py-4 text-[11px] font-medium text-gray-700 whitespace-nowrap hidden md:table-cell">
                              {r.dateLabel}
                            </td>
                            <td className="px-5 py-4">
                              {r.breakdown.aplicaIVA ? (
                                <div className="flex flex-col gap-0.5">
                                  <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded font-bold text-[9px] uppercase w-fit">
                                    🧾 Boleta / Factura
                                  </span>
                                  <span className="text-[11px] font-bold text-blue-900">
                                    IVA: {formatMoney(r.breakdown.ivaMonto)}
                                  </span>
                                </div>
                              ) : (
                                <span className="bg-gray-100 text-gray-500 px-2 py-0.5 rounded text-[9px] uppercase">
                                  Sin IVA ($0)
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-4 font-bold text-gray-900">
                              {formatMoney(r.breakdown.totalCliente)}
                            </td>
                            <td className="px-5 py-4 text-orange-700 font-medium whitespace-nowrap">
                              -{formatMoney(r.breakdown.comisionPlataformaMonto)}{' '}
                              <span className="text-[10px] text-orange-500">({r.breakdown.platComPct}%)</span>
                            </td>
                            <td className="px-5 py-4 text-purple-700 font-medium whitespace-nowrap">
                              -{formatMoney(r.breakdown.adminComisionMonto)}{' '}
                              <span className="text-[10px] text-purple-500">({r.breakdown.adminComPct}%)</span>
                            </td>
                            <td className="px-5 py-4 text-right font-extrabold text-emerald-950">
                              {formatMoney(r.breakdown.pagoNetoDueño)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );

            return (
              <div className="space-y-6 animate-in fade-in duration-300">
                {/* Encabezado y Filtros Dinámicos */}
                <div className="bg-white p-6 rounded-[24px] border border-gray-100 shadow-sm flex flex-col lg:flex-row gap-4 items-start lg:items-center justify-between">
                  <div>
                    <h3 className="text-lg font-bold text-gray-900">Liquidación y Reportabilidad SII</h3>
                    <p className="text-xs text-gray-500">
                      Ingresos reales (Completadas/Finalizadas + abonos retenidos). Comisiones calculadas sobre el monto sin IVA ({Math.round(IVA_RATE * 100)}%).
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <select
                      className="p-2.5 border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 bg-gray-50/50"
                      value={reportType}
                      onChange={e => setReportType(e.target.value as 'todos' | 'cabanas' | 'eventos')}
                      aria-label="Filtrar por tipo"
                    >
                      <option value="todos">Todos (Cabañas + Eventos)</option>
                      <option value="cabanas">Solo Cabañas</option>
                      <option value="eventos">Solo Eventos (8h)</option>
                    </select>
                    <select
                      className="p-2.5 border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 bg-gray-50/50"
                      value={reportYear}
                      onChange={e => setReportYear(e.target.value)}
                      aria-label="Filtrar por año"
                    >
                      {availableYears.map(y => (
                        <option key={y} value={y.toString()}>Año {y}</option>
                      ))}
                    </select>
                    <select
                      className="p-2.5 border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 bg-gray-50/50"
                      value={reportMonth}
                      onChange={e => setReportMonth(e.target.value)}
                      aria-label="Filtrar por mes"
                    >
                      <option value="all">Todos los meses</option>
                      <option value="1">Enero</option>
                      <option value="2">Febrero</option>
                      <option value="3">Marzo</option>
                      <option value="4">Abril</option>
                      <option value="5">Mayo</option>
                      <option value="6">Junio</option>
                      <option value="7">Julio</option>
                      <option value="8">Agosto</option>
                      <option value="9">Septiembre</option>
                      <option value="10">Octubre</option>
                      <option value="11">Noviembre</option>
                      <option value="12">Diciembre</option>
                    </select>
                  </div>
                </div>

                {/* Panel de KPIs (Solo Ingresos Reales) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                  <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm text-center">
                    <p className="text-[10px] uppercase font-bold text-gray-400 font-sans">Total Cliente (Real)</p>
                    <p className="text-2xl font-extrabold text-gray-900 mt-1">{formatMoney(realTotals.totalCliente)}</p>
                    <span className="text-[9px] text-gray-400 font-medium">
                      {realRows.length} arriendo(s) finalizado(s) / retenido(s)
                    </span>
                  </div>
                  <div className="bg-blue-50/50 p-5 rounded-2xl border border-blue-100/50 text-center">
                    <p className="text-[10px] uppercase font-bold text-blue-700">IVA SII ({Math.round(IVA_RATE * 100)}%)</p>
                    <p className="text-2xl font-extrabold text-blue-900 mt-1">{formatMoney(realTotals.iva)}</p>
                    <span className="text-[9px] text-blue-500 font-medium">Extraído del total c/boleta</span>
                  </div>
                  <div className="bg-orange-50/50 p-5 rounded-2xl border border-orange-100/50 text-center">
                    <p className="text-[10px] uppercase font-bold text-orange-700">Comisión Canales</p>
                    <p className="text-2xl font-extrabold text-orange-950 mt-1">{formatMoney(realTotals.comisionCanales)}</p>
                    <span className="text-[9px] text-orange-500 font-medium">Calculada s/monto sin IVA</span>
                  </div>
                  <div className="bg-purple-50/50 p-5 rounded-2xl border border-purple-100/50 text-center">
                    <p className="text-[10px] uppercase font-bold text-purple-700">Comisión Admin</p>
                    <p className="text-2xl font-extrabold text-purple-900 mt-1">{formatMoney(realTotals.comisionAdmin)}</p>
                    <span className="text-[9px] text-purple-500 font-medium">Calculada s/monto sin IVA</span>
                  </div>
                  <div className="bg-emerald-50/60 p-5 rounded-2xl border border-emerald-100/60 text-center shadow-inner">
                    <p className="text-[10px] uppercase font-bold text-emerald-800">Neto Dueño</p>
                    <p className="text-2xl font-extrabold text-emerald-950 mt-1">{formatMoney(realTotals.netoDueno)}</p>
                    <span className="text-[9px] text-emerald-600 font-bold">Total − IVA − Canales − Admin</span>
                  </div>
                </div>

                {/* Tabla de Ingresos Reales */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-gray-800 flex items-center gap-2">
                      <span>✅ Detalle de Ingresos Reales</span>
                      <span className="bg-emerald-100 text-emerald-800 text-[10px] px-2 py-0.5 rounded-full font-extrabold">
                        {realRows.length}
                      </span>
                    </h4>
                  </div>
                  {renderFinancialTable(
                    realRows,
                    'No hay arriendos completados/finalizados ni abonos retenidos para el periodo seleccionado.'
                  )}
                </div>

                {/* Tarjeta + Sección aparte de Ingresos Proyectados */}
                <div className="bg-amber-50/40 rounded-[24px] border border-amber-200/70 p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-bold text-amber-900 flex items-center gap-2">
                        <span>⏳ Ingresos Proyectados (No sumados en KPIs reales)</span>
                        <span className="bg-amber-100 text-amber-800 text-[10px] px-2 py-0.5 rounded-full font-extrabold">
                          {projectedRows.length}
                        </span>
                      </h4>
                      <p className="text-[11px] text-amber-800/80 mt-0.5">
                        {projectedWithDepositCount} con abono registrado · {projectedWithoutDepositCount} sin abono aún. Se materializan al pasar a Completada (Check-Out) / Finalizado.
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <p className="text-[9px] uppercase font-bold text-amber-700">Total Proyectado</p>
                        <p className="text-xl font-extrabold text-amber-950">{formatMoney(projectedTotals.totalCliente)}</p>
                        <p className="text-[10px] text-amber-700">Neto est. dueño: {formatMoney(projectedTotals.netoDueno)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowProjectedDetails(prev => !prev)}
                        className="px-3 py-1.5 rounded-xl bg-white border border-amber-200 text-amber-800 text-xs font-bold hover:bg-amber-100/60 transition-colors cursor-pointer"
                      >
                        {showProjectedDetails ? 'Ocultar' : 'Ver detalle'}
                      </button>
                    </div>
                  </div>
                  {showProjectedDetails &&
                    renderFinancialTable(
                      projectedRows,
                      'No hay arriendos proyectados pendientes de finalización en el periodo seleccionado.'
                    )}
                </div>
              </div>
            );
          })()}
        </div>
      ) : activeTab === 'eventos' ? (
        <AdminEventQuotes highlightId={searchParams.get('tab') === 'eventos' ? (searchParams.get('id') || undefined) : undefined} />
      ) : (
        <div className="bg-white rounded-[24px] border border-gray-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase">Huésped</th>
                  <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase">Cabaña</th>
                  <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase">Fechas</th>
                  <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase">Total</th>
                  <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase">Estado</th>
                  <th className="px-6 py-4 text-xs font-bold text-gray-500 uppercase">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {finalDisplayedBookings.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-gray-400">
                      No se encontraron reservas registradas.
                    </td>
                  </tr>
                ) : (
                  finalDisplayedBookings.map((booking) => {
                    const hoursElapsed = Math.floor((new Date().getTime() - new Date(booking.created_at).getTime()) / (1000 * 60 * 60));
                    const isExpired = booking.status === 'Pendiente' && hoursElapsed >= 24;
                    const conflict = getOverbookingConflict(booking);

                    return (
                      <tr key={booking.id} className="hover:bg-gray-55 transition-all">
                        <td className="px-6 py-4">
                          <div className="flex flex-col gap-1">
                            <p className="font-bold text-gray-900 flex items-center gap-1.5 flex-wrap">
                              {booking.guest_name}
                              {isExpired && (
                                <>
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[9px] font-bold bg-red-100 text-red-700 border border-red-200 animate-pulse">
                                    ⏰ Expirada (+{hoursElapsed}h)
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleStatusChange(booking, 'Cancelada')}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-red-650 hover:bg-red-700 text-white border border-red-700 shadow-sm transition-all active:scale-95 cursor-pointer ml-1.5"
                                    title="Expirar y liberar fechas"
                                  >
                                    ⏳ Expirar y Liberar
                                  </button>
                                </>
                              )}
                            </p>
                            <p className="text-xs text-gray-500">{booking.guest_email}</p>
                            {booking.guest_phone ? (
                              <div className="mt-1 flex items-center gap-1.5">
                                <span className="text-xs" title="Número de Contacto">📞</span>
                                <span className="text-xs font-extrabold text-blue-900 bg-blue-50 border border-blue-150 px-2 py-0.5 rounded-lg font-mono tracking-wide shadow-sm">
                                  {booking.guest_phone}
                                </span>
                              </div>
                            ) : (
                              <p className="text-xs text-gray-400 font-medium italic mt-1">Sin teléfono</p>
                            )}

                            {/* Ficha de Registro de Huésped y Vehículo (Stitch UI Premium) */}
                            {(booking.guest_rut || booking.vehicle_plate || booking.guest_nationality || booking.guest_birthdate || booking.guest_preferences) && (
                              <div className="mt-2.5 p-3 rounded-2xl bg-gray-50/70 border border-gray-150 text-[11px] space-y-1.5 leading-relaxed text-gray-700 max-w-[280px]">
                                <p className="font-bold text-[9px] uppercase tracking-wider text-gray-400 mb-1 flex items-center gap-1">
                                  🪪 Ficha de Check-in
                                </p>
                                {booking.guest_rut && (
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs" title="RUT / Pasaporte">🪪</span>
                                    <span className="font-semibold text-gray-900">{booking.guest_rut}</span>
                                  </div>
                                )}
                                {booking.vehicle_plate && (
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs" title="Patente / Matrícula">🚗</span>
                                    <span className="font-semibold text-gray-800 uppercase bg-yellow-150/40 border border-yellow-250 px-1.5 py-0.2 rounded font-mono text-[10px]">{booking.vehicle_plate}</span>
                                  </div>
                                )}
                                {booking.guest_nationality && (
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs" title="Nacionalidad / Origen">🌎</span>
                                    <span>{booking.guest_nationality}</span>
                                  </div>
                                )}
                                {booking.guest_birthdate && (
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs" title="Fecha de Nacimiento">🎂</span>
                                    <span>{new Date(booking.guest_birthdate + 'T00:00:00').toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' })}</span>
                                  </div>
                                )}
                                {booking.guest_preferences && (
                                  <div className="mt-1 pt-1.5 border-t border-gray-200/60 text-gray-500 italic text-[10.5px]">
                                    <span className="font-semibold not-italic text-gray-700 text-[9px] uppercase tracking-wide block mb-0.5">✨ Preferencias y Obs:</span>
                                    "{booking.guest_preferences}"
                                  </div>
                                )}
                              </div>
                            )}
                            
                            {/* Banner de Conflicto de Overbooking */}
                            {conflict && !conflict.isPriority && (
                              booking.admin_notified_conflict ? (
                                <div className="mt-2.5 p-3 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-100 text-[11px] flex flex-col gap-1 shadow-sm leading-tight max-w-[280px]">
                                  <p className="font-bold flex items-center gap-1">
                                    ✓ Huésped Notificado
                                  </p>
                                  <p className="text-gray-500 text-[10px]">
                                    A la espera de confirmación de cambio de fecha/cabaña.
                                  </p>
                                  <button 
                                    type="button" 
                                    onClick={() => toggleConflictNotification(booking.id, true)} 
                                    className="text-left text-[9px] underline text-emerald-700 font-bold hover:text-emerald-950 mt-1 cursor-pointer self-start"
                                  >
                                    Desmarcar / Revertir
                                  </button>
                                </div>
                              ) : (
                                <div className="mt-2.5 p-3 rounded-xl bg-red-50 text-red-800 border border-red-100 text-[11px] flex flex-col gap-1.5 shadow-sm leading-tight max-w-[280px]">
                                  <p className="font-bold flex items-center gap-1 text-red-900 uppercase tracking-wider text-[9px]">
                                    ⚠️ Overbooking
                                  </p>
                                  <p className="text-gray-600 text-[10px]">
                                    Colisiona con la reserva prioritaria de <strong className="text-gray-900">{conflict.priorityBooking.guest_name}</strong>.
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => toggleConflictNotification(booking.id, false)}
                                    className="mt-0.5 bg-white hover:bg-red-100 text-red-950 border border-red-200 px-2 py-1 rounded-lg text-[9px] font-bold flex items-center gap-1 self-start transition-colors active:scale-95 shadow-sm cursor-pointer"
                                  >
                                    📢 Marcar: Ya le avisé
                                  </button>
                                </div>
                              )
                            )}
                          </div>
                        </td>

                      {/* Lógica condicional si estamos editando esta fila */}
                      {editingBooking?.id === booking.id ? (
                        <td colSpan={2} className="px-6 py-5 bg-blue-50/50 rounded-xl my-2">
                          <div className="flex flex-col gap-4">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                              <div>
                                <label className="block text-[10px] uppercase font-bold text-blue-700 mb-1">Cabaña</label>
                                <select 
                                  className="p-2.5 border border-gray-200 rounded-xl text-sm w-full bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                                  value={editForm.cabin_id}
                                  onChange={e => handleEditFormChange({ cabin_id: e.target.value })}
                                >
                                  {availableCabins.map(c => (
                                    <option key={c.id} value={c.id}>{c.name}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-[10px] uppercase font-bold text-blue-700 mb-1">Fechas Estadía</label>
                                <div className="flex gap-2">
                                  <input 
                                    type="text" 
                                    readOnly
                                    placeholder="Clic en calendario..."
                                    className="p-2 border border-gray-200 rounded-xl text-sm w-full bg-gray-50 font-semibold text-gray-800 cursor-default shadow-inner text-center"
                                    value={editForm.check_in}
                                  />
                                  <span className="text-gray-400 self-center">-</span>
                                  <input 
                                    type="text" 
                                    readOnly
                                    placeholder="Clic en calendario..."
                                    className="p-2 border border-gray-200 rounded-xl text-sm w-full bg-gray-50 font-semibold text-gray-800 cursor-default shadow-inner text-center"
                                    value={editForm.check_out}
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="block text-[10px] uppercase font-bold text-blue-700 mb-1">Precio Base Estadía ($)</label>
                                <input 
                                  type="number" 
                                  className="p-2 border border-gray-205 rounded-xl text-sm w-full bg-white shadow-sm"
                                  value={editForm.precio_base}
                                  onChange={e => setEditForm({...editForm, precio_base: e.target.value})}
                                  min="0"
                                />
                              </div>
                            </div>

                            {/* Control de Huéspedes en Edición */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div>
                                <label className="block text-[10px] uppercase font-bold text-blue-700 mb-1">Adultos *</label>
                                <input 
                                  type="number" 
                                  min="1"
                                  className="p-2 border border-gray-200 rounded-xl text-sm w-full bg-white shadow-sm"
                                  value={editForm.adults}
                                  onChange={e => handleEditFormChange({ adults: Number(e.target.value) })}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] uppercase font-bold text-blue-700 mb-1">Niños</label>
                                <input 
                                  type="number" 
                                  min="0"
                                  className="p-2 border border-gray-200 rounded-xl text-sm w-full bg-white shadow-sm"
                                  value={editForm.children}
                                  onChange={e => handleEditFormChange({ children: Number(e.target.value) })}
                                />
                              </div>
                            </div>

                            {/* Panel de Gestión y Explicación de Huéspedes Adicionales (Edición) */}
                            {(() => {
                              const selectedCabin = availableCabins.find(c => c.id === editForm.cabin_id);
                              const isPartial = editForm.extra_stay_mode === 'partial';
                              const customNights = isPartial ? (Number(editForm.extra_nights) || 0) : undefined;
                              const details = getExtraGuestDetails(
                                selectedCabin,
                                editForm.check_in,
                                editForm.check_out,
                                Number(editForm.adults) || 1,
                                Number(editForm.children) || 0,
                                customNights,
                                isPartial ? editForm.extra_check_in : undefined,
                                isPartial ? editForm.extra_check_out : undefined
                              );
                              if (!selectedCabin || !details) return null;

                              const isCapacityExceeded = (Number(editForm.adults) + Number(editForm.children)) > ((selectedCabin.capacity || 2) + (selectedCabin.max_extra_guests || 0));

                              return (
                                <div className="bg-gradient-to-br from-indigo-50/60 to-blue-50/40 p-4 rounded-2xl border border-blue-200/70 shadow-sm space-y-3.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-200/60 pb-2">
                                    <h4 className="text-xs font-bold text-blue-900 uppercase tracking-wider flex items-center gap-1.5">
                                      👥 Gestión de Huéspedes Adicionales & Explicación de Tarifa
                                    </h4>
                                    <span className="text-[11px] font-semibold text-blue-700 bg-blue-100/80 px-2.5 py-0.5 rounded-full border border-blue-200">
                                      Capacidad Base: {details.capacity} pers. | Total: {details.totalGuests} pers.
                                    </span>
                                  </div>

                                  {isCapacityExceeded && (
                                    <div className="bg-red-50 border border-red-200 rounded-xl p-3">
                                      <p className="text-xs font-bold text-red-700 flex items-center gap-1 leading-tight">
                                        ❌ Capacidad máxima excedida ({selectedCabin.name} admite hasta {(selectedCabin.capacity || 2) + (selectedCabin.max_extra_guests || 0)} personas en total). Ajusta los huéspedes antes de guardar.
                                      </p>
                                    </div>
                                  )}

                                  {details.extraGuests > 0 ? (
                                    <div className="space-y-3">
                                      <div className="bg-white p-3 rounded-xl border border-blue-150 shadow-sm space-y-2">
                                        <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wide">
                                          ¿Cómo se hospeda el huésped adicional ({details.extraGuests} pers.)?
                                        </label>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                          <button
                                            type="button"
                                            onClick={() => handleEditFormChange({ extra_stay_mode: 'full' })}
                                            className={`px-3 py-2 text-xs font-bold rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                                              editForm.extra_stay_mode === 'full'
                                                ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                                            }`}
                                          >
                                            <span>🗓️ Estadía Completa</span>
                                            <span className="text-[10px] opacity-80">({details.nights} noches)</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleEditFormChange({ 
                                              extra_stay_mode: 'partial',
                                              extra_check_in: editForm.extra_check_in || editForm.check_in,
                                              extra_check_out: editForm.extra_check_out || editForm.check_out
                                            })}
                                            className={`px-3 py-2 text-xs font-bold rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                                              editForm.extra_stay_mode === 'partial'
                                                ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                                            }`}
                                          >
                                            <span>🌙 Días Posteriores / Noches Parciales</span>
                                            <span className="text-[10px] opacity-80">(Elegir fechas)</span>
                                          </button>
                                        </div>

                                        {editForm.extra_stay_mode === 'partial' && (
                                          <div className="pt-2.5 border-t border-gray-150 space-y-2.5">
                                            <div className="flex flex-wrap items-center justify-between gap-1">
                                              <span className="text-[11px] font-bold text-gray-700 uppercase tracking-wide">
                                                🗓️ Fechas de permanencia del huésped adicional:
                                              </span>
                                              <span className="text-[11px] font-extrabold text-blue-700 bg-blue-100/70 px-2.5 py-0.5 rounded-full border border-blue-200">
                                                {details.effectiveExtraNights} noche(s) calculada(s)
                                              </span>
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                              <div>
                                                <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">
                                                  Llegada Adicional *
                                                </label>
                                                <input
                                                  type="date"
                                                  min={editForm.check_in}
                                                  max={editForm.check_out}
                                                  value={editForm.extra_check_in || editForm.check_in}
                                                  onChange={e => handleEditFormChange({ extra_check_in: e.target.value })}
                                                  className="w-full p-2 border border-blue-300 rounded-xl text-xs font-semibold bg-white shadow-sm focus:ring-2 focus:ring-blue-400 focus:outline-none"
                                                />
                                              </div>
                                              <div>
                                                <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">
                                                  Salida Adicional *
                                                </label>
                                                <input
                                                  type="date"
                                                  min={editForm.extra_check_in || editForm.check_in}
                                                  max={editForm.check_out}
                                                  value={editForm.extra_check_out || editForm.check_out}
                                                  onChange={e => handleEditFormChange({ extra_check_out: e.target.value })}
                                                  className="w-full p-2 border border-blue-300 rounded-xl text-xs font-semibold bg-white shadow-sm focus:ring-2 focus:ring-blue-400 focus:outline-none"
                                                />
                                              </div>
                                            </div>
                                            <p className="text-[10.5px] text-gray-500 italic">
                                              * El pasajero adicional pernocta del {editForm.extra_check_in || editForm.check_in} al {editForm.extra_check_out || editForm.check_out} ({details.effectiveExtraNights} noches de estadía).
                                            </p>
                                          </div>
                                        )}
                                      </div>

                                      {/* Cuadro Explicativo para el Recepcionista */}
                                      <div className="bg-white/90 p-3.5 rounded-xl border border-blue-200 text-xs space-y-2">
                                        <p className="font-bold text-blue-900 text-[11px] uppercase tracking-wide flex items-center gap-1">
                                          💬 Guía Explicativa para el Cliente / Recepcionista:
                                        </p>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-gray-600 text-[11.5px] leading-relaxed">
                                          <div className="space-y-1">
                                            <div>• Cabaña base: <strong className="text-gray-900">{formatMoney(details.pricePerNight)}/noche</strong> para hasta <strong className="text-gray-900">{details.capacity} huéspedes</strong>.</div>
                                            <div>• Valor base por persona: <strong className="text-gray-900">{formatMoney(details.pricePerPerson)}/noche</strong>.</div>
                                            <div>• Recargo cabaña ({details.surchargePercentage}%): <strong className="text-gray-900">{formatMoney(details.calculatedSurcharge)}</strong>.</div>
                                          </div>
                                          <div className="space-y-1">
                                            <div>
                                              • Tarifa adicional aplicada:{' '}
                                              <strong className="text-blue-900">{formatMoney(details.surchargePerExtraPerson)} / pers / noche</strong>
                                              {details.isMinFloorApplied && (
                                                <span className="ml-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                                  ★ Piso mínimo $10.000 aplicado
                                                </span>
                                              )}
                                            </div>
                                            <div>
                                              • Noches aplicadas al adicional:{' '}
                                              <strong className="text-gray-900">{details.effectiveExtraNights} noche(s)</strong>{' '}
                                              <span className="text-[10.5px] text-gray-500">
                                                ({editForm.extra_stay_mode === 'partial' 
                                                  ? `Desde ${editForm.extra_check_in || editForm.check_in} hasta ${editForm.extra_check_out || editForm.check_out}` 
                                                  : 'Estadía completa'})
                                              </span>
                                            </div>
                                            <div className="font-semibold text-blue-800">
                                              • Subtotal Adicionales: {details.extraGuests} pers. × {formatMoney(details.surchargePerExtraPerson)} × {details.effectiveExtraNights} noches ={' '}
                                              <span className="font-bold underline">{formatMoney(details.totalExtraCost)}</span>
                                            </div>
                                          </div>
                                        </div>

                                        <div className="mt-2 pt-2 border-t border-blue-150 flex flex-wrap items-center justify-between gap-2">
                                          <div className="text-xs">
                                            <span className="text-gray-500">Tarifa Sugerida Oficial: </span>
                                            <span className="font-extrabold text-blue-900 text-sm">{formatMoney(details.totalSuggested)}</span>{' '}
                                            <span className="text-[10px] text-gray-400">
                                              (Cabaña: {formatMoney(details.totalBaseCabinCost)} + Adicionales: {formatMoney(details.totalExtraCost)})
                                            </span>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => setEditForm(prev => ({ ...prev, precio_base: details.totalSuggested.toString() }))}
                                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-sm transition-all active:scale-95 flex items-center gap-1 cursor-pointer"
                                          >
                                            ✨ Aplicar Tarifa Sugerida ({formatMoney(details.totalSuggested)}) al Precio Base
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="p-3 bg-white/70 rounded-xl border border-blue-100 text-xs text-gray-600 flex items-center justify-between">
                                      <div className="flex items-center gap-2">
                                        <span>✅</span>
                                        <span>
                                          Ocupación estándar dentro de la capacidad base ({details.totalGuests} de {details.capacity} personas). No aplica cobro adicional.
                                        </span>
                                      </div>
                                      <span className="text-[11px] text-gray-400">
                                        Costo sugerido: {formatMoney(details.totalSuggested)}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}

                            {/* Ficha de Registro de Huésped (Edición Check-in) */}
                            <div className="bg-white p-4 rounded-2xl border border-blue-100 shadow-sm space-y-3">
                              <h4 className="text-xs font-bold text-blue-900 uppercase tracking-wider flex items-center gap-1.5">
                                🪪 Ficha de Registro de Huésped (Check-in)
                              </h4>
                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                                <div>
                                  <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">RUT o Pasaporte *</label>
                                  <input
                                    type="text"
                                    placeholder="Ej: 12.345.678-9"
                                    className="p-2 border border-gray-250 rounded-xl text-xs w-full bg-white shadow-sm font-semibold focus:ring-1 focus:ring-blue-400 focus:outline-none"
                                    value={editForm.guest_rut}
                                    onChange={e => setEditForm({...editForm, guest_rut: formatRut(e.target.value)})}
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">Patente del Vehículo</label>
                                  <input
                                    type="text"
                                    placeholder="Ej: ABCD12"
                                    className="p-2 border border-gray-250 rounded-xl text-xs w-full bg-white shadow-sm font-semibold uppercase focus:ring-1 focus:ring-blue-400 focus:outline-none"
                                    value={editForm.vehicle_plate}
                                    onChange={e => setEditForm({...editForm, vehicle_plate: e.target.value})}
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">Nacionalidad / Ciudad</label>
                                  <input
                                    type="text"
                                    placeholder="Ej: Chilena / Santiago"
                                    className="p-2 border border-gray-250 rounded-xl text-xs w-full bg-white shadow-sm focus:ring-1 focus:ring-blue-400 focus:outline-none"
                                    value={editForm.guest_nationality}
                                    onChange={e => setEditForm({...editForm, guest_nationality: e.target.value})}
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">Fecha de Nacimiento</label>
                                  <input
                                    type="date"
                                    className="p-2 border border-gray-250 rounded-xl text-xs w-full bg-white shadow-sm focus:ring-1 focus:ring-blue-400 focus:outline-none"
                                    value={editForm.guest_birthdate}
                                    onChange={e => setEditForm({...editForm, guest_birthdate: e.target.value})}
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">Preferencias u Observaciones</label>
                                <textarea
                                  placeholder="Ej: Prefiere sábanas extra, vegetariano, etc."
                                  className="p-2 border border-gray-250 rounded-xl text-xs w-full bg-white shadow-sm focus:ring-1 focus:ring-blue-400 focus:outline-none min-h-[45px]"
                                  value={editForm.guest_preferences}
                                  onChange={e => setEditForm({...editForm, guest_preferences: e.target.value})}
                                />
                              </div>
                            </div>

                            {/* Calendario Interactivo de Ocupación para Edición */}
                            <div className="space-y-1">
                              <label className="block text-[10px] uppercase font-bold text-blue-700 mb-1">Calendario de Disponibilidad (Haz clic para seleccionar fechas) *</label>
                              {loadingCabinOcupancy ? (
                                <div className="flex items-center justify-center p-8 bg-white rounded-2xl border border-gray-250 shadow-sm">
                                  <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-[#11d442]"></div>
                                  <span className="ml-2 text-xs text-gray-500 font-semibold">Cargando ocupación de cabaña...</span>
                                </div>
                              ) : (
                                renderCalendarEditAdmin()
                              )}
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-blue-100">
                              <div>
                                <label className="block text-[10px] uppercase font-bold text-blue-700 mb-1">Descuento</label>
                                <div className="flex gap-2">
                                  <div className="flex bg-white rounded-xl border border-gray-200 p-0.5 shadow-sm">
                                    <button 
                                      type="button"
                                      className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors ${editForm.discount_type === 'percentage' ? 'bg-blue-100 text-blue-700' : 'text-gray-500 hover:bg-gray-50'}`}
                                      onClick={() => setEditForm({...editForm, discount_type: 'percentage', discount_value: ''})}
                                    >%</button>
                                    <button 
                                      type="button"
                                      className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors ${editForm.discount_type === 'fixed' ? 'bg-blue-100 text-blue-700' : 'text-gray-500 hover:bg-gray-50'}`}
                                      onClick={() => setEditForm({...editForm, discount_type: 'fixed', discount_value: ''})}
                                    >$</button>
                                  </div>
                                  <input 
                                    type="number"
                                    className="p-2 border border-gray-200 rounded-xl text-sm w-full bg-white shadow-sm"
                                    value={editForm.discount_value === 0 || editForm.discount_value === '' ? '' : editForm.discount_value}
                                    placeholder="0"
                                    min="0"
                                    onChange={e => setEditForm({...editForm, discount_value: e.target.value === '' ? '' : e.target.value})}
                                  />
                                </div>
                              </div>
                              
                              <div>
                                <label className="block text-[10px] uppercase font-bold text-blue-700 mb-1">Plataforma Origen</label>
                                <select
                                  className="p-2.5 border border-gray-200 rounded-xl text-sm w-full bg-white shadow-sm focus:outline-none"
                                  value={editForm.plataforma_id}
                                  onChange={e => {
                                    const platId = e.target.value;
                                    const plat = plataformas.find(p => p.id === platId);
                                    setEditForm({
                                      ...editForm,
                                      plataforma_id: platId,
                                      plataforma_comision_aplicada: plat ? plat.comision_porcentaje : 0
                                    });
                                  }}
                                >
                                  <option value="">Sin Plataforma (Directo)</option>
                                  {plataformas.map(p => (
                                    <option key={p.id} value={p.id}>{p.nombre}</option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="block text-[10px] uppercase font-bold text-blue-700 mb-1">Comisión Plataforma (%)</label>
                                <input
                                  type="number"
                                  step="0.01"
                                  className="p-2 border border-gray-200 rounded-xl text-sm w-full bg-white shadow-sm"
                                  value={editForm.plataforma_comision_aplicada ?? ''}
                                  onChange={e => setEditForm({...editForm, plataforma_comision_aplicada: e.target.value === '' ? '' : e.target.value})}
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                              <div>
                                <label className="block text-[10px] uppercase font-bold text-blue-700 mb-1">Comisión Administración Interna (%)</label>
                                <input
                                  type="number"
                                  step="0.01"
                                  className="p-2 border border-gray-200 rounded-xl text-sm w-full bg-white shadow-sm"
                                  value={editForm.admin_comision_porcentaje ?? ''}
                                  onChange={e => setEditForm({...editForm, admin_comision_porcentaje: e.target.value === '' ? '' : e.target.value})}
                                />
                              </div>
                              <div className="md:col-span-2">
                                <label className="block text-[10px] uppercase font-bold text-blue-700 mb-1">Notas Administrativas</label>
                                <input 
                                  type="text"
                                  className="p-2 border border-gray-200 rounded-xl text-sm w-full bg-white shadow-sm"
                                  placeholder="Ej: Descuento por promoción de invierno..."
                                  value={editForm.admin_notes ?? ''}
                                  onChange={e => setEditForm({...editForm, admin_notes: e.target.value})}
                                />
                              </div>
                            </div>

                            <div className="flex items-center gap-3 bg-white p-3 rounded-xl border border-blue-100 shadow-sm">
                              <input 
                                type="checkbox"
                                id={`edit-invoice-${booking.id}`}
                                className="w-4 h-4 text-blue-600 focus:ring-blue-500 rounded border-gray-300"
                                checked={editForm.requires_invoice}
                                onChange={e => setEditForm({...editForm, requires_invoice: e.target.checked})}
                              />
                              <label htmlFor={`edit-invoice-${booking.id}`} className="text-xs font-bold text-blue-900 cursor-pointer">
                                Requiere Boleta / Factura (Suma 19% de IVA para cálculo del Precio Bruto)
                              </label>
                            </div>

                            {/* Previsualización del Desglose de Liquidación */}
                            {(() => {
                              const precioBaseOriginal = Number(editForm.precio_base) || 0;
                              const discVal = Number(editForm.discount_value) || 0;
                              let discAmt = 0;
                              if (discVal > 0) {
                                discAmt = editForm.discount_type === 'percentage' 
                                  ? precioBaseOriginal * (discVal / 100) 
                                  : discVal;
                              }
                              const precioBaseNeto = Math.max(0, precioBaseOriginal - discAmt);
                              
                              const platComPct = Number(editForm.plataforma_comision_aplicada) || 0;
                              const adminComPct = Number(editForm.admin_comision_porcentaje) || 0;
                              const tienePlataforma = !!editForm.plataforma_id;
                              const aplicaIVA = !!editForm.requires_invoice;

                              const { totalCliente: totalClienteCalculado } = calculateForwardTotal({
                                precioBaseNeto,
                                requiresInvoice: aplicaIVA,
                                platComPct,
                              });
                              const previewBreakdown = calculateFinancialBreakdown({
                                totalCliente: totalClienteCalculado,
                                requiresInvoice: aplicaIVA,
                                platComPct,
                                adminComPct,
                                discount: discAmt,
                              });
                              const comisionPlataformaMonto = previewBreakdown.comisionPlataformaMonto;
                              const ivaMonto = previewBreakdown.ivaMonto;
                              const totalCliente = previewBreakdown.totalCliente;
                              const adminComisionMonto = previewBreakdown.adminComisionMonto;
                              const pagoNetoDueño = previewBreakdown.pagoNetoDueño;

                              return (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm text-xs space-y-1.5">
                                    <h4 className="text-[10px] uppercase font-bold text-gray-500 mb-1">Resumen Estadía (Huésped)</h4>
                                    <div className="flex justify-between text-gray-600">
                                      <span>Precio Base Estadía:</span>
                                      <span>{formatMoney(precioBaseOriginal)}</span>
                                    </div>
                                    {discAmt > 0 && (
                                      <div className="flex justify-between text-green-600 font-medium">
                                        <span>Descuento aplicado:</span>
                                        <span>-{formatMoney(discAmt)}</span>
                                      </div>
                                    )}
                                    {discAmt > 0 && (
                                      <div className="flex justify-between text-gray-500 text-[11px]">
                                        <span>Precio Base Neto:</span>
                                        <span>{formatMoney(precioBaseNeto)}</span>
                                      </div>
                                    )}
                                    {tienePlataforma && (
                                      <div className="flex justify-between text-gray-600">
                                        <span>Comisión Plataforma ({platComPct}%):</span>
                                        <span>+{formatMoney(comisionPlataformaMonto)}</span>
                                      </div>
                                    )}
                                    {aplicaIVA && (
                                      <div className="flex justify-between text-gray-600">
                                        <span>IVA (19%):</span>
                                        <span>+{formatMoney(ivaMonto)}</span>
                                      </div>
                                    )}
                                    <div className="flex justify-between font-bold text-gray-900 pt-1.5 border-t border-gray-150">
                                      <span>Total a Pagar (Post-IVA):</span>
                                      <span>{formatMoney(totalCliente)}</span>
                                    </div>
                                    {aplicaIVA && (
                                      <div className="flex justify-between text-gray-400 text-[10px] pt-1">
                                        <span>Precio Neto (Sin IVA):</span>
                                        <span>{formatMoney(previewBreakdown.baseSinIva)}</span>
                                      </div>
                                    )}
                                  </div>

                                  <div className="bg-emerald-50/50 p-4 rounded-xl border border-emerald-100 shadow-sm text-xs space-y-1.5">
                                    <h4 className="text-[10px] uppercase font-bold text-emerald-800 mb-1 flex items-center gap-1">
                                      🛡️ Ficha de Liquidación <span className="bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase">Uso Interno</span>
                                    </h4>
                                    {aplicaIVA && (
                                      <div className="flex justify-between text-blue-700">
                                        <span>IVA SII ({Math.round(IVA_RATE * 100)}%):</span>
                                        <span>-{formatMoney(ivaMonto)}</span>
                                      </div>
                                    )}
                                    {(tienePlataforma || platComPct > 0) && (
                                      <div className="flex justify-between text-emerald-750">
                                        <span>Comisión Plataforma ({platComPct}% s/Sin IVA):</span>
                                        <span>-{formatMoney(comisionPlataformaMonto)}</span>
                                      </div>
                                    )}
                                    <div className="flex justify-between text-emerald-800 font-bold pt-1.5 border-t border-emerald-100">
                                      <span>Comisión Administración ({adminComPct}% s/Sin IVA):</span>
                                      <span>-{formatMoney(adminComisionMonto)}</span>
                                    </div>
                                    <div className="flex justify-between text-emerald-950 font-extrabold text-sm pt-1 mt-1 border-t border-dashed border-emerald-200">
                                      <span>Pago Neto Estimado al Dueño:</span>
                                      <span>{formatMoney(pagoNetoDueño)}</span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        </td>
                      ) : (
                        <>
                          <td className="px-6 py-4">
                            <p className="text-sm font-semibold text-gray-800">{booking.cabin?.name || 'Cabaña Desconocida'}</p>
                            {booking.plataforma ? (
                              <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-100">
                                🔌 {booking.plataforma.nombre}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-50 text-gray-500 border border-gray-150">
                                👤 Directo
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-4 text-sm text-gray-600">
                            {new Date(booking.check_in).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })} al {new Date(booking.check_out).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })}
                          </td>
                        </>
                      )}

                      <td className="px-6 py-4">
                        {(() => {
                          const breakdown = getBookingBreakdown(booking);
                          let totalAbonado = booking.booking_payments?.reduce((sum, p) => sum + p.amount, 0) || 0;
                          if (totalAbonado === 0 && booking.payment_amount) {
                            totalAbonado = booking.payment_amount;
                          }
                          const saldoPendiente = Math.max(0, breakdown.totalCliente - totalAbonado);
                          return (
                            <div className="bg-gray-55 rounded-xl p-3 border border-gray-100 w-full max-w-[220px]">
                              <div className="space-y-1.5 text-xs">
                                <div className="flex justify-between items-center text-gray-500">
                                  <span>Total Cliente:</span>
                                  <span className="font-bold text-gray-900">{formatMoney(breakdown.totalCliente)}</span>
                                </div>
                                <div className="flex justify-between items-center text-blue-600 font-medium">
                                  <span>Abono:</span>
                                  <span>{formatMoney(totalAbonado)}</span>
                                </div>
                                <div className="flex justify-between items-center font-semibold pt-1 border-t border-gray-200 mt-1">
                                  <span>Saldo:</span>
                                  {saldoPendiente === 0 ? (
                                    <span className="text-green-600 flex items-center gap-0.5 text-[11px] bg-green-50 px-1.5 py-0.5 rounded border border-green-150">
                                      ✓ Pagado
                                    </span>
                                  ) : (
                                    <span className="text-orange-600 bg-orange-50 px-1.5 py-0.5 rounded border border-orange-150">
                                      -{formatMoney(saldoPendiente)}
                                    </span>
                                  )}
                                </div>
                                
                                {/* Botón interactivo para ver/gestionar pagos */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedBookingForPayments(booking);
                                    setPaymentsModalOpen(true);
                                  }}
                                  className="w-full mt-2 py-1 px-2 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold rounded-lg text-[10px] uppercase tracking-wider transition-colors border border-blue-200/60 shadow-sm flex items-center justify-center gap-1 cursor-pointer"
                                >
                                  💳 Pagos ({booking.booking_payments?.length || (booking.payment_amount ? 1 : 0)})
                                </button>
                              </div>

                              {/* Micro-ficha de liquidación interna (solo admin, uso privado) */}
                              {breakdown.adminComPct > 0 || breakdown.comisionPlataformaMonto > 0 ? (
                                <div className="mt-2.5 pt-2 border-t border-dashed border-gray-250 text-[10px] space-y-1 bg-emerald-50/40 p-2 rounded-lg text-emerald-800">
                                  <p className="font-bold text-[9px] uppercase tracking-wider text-emerald-950 flex items-center justify-between">
                                    <span>🛡️ Liquidación</span>
                                    <span className="bg-emerald-100 text-emerald-700 px-1 py-0.2 rounded text-[7px]">Privado</span>
                                  </p>
                                  {breakdown.comisionPlataformaMonto > 0 && (
                                    <div className="flex justify-between text-gray-500">
                                      <span>Com. Plataforma:</span>
                                      <span>{formatMoney(breakdown.comisionPlataformaMonto)}</span>
                                    </div>
                                  )}
                                  {breakdown.adminComPct > 0 && (
                                    <div className="flex justify-between text-gray-500">
                                      <span>Com. Admin ({breakdown.adminComPct}%):</span>
                                      <span>{formatMoney(breakdown.adminComisionMonto)}</span>
                                    </div>
                                  )}
                                  <div className="flex justify-between text-emerald-950 font-semibold pt-1 border-t border-emerald-200/50 mt-1">
                                    <span>Neto Dueño:</span>
                                    <span>{formatMoney(breakdown.pagoNetoDueño)}</span>
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Celda de Estado */}
                      <td className="px-6 py-4">
                        {(() => {
                          const breakdown = getBookingBreakdown(booking);
                          let totalAbonado = booking.booking_payments?.reduce((sum, p) => sum + p.amount, 0) || 0;
                          if (totalAbonado === 0 && booking.payment_amount) {
                            totalAbonado = booking.payment_amount;
                          }
                          const totalToPay = breakdown.totalCliente;
                          const isFullyPaid = totalAbonado >= totalToPay && totalToPay > 0;
                          const isAbonada = !isFullyPaid && totalAbonado > 0;

                          switch (booking.status) {
                            case 'Pendiente':
                              return (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-yellow-50 text-yellow-750 border border-yellow-150">
                                  🟡 Pendiente
                                </span>
                              );
                            case 'Confirmada':
                              if (isFullyPaid) {
                                return (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-750 border border-blue-150" title={`Pagada al 100% (${formatMoney(totalAbonado)})`}>
                                    🔵 Confirmada (Pagada)
                                  </span>
                                );
                              }
                              if (isAbonada) {
                                return (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-green-50 text-green-750 border border-green-150" title={`Abono registrado: ${formatMoney(totalAbonado)}`}>
                                    🟢 Confirmada (Abonada)
                                  </span>
                                );
                              }
                              return (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-orange-50 text-orange-750 border border-orange-150" title="Confirmada sin abonos registrados">
                                  🟠 Confirmada (Sin Abono)
                                </span>
                              );
                            case 'checkin':
                              return (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 animate-pulse">
                                  🔑 En Cabaña (Check-In)
                                </span>
                              );
                            case 'checkout':
                              return (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-750 border border-blue-150">
                                  👋 Completada (Check-Out)
                                </span>
                              );
                            case 'Cancelada':
                              return (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-red-50 text-red-750 border border-red-150">
                                  🔴 Cancelada
                                </span>
                              );
                            default:
                              return (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-gray-50 text-gray-750 border border-gray-150">
                                  {booking.status}
                                </span>
                              );
                          }
                        })()}
                      </td>

                      {/* Celda de Acciones */}
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2.5">
                          {editingBooking?.id === booking.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => saveEdit()}
                                className="px-3 py-1.5 bg-[#11d442] hover:bg-[#0fb337] text-white font-bold rounded-xl text-xs shadow transition-all active:scale-95 cursor-pointer"
                              >
                                💾 Guardar
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingBooking(null);
                                }}
                                className="px-3 py-1.5 bg-gray-150 hover:bg-gray-200 text-gray-700 font-bold rounded-xl text-xs transition-all active:scale-95 cursor-pointer"
                              >
                                ❌ Cancelar
                              </button>
                            </>
                          ) : (
                            <>
                              {/* Botones del ciclo de vida PMS */}
                              {booking.status === 'Pendiente' && (
                                <button
                                  type="button"
                                  onClick={() => handleStatusChange(booking, 'Confirmada')}
                                  className="px-2.5 py-1.5 bg-yellow-50 hover:bg-yellow-100 text-yellow-750 font-bold rounded-xl text-xs border border-yellow-250/50 shadow-sm transition-all active:scale-95 flex items-center gap-1 cursor-pointer animate-in fade-in"
                                  title="Confirmar reserva y registrar abono inicial"
                                >
                                  ✓ Confirmar
                                </button>
                              )}

                              {booking.status === 'Confirmada' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedBookingForCheckIn(booking);
                                    setCheckInForm({
                                      guest_rut: booking.guest_rut || '',
                                      vehicle_plate: booking.vehicle_plate || '',
                                      guest_nationality: booking.guest_nationality || '',
                                      guest_preferences: booking.guest_preferences || '',
                                      guest_birthdate: booking.guest_birthdate || ''
                                    });
                                    setCheckInModalOpen(true);
                                  }}
                                  className="px-2.5 py-1.5 bg-green-50 hover:bg-green-100 text-green-700 font-bold rounded-xl text-xs border border-green-200/50 shadow-sm transition-all active:scale-95 flex items-center gap-1 cursor-pointer"
                                >
                                  🚗 Check-In
                                </button>
                              )}

                              {booking.status === 'checkin' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedBookingForCheckOut(booking);
                                    setCheckOutNotes('');
                                    setCheckOutModalOpen(true);
                                  }}
                                  className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold rounded-xl text-xs border border-blue-200/50 shadow-sm transition-all active:scale-95 flex items-center gap-1 cursor-pointer"
                                >
                                  🔑 Check-Out
                                </button>
                              )}

                              {/* Editar Inline */}
                              <button
                                type="button"
                                onClick={() => startEditing(booking)}
                                className="text-gray-500 hover:text-blue-600 p-1.5 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                                title="Editar reserva"
                              >
                                ✏️
                              </button>

                              {/* Cancelar */}
                              {booking.status !== 'Cancelada' && booking.status !== 'checkout' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBookingToCancel(booking);
                                    setCancelForm({
                                      sendEmail: true,
                                      sendWhatsapp: !!booking.guest_phone,
                                      reasonType: 'no_payment'
                                    });
                                    setCancelModalOpen(true);
                                  }}
                                  className="text-gray-400 hover:text-red-650 p-1.5 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                  title="Cancelar reserva"
                                >
                                  🗑️
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Modal Cancelación de Reserva Multicanal */}
      {cancelModalOpen && bookingToCancel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-[24px] p-8 w-full max-w-md shadow-2xl relative border border-gray-150">
            <button 
              onClick={() => {
                setCancelModalOpen(false);
                setBookingToCancel(null);
              }}
              className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <h3 className="text-xl font-bold text-gray-900 mb-2">Cancelar Reserva</h3>
            <p className="text-sm text-gray-500 mb-6 leading-relaxed">
              Estás a punto de cancelar la reserva de <strong className="text-gray-800">{bookingToCancel.guest_name}</strong> para la cabaña <strong>{bookingToCancel.cabin?.name}</strong>.
            </p>

            <div className="space-y-5">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">Razón de la Cancelación</label>
                <select
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl bg-gray-50 text-sm font-semibold focus:bg-white focus:outline-none"
                  value={cancelForm.reasonType}
                  onChange={e => setCancelForm({...cancelForm, reasonType: e.target.value as any})}
                >
                  <option value="no_payment">⏳ Falta de Abono (Plazo 24h vencido)</option>
                  <option value="conflict">⚠️ Conflicto de Overbooking / Reubicación</option>
                  <option value="other">⚙️ Otro Motivo / Cancelación General</option>
                </select>
              </div>

              <div className="bg-gray-50 p-4 rounded-2xl border border-gray-150 space-y-3">
                <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">📢 Notificar al Huésped por:</h4>
                
                <label className="flex items-center gap-3 cursor-pointer py-1 select-none">
                  <input 
                    type="checkbox"
                    className="w-4 h-4 text-[#11d442] focus:ring-[#11d442]/30 rounded border-gray-300 cursor-pointer"
                    checked={cancelForm.sendEmail}
                    onChange={e => setCancelForm({...cancelForm, sendEmail: e.target.checked})}
                  />
                  <span className="text-xs font-bold text-gray-700 flex items-center gap-1">
                    📧 Correo Electrónico {bookingToCancel.guest_email ? <span className="text-[10px] text-gray-400 font-medium">({bookingToCancel.guest_email})</span> : <span className="text-red-500 text-[10px] font-medium">(No registrado)</span>}
                  </span>
                </label>

                <label className="flex items-center gap-3 cursor-pointer py-1 select-none">
                  <input 
                    type="checkbox"
                    className="w-4 h-4 text-[#11d442] focus:ring-[#11d442]/30 rounded border-gray-300 cursor-pointer"
                    checked={cancelForm.sendWhatsapp}
                    onChange={e => setCancelForm({...cancelForm, sendWhatsapp: e.target.checked})}
                    disabled={!bookingToCancel.guest_phone}
                  />
                  <span className={`text-xs font-bold flex items-center gap-1 ${!bookingToCancel.guest_phone ? 'text-gray-400' : 'text-gray-700'}`}>
                    💬 WhatsApp Web {bookingToCancel.guest_phone ? <span className="text-[10px] text-gray-400 font-medium">({bookingToCancel.guest_phone})</span> : <span className="text-red-500 text-[10px] font-medium">(No registrado)</span>}
                  </span>
                </label>
              </div>

              {cancelForm.sendWhatsapp && bookingToCancel.guest_phone && (
                <p className="text-[10px] text-amber-600 bg-amber-50 border border-amber-100 p-3 rounded-xl leading-relaxed">
                  💡 **Nota de WhatsApp:** Al confirmar, se abrirá automáticamente una pestaña de WhatsApp Web con un mensaje cortés pre-redactado y adaptado al motivo de la cancelación.
                </p>
              )}

              <div className="pt-2 flex gap-3">
                <button 
                  onClick={confirmCancelation}
                  disabled={isCanceling}
                  className="flex-1 bg-red-500 hover:bg-red-650 text-white font-bold py-3 px-4 rounded-xl shadow-md transition-all active:scale-95 disabled:opacity-50 text-sm flex items-center justify-center gap-2"
                >
                  {isCanceling ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                      Cancelando...
                    </>
                  ) : 'Confirmar Cancelación'}
                </button>
                <button 
                  onClick={() => {
                    setCancelModalOpen(false);
                    setBookingToCancel(null);
                  }}
                  disabled={isCanceling}
                  className="px-6 py-3 font-bold text-gray-500 bg-gray-100 rounded-xl hover:bg-gray-200 transition-colors text-sm"
                >
                  Volver
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Confirmación de Pago */}
      {confirmModalOpen && bookingToConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-[24px] p-8 w-full max-w-md shadow-2xl relative">
            <h3 className="text-xl font-bold text-gray-900 mb-2">Registrar Pago</h3>
            <p className="text-sm text-gray-500 mb-6">
              Para confirmar la reserva de <strong>{bookingToConfirm.guest_name}</strong>, registra los datos del abono. Al guardar, se le enviará un correo con el comprobante de reserva definitiva.
            </p>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">Monto del Abono Recibido ($)</label>
                {(() => {
                  const prevPayments = bookingToConfirm.booking_payments?.reduce((sum: number, p: any) => sum + p.amount, 0) || 0;
                  const totalAbonadoPrevio = prevPayments === 0 && bookingToConfirm.payment_amount 
                    ? bookingToConfirm.payment_amount 
                    : prevPayments;
                  const totalNeto = bookingToConfirm.total_price || 0;
                  const sugerido50 = Math.round(totalNeto * 0.5);
                  const faltaPara50 = Math.max(0, sugerido50 - totalAbonadoPrevio);
                  
                  return (
                    <div className="space-y-1.5 mb-2.5 bg-gray-50/50 p-3 rounded-2xl border border-gray-150 shadow-sm animate-in fade-in">
                      <div className="flex justify-between text-xs font-semibold text-gray-500">
                        <span>Total Reserva:</span>
                        <span className="text-gray-900 font-extrabold">{formatMoney(totalNeto)}</span>
                      </div>
                      {totalAbonadoPrevio > 0 && (
                        <div className="flex justify-between text-xs font-semibold text-blue-600">
                          <span>Abonado Previamente:</span>
                          <span className="font-extrabold">{formatMoney(totalAbonadoPrevio)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-xs font-semibold text-emerald-600 bg-emerald-50 px-2.5 py-1.5 rounded-xl border border-emerald-100 mt-1 flex-wrap">
                        {faltaPara50 > 0 ? (
                          <>
                            <span>Sugerido (Faltante 50%):</span>
                            <span className="font-extrabold text-emerald-800">{formatMoney(faltaPara50)}</span>
                          </>
                        ) : (
                          <>
                            <span>Sugerido (Saldo Restante):</span>
                            <span className="font-extrabold text-emerald-800">{formatMoney(totalNeto - totalAbonadoPrevio)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })()}
                <input 
                  type="number" 
                  required
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl bg-gray-50 focus:bg-white"
                  placeholder="Ej: 50000"
                  value={paymentForm.amount}
                  onChange={e => setPaymentForm({...paymentForm, amount: e.target.value})}
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">ID / Referencia (Opcional)</label>
                <input 
                  type="text" 
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl bg-gray-50 focus:bg-white"
                  placeholder="Ej: TR-123456"
                  value={paymentForm.reference}
                  onChange={e => setPaymentForm({...paymentForm, reference: e.target.value})}
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">Comprobante (Opcional)</label>
                <input 
                  type="file" 
                  accept="image/*,.pdf"
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl bg-gray-50 focus:bg-white text-sm"
                  onChange={e => {
                    const file = e.target.files?.[0] || null;
                    setPaymentForm({...paymentForm, receiptFile: file});
                  }}
                />
              </div>

              <div className="pt-4 flex gap-3">
                <button 
                  onClick={confirmPaymentAndBooking}
                  disabled={isConfirming || !paymentForm.amount}
                  className="flex-1 bg-[#11d442] text-white font-bold py-3 px-4 rounded-xl hover:bg-[#0fb337] disabled:opacity-50"
                >
                  {isConfirming ? 'Procesando...' : 'Confirmar Reserva'}
                </button>
                <button 
                  onClick={() => setConfirmModalOpen(false)}
                  disabled={isConfirming}
                  className="px-6 py-3 font-bold text-gray-500 bg-gray-100 rounded-xl hover:bg-gray-200"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Creación de Reserva Manual */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in overflow-y-auto">
          <div className="bg-white rounded-[24px] p-8 w-full max-w-2xl shadow-2xl relative my-8 max-h-[90vh] overflow-y-auto border border-gray-150">
            <button 
              onClick={() => setCreateModalOpen(false)}
              className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <div className="mb-6">
              <h3 className="text-xl font-bold text-gray-900 mb-1 flex items-center gap-2">
                {createBookingType === 'cabin' ? (
                  <span>🏡 Crear Nueva Reserva Manual (Cabaña)</span>
                ) : (
                  <span>🎪 Nueva Reserva de Recinto Completo (Evento 8h)</span>
                )}
              </h3>
              <p className="text-xs text-gray-500">
                {createBookingType === 'cabin'
                  ? 'Registra una estadía recibida de forma externa o directa para una cabaña individual.'
                  : 'Registra un evento diurno exclusivo (quincho, piscina y áreas verdes). El sistema bloqueará automáticamente todas las cabañas en el complejo.'}
              </p>
            </div>

            {/* Alternador de Tipo de Reserva: Cabaña Individual vs Recinto Completo */}
            <div className="flex bg-gray-100 p-1.5 rounded-2xl mb-6">
              <button
                type="button"
                onClick={() => setCreateBookingType('cabin')}
                className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  createBookingType === 'cabin'
                    ? 'bg-white text-gray-900 shadow-sm'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                <span>🏡 Cabaña Individual</span>
              </button>
              <button
                type="button"
                onClick={() => setCreateBookingType('venue')}
                className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  createBookingType === 'venue'
                    ? 'bg-purple-600 text-white shadow-sm'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                <span>🎪 Recinto Completo (Evento 8h)</span>
              </button>
            </div>

            {createBookingType === 'cabin' ? (
            <form 
              onSubmit={(e) => { 
                e.preventDefault(); 
                createBooking(); 
              }} 
              className="space-y-5"
            >
              <div className="bg-gray-50/50 p-4 rounded-2xl border border-gray-100 space-y-4">
                <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider">👤 Datos del Huésped</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Nombre Completo *</label>
                    <input 
                      type="text" 
                      required
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#11d442]/30 focus:border-[#11d442] text-sm"
                      placeholder="Ej: Juan Pérez"
                      value={createForm.guest_name}
                      onChange={e => setCreateForm({...createForm, guest_name: e.target.value})}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Correo Electrónico *</label>
                    <input 
                      type="email" 
                      required
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#11d442]/30 focus:border-[#11d442] text-sm"
                      placeholder="juan@correo.com"
                      value={createForm.guest_email}
                      onChange={e => setCreateForm({...createForm, guest_email: e.target.value})}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Teléfono de Contacto</label>
                    <input 
                      type="text" 
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#11d442]/30 focus:border-[#11d442] text-sm"
                      placeholder="Ej: +56 9 1234 5678"
                      value={createForm.guest_phone}
                      onChange={e => setCreateForm({...createForm, guest_phone: e.target.value})}
                    />
                  </div>
                </div>
              </div>

              <div className="bg-gray-50/50 p-4 rounded-2xl border border-gray-100 space-y-4">
                <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                  🪪 Ficha de Registro de Huésped (Check-in Anticipado)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">RUT o Pasaporte</label>
                    <input 
                      type="text" 
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#11d442]/30 text-sm"
                      placeholder="Ej: 12.345.678-9"
                      value={createForm.guest_rut}
                      onChange={e => setCreateForm({...createForm, guest_rut: formatRut(e.target.value)})}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Patente del Vehículo</label>
                    <input 
                      type="text" 
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#11d442]/30 text-sm uppercase"
                      placeholder="Ej: ABCD12"
                      value={createForm.vehicle_plate}
                      onChange={e => setCreateForm({...createForm, vehicle_plate: e.target.value})}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Nacionalidad / Ciudad de Origen</label>
                    <input 
                      type="text" 
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#11d442]/30 text-sm"
                      placeholder="Ej: Chilena / Valparaíso"
                      value={createForm.guest_nationality}
                      onChange={e => setCreateForm({...createForm, guest_nationality: e.target.value})}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Fecha de Nacimiento</label>
                    <input 
                      type="date" 
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#11d442]/30 text-sm"
                      value={createForm.guest_birthdate}
                      onChange={e => setCreateForm({...createForm, guest_birthdate: e.target.value})}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Preferencias u Observaciones del Huésped</label>
                    <textarea 
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#11d442]/30 text-sm min-h-[60px]"
                      placeholder="Ej: Requiere cuna de bebé, prefiere cama matrimonial armada con sábanas blancas, etc."
                      value={createForm.guest_preferences}
                      onChange={e => setCreateForm({...createForm, guest_preferences: e.target.value})}
                    />
                  </div>
                </div>
              </div>

              <div className="bg-gray-50/50 p-4 rounded-2xl border border-gray-100 space-y-4">
                <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider">🏡 Detalles de Estadía</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Cabaña Seleccionada *</label>
                    <select 
                      required
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#11d442]/30 text-sm"
                      value={createForm.cabin_id}
                      onChange={e => handleCreateFormChange({ cabin_id: e.target.value })}
                    >
                      <option value="">Seleccione una cabaña...</option>
                      {availableCabins.map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Estado Inicial *</label>
                    <select 
                      required
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#11d442]/30 text-sm"
                      value={createForm.status}
                      onChange={e => setCreateForm({...createForm, status: e.target.value})}
                    >
                      <option value="Pendiente">Pendiente</option>
                      <option value="Confirmada">Confirmada</option>
                      <option value="Cancelada">Cancelada</option>
                    </select>
                  </div>
                  {/* Calendario Interactivo de Ocupación */}
                  <div className="sm:col-span-2 space-y-1 mt-2">
                    <label className="block text-xs font-bold text-gray-700 mb-1">Calendario de Disponibilidad (Haz clic para seleccionar fechas) *</label>
                    {loadingCabinOcupancy ? (
                      <div className="flex items-center justify-center p-8 bg-gray-50 rounded-2xl border border-gray-200">
                        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-[#11d442]"></div>
                        <span className="ml-2 text-xs text-gray-500 font-semibold">Cargando ocupación de cabaña...</span>
                      </div>
                    ) : (
                      renderCalendarAdmin()
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Fecha Check-in *</label>
                    <input 
                      type="text" 
                      required
                      readOnly
                      placeholder="Haz clic en el calendario"
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-gray-50 text-gray-800 font-semibold text-sm focus:outline-none cursor-default shadow-inner"
                      value={createForm.check_in}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Fecha Check-out *</label>
                    <input 
                      type="text" 
                      required
                      readOnly
                      placeholder="Haz clic en el calendario"
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-gray-50 text-gray-800 font-semibold text-sm focus:outline-none cursor-default shadow-inner"
                      value={createForm.check_out}
                    />
                  </div>

                  {/* Aviso informativo de Reglas de Reserva (No bloqueante para Admin) */}
                  {(() => {
                    if (!createForm.check_in) return null;
                    const rulesCheck = validateCabinBookingRules({
                      checkIn: createForm.check_in,
                      checkOut: createForm.check_out || null,
                      minBookingNights,
                      minAdvanceBookingDays,
                    });
                    if (rulesCheck.valid) return null;
                    return (
                      <div className="sm:col-span-2 p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 flex items-start gap-2.5 animate-in fade-in">
                        <span className="text-base leading-none">⚠️</span>
                        <div>
                          <p className="font-bold text-amber-950">Aviso de Política de Reserva (Modo Administrador)</p>
                          <p className="mt-0.5">{rulesCheck.errorMessage} Puedes continuar y guardar esta reserva manual si así lo autorizas.</p>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Banner de Excepción Conversada de Recinto */}
                  {(() => {
                    const checkIn = createForm.check_in;
                    const checkOut = createForm.check_out;
                    if (!checkIn) return null;
                    const eventClosure = existingClosuresForSelectedCabin.find(c => {
                      const isVenue = c.reason?.toLowerCase().includes('evento exclusivo recinto');
                      const effectiveCheckOut = checkOut || checkIn;
                      const overlap = checkIn <= c.end_date && effectiveCheckOut >= c.start_date;
                      return isVenue && overlap;
                    });
                    if (!eventClosure) return null;
                    return (
                      <div className="sm:col-span-2 p-3.5 bg-purple-50 border border-purple-200 rounded-2xl text-xs text-purple-950 space-y-1 animate-in fade-in">
                        <div className="font-extrabold flex items-center gap-1.5 text-purple-900">
                          <span>🟣</span> EXCEPCIÓN CONVERSADA DE RECINTO COMPLETO
                        </div>
                        <p className="text-[11px] leading-relaxed">
                          La fecha seleccionada coincide con un Evento de Recinto: <strong>"{eventClosure.reason}"</strong>.
                          Como administrador, puedes guardar esta reserva bajo <strong>Excepción Conversada</strong> acordada con el cliente (quien acepta la presencia del paseo/evento diurno). Al guardar, se dejará constancia en las notas.
                        </p>
                      </div>
                    );
                  })()}
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Adultos *</label>
                    <input 
                      type="number" 
                      min="1" 
                      required
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm"
                      value={createForm.adults}
                      onChange={e => handleCreateFormChange({ adults: Number(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Niños</label>
                    <input 
                      type="number" 
                      min="0"
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm"
                      value={createForm.children}
                      onChange={e => handleCreateFormChange({ children: Number(e.target.value) })}
                    />
                  </div>
                  {selectedCabinForCreate && isCapacityExceededForCreate && (
                    <div className="sm:col-span-2 bg-red-50 border border-red-150 rounded-xl p-4 mt-2 animate-in fade-in">
                      <p className="text-xs font-bold text-red-700 flex items-center gap-1.5 leading-tight">
                        ❌ CAPACIDAD MÁXIMA EXCEDIDA: La capacidad máxima para la cabaña {selectedCabinForCreate.name} es de {maxTotalGuestsForCreate} personas (capacidad base {selectedCabinForCreate.capacity} + {selectedCabinForCreate.max_extra_guests || 0} adicionales). Estás intentando registrar {totalGuestsRequestedForCreate} personas. Modifica la cantidad de huéspedes para habilitar el guardado.
                      </p>
                    </div>
                  )}

                  {/* Panel de Gestión y Explicación de Huéspedes Adicionales (Creación Manual) */}
                  {(() => {
                    const selectedCabin = selectedCabinForCreate;
                    const isPartialCreate = createForm.extra_stay_mode === 'partial';
                    const customNights = isPartialCreate ? (Number(createForm.extra_nights) || 0) : undefined;
                    const details = getExtraGuestDetails(
                      selectedCabin,
                      createForm.check_in,
                      createForm.check_out,
                      Number(createForm.adults) || 1,
                      Number(createForm.children) || 0,
                      customNights,
                      isPartialCreate ? createForm.extra_check_in : undefined,
                      isPartialCreate ? createForm.extra_check_out : undefined
                    );
                    if (!selectedCabin || !details) return null;

                    return (
                      <div className="sm:col-span-2 bg-gradient-to-br from-indigo-50/60 to-blue-50/40 p-4 rounded-2xl border border-blue-200/70 shadow-sm space-y-3.5 mt-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-200/60 pb-2">
                          <h4 className="text-xs font-bold text-blue-900 uppercase tracking-wider flex items-center gap-1.5">
                            👥 Gestión de Huéspedes Adicionales & Explicación de Tarifa
                          </h4>
                          <span className="text-[11px] font-semibold text-blue-700 bg-blue-100/80 px-2.5 py-0.5 rounded-full border border-blue-200">
                            Capacidad Base: {details.capacity} pers. | Total: {details.totalGuests} pers.
                          </span>
                        </div>

                        {details.extraGuests > 0 ? (
                          <div className="space-y-3">
                            <div className="bg-white p-3 rounded-xl border border-blue-150 shadow-sm space-y-2">
                              <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wide">
                                ¿Cómo se hospeda el huésped adicional ({details.extraGuests} pers.)?
                              </label>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleCreateFormChange({ extra_stay_mode: 'full' })}
                                  className={`px-3 py-2 text-xs font-bold rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                                    createForm.extra_stay_mode === 'full'
                                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                      : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                                  }`}
                                >
                                  <span>🗓️ Estadía Completa</span>
                                  <span className="text-[10px] opacity-80">({details.nights} noches)</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCreateFormChange({ 
                                    extra_stay_mode: 'partial',
                                    extra_check_in: createForm.extra_check_in || createForm.check_in,
                                    extra_check_out: createForm.extra_check_out || createForm.check_out
                                  })}
                                  className={`px-3 py-2 text-xs font-bold rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                                    createForm.extra_stay_mode === 'partial'
                                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                      : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                                  }`}
                                >
                                  <span>🌙 Días Posteriores / Noches Parciales</span>
                                  <span className="text-[10px] opacity-80">(Elegir fechas)</span>
                                </button>
                              </div>

                              {createForm.extra_stay_mode === 'partial' && (
                                <div className="pt-2.5 border-t border-gray-150 space-y-2.5">
                                  <div className="flex flex-wrap items-center justify-between gap-1">
                                    <span className="text-[11px] font-bold text-gray-700 uppercase tracking-wide">
                                      🗓️ Fechas de permanencia del huésped adicional:
                                    </span>
                                    <span className="text-[11px] font-extrabold text-blue-700 bg-blue-100/70 px-2.5 py-0.5 rounded-full border border-blue-200">
                                      {details.effectiveExtraNights} noche(s) calculada(s)
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                      <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">
                                        Llegada Adicional *
                                      </label>
                                      <input
                                        type="date"
                                        min={createForm.check_in}
                                        max={createForm.check_out}
                                        value={createForm.extra_check_in || createForm.check_in}
                                        onChange={e => handleCreateFormChange({ extra_check_in: e.target.value })}
                                        className="w-full p-2 border border-blue-300 rounded-xl text-xs font-semibold bg-white shadow-sm focus:ring-2 focus:ring-blue-400 focus:outline-none"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">
                                        Salida Adicional *
                                      </label>
                                      <input
                                        type="date"
                                        min={createForm.extra_check_in || createForm.check_in}
                                        max={createForm.check_out}
                                        value={createForm.extra_check_out || createForm.check_out}
                                        onChange={e => handleCreateFormChange({ extra_check_out: e.target.value })}
                                        className="w-full p-2 border border-blue-300 rounded-xl text-xs font-semibold bg-white shadow-sm focus:ring-2 focus:ring-blue-400 focus:outline-none"
                                      />
                                    </div>
                                  </div>
                                  <p className="text-[10.5px] text-gray-500 italic">
                                    * El pasajero adicional pernocta del {createForm.extra_check_in || createForm.check_in} al {createForm.extra_check_out || createForm.check_out} ({details.effectiveExtraNights} noches de estadía).
                                  </p>
                                </div>
                              )}
                            </div>

                            {/* Cuadro Explicativo para el Recepcionista */}
                            <div className="bg-white/90 p-3.5 rounded-xl border border-blue-200 text-xs space-y-2">
                              <p className="font-bold text-blue-900 text-[11px] uppercase tracking-wide flex items-center gap-1">
                                💬 Guía Explicativa para el Cliente / Recepcionista:
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-gray-600 text-[11.5px] leading-relaxed">
                                <div className="space-y-1">
                                  <div>• Cabaña base: <strong className="text-gray-900">{formatMoney(details.pricePerNight)}/noche</strong> para hasta <strong className="text-gray-900">{details.capacity} huéspedes</strong>.</div>
                                  <div>• Valor base por persona: <strong className="text-gray-900">{formatMoney(details.pricePerPerson)}/noche</strong>.</div>
                                  <div>• Recargo cabaña ({details.surchargePercentage}%): <strong className="text-gray-900">{formatMoney(details.calculatedSurcharge)}</strong>.</div>
                                </div>
                                <div className="space-y-1">
                                  <div>
                                    • Tarifa adicional aplicada:{' '}
                                    <strong className="text-blue-900">{formatMoney(details.surchargePerExtraPerson)} / pers / noche</strong>
                                    {details.isMinFloorApplied && (
                                      <span className="ml-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                        ★ Piso mínimo $10.000 aplicado
                                      </span>
                                    )}
                                  </div>
                                  <div>
                                    • Noches aplicadas al adicional:{' '}
                                    <strong className="text-gray-900">{details.effectiveExtraNights} noche(s)</strong>{' '}
                                    <span className="text-[10.5px] text-gray-500">
                                      ({createForm.extra_stay_mode === 'partial' 
                                        ? `Desde ${createForm.extra_check_in || createForm.check_in} hasta ${createForm.extra_check_out || createForm.check_out}` 
                                        : 'Estadía completa'})
                                    </span>
                                  </div>
                                  <div className="font-semibold text-blue-800">
                                    • Subtotal Adicionales: {details.extraGuests} pers. × {formatMoney(details.surchargePerExtraPerson)} × {details.effectiveExtraNights} noches ={' '}
                                    <span className="font-bold underline">{formatMoney(details.totalExtraCost)}</span>
                                  </div>
                                </div>
                              </div>

                              <div className="mt-2 pt-2 border-t border-blue-150 flex flex-wrap items-center justify-between gap-2">
                                <div className="text-xs">
                                  <span className="text-gray-500">Tarifa Sugerida Oficial: </span>
                                  <span className="font-extrabold text-blue-900 text-sm">{formatMoney(details.totalSuggested)}</span>{' '}
                                  <span className="text-[10px] text-gray-400">
                                    (Cabaña: {formatMoney(details.totalBaseCabinCost)} + Adicionales: {formatMoney(details.totalExtraCost)})
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setCreateForm(prev => ({ ...prev, total_price: details.totalSuggested.toString() }))}
                                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-sm transition-all active:scale-95 flex items-center gap-1 cursor-pointer"
                                >
                                  ✨ Aplicar Tarifa Sugerida ({formatMoney(details.totalSuggested)}) al Total
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="p-3 bg-white/70 rounded-xl border border-blue-100 text-xs text-gray-600 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span>✅</span>
                              <span>
                                Ocupación estándar dentro de la capacidad base ({details.totalGuests} de {details.capacity} personas). No aplica cobro adicional.
                              </span>
                            </div>
                            <span className="text-[11px] text-gray-400">
                              Costo sugerido: {formatMoney(details.totalSuggested)}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="bg-gray-50/50 p-4 rounded-2xl border border-gray-100 space-y-4">
                <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider">💳 Finanzas y Comisiones</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Precio Total Base ($) *</label>
                    <input 
                      type="number" 
                      min="0"
                      required
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm"
                      placeholder="Ej: 150000"
                      value={createForm.total_price}
                      onChange={e => setCreateForm({...createForm, total_price: e.target.value})}
                    />
                  </div>
                                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Descuento</label>
                    <div className="flex gap-2">
                      <div className="flex bg-white rounded-xl border border-gray-200 p-0.5 shadow-sm">
                        <button 
                          type="button"
                          className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors ${createForm.discount_type === 'percentage' ? 'bg-[#11d442]/10 text-[#11d442]' : 'text-gray-500 hover:bg-gray-50'}`}
                          onClick={() => setCreateForm({...createForm, discount_type: 'percentage', discount_value: ''})}
                        >%</button>
                        <button 
                          type="button"
                          className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors ${createForm.discount_type === 'fixed' ? 'bg-[#11d442]/10 text-[#11d442]' : 'text-gray-500 hover:bg-gray-50'}`}
                          onClick={() => setCreateForm({...createForm, discount_type: 'fixed', discount_value: ''})}
                        >$</button>
                      </div>
                      <input 
                        type="number"
                        className="p-2 border border-gray-200 rounded-xl text-sm w-full bg-white shadow-sm focus:outline-none"
                        value={createForm.discount_value === '0' || createForm.discount_value === '' ? '' : createForm.discount_value}
                        placeholder="0"
                        min="0"
                        onChange={e => setCreateForm({...createForm, discount_value: e.target.value === '' ? '' : e.target.value})}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Plataforma Origen</label>
                    <select
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm focus:outline-none"
                      value={createForm.plataforma_id}
                      onChange={e => {
                        const platId = e.target.value;
                        const plat = plataformas.find(p => p.id === platId);
                        setCreateForm({
                          ...createForm,
                          plataforma_id: platId,
                          plataforma_comision_aplicada: plat ? plat.comision_porcentaje.toString() : '0'
                        });
                      }}
                    >
                      <option value="">Sin Plataforma (Directo)</option>
                      {plataformas.map(p => (
                        <option key={p.id} value={p.id}>{p.nombre}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Comisión Plataforma (%)</label>
                    <input 
                      type="number" 
                      step="0.01"
                      min="0"
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm"
                      value={createForm.plataforma_comision_aplicada ?? ''}
                      onChange={e => setCreateForm({...createForm, plataforma_comision_aplicada: e.target.value})}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">Comisión Admin Interna (%)</label>
                    <input 
                      type="number" 
                      step="0.01"
                      min="0"
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm"
                      value={createForm.admin_comision_porcentaje ?? ''}
                      onChange={e => setCreateForm({...createForm, admin_comision_porcentaje: e.target.value})}
                    />
                  </div>
                  <div className="flex items-center gap-2.5 self-end h-[42px] bg-white px-4 rounded-xl border border-gray-200">
                    <input 
                      type="checkbox"
                      id="create-invoice"
                      className="w-4 h-4 text-[#11d442] focus:ring-[#11d442] rounded border-gray-300"
                      checked={createForm.requires_invoice}
                      onChange={e => setCreateForm({...createForm, requires_invoice: e.target.checked})}
                    />
                    <label htmlFor="create-invoice" className="text-xs font-bold text-gray-700 cursor-pointer">
                      Suma 19% de IVA para Cálculo de Bruto
                    </label>
                  </div>
                </div>
              </div>

              <div className="bg-gray-50/50 p-4 rounded-2xl border border-gray-100">
                <label className="block text-xs font-bold text-gray-700 mb-1.5">Notas Administrativas</label>
                <textarea 
                  className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm min-h-[60px]"
                  placeholder="Notas internas..."
                  value={createForm.admin_notes}
                  onChange={e => setCreateForm({...createForm, admin_notes: e.target.value})}
                />
              </div>

              {/* Previsualización del Desglose en Tiempo Real */}
              {(() => {
                const precioBaseOriginal = Number(createForm.total_price) || 0;
                const discVal = Number(createForm.discount_value) || 0;
                let discAmt = 0;
                if (discVal > 0) {
                  discAmt = createForm.discount_type === 'percentage' 
                    ? precioBaseOriginal * (discVal / 100) 
                    : discVal;
                }
                const precioBaseNeto = Math.max(0, precioBaseOriginal - discAmt);
                
                const platComPct = Number(createForm.plataforma_comision_aplicada) || 0;
                const adminComPct = Number(createForm.admin_comision_porcentaje) || 0;
                const tienePlataforma = !!createForm.plataforma_id;
                const aplicaIVA = !!createForm.requires_invoice;

                const { totalCliente: totalClienteCalculado } = calculateForwardTotal({
                  precioBaseNeto,
                  requiresInvoice: aplicaIVA,
                  platComPct,
                });
                const previewBreakdown = calculateFinancialBreakdown({
                  totalCliente: totalClienteCalculado,
                  requiresInvoice: aplicaIVA,
                  platComPct,
                  adminComPct,
                  discount: discAmt,
                });
                const comisionPlataformaMonto = previewBreakdown.comisionPlataformaMonto;
                const ivaMonto = previewBreakdown.ivaMonto;
                const totalCliente = previewBreakdown.totalCliente;
                const adminComisionMonto = previewBreakdown.adminComisionMonto;
                const pagoNetoDueño = previewBreakdown.pagoNetoDueño;

                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-gray-100 pt-4 animate-in fade-in">
                    <div className="bg-gray-50 p-4 rounded-xl border border-gray-100 text-xs space-y-1.5">
                      <h5 className="text-[10px] uppercase font-bold text-gray-500 mb-1">Previsualización Huésped</h5>
                      <div className="flex justify-between text-gray-600">
                        <span>Precio Base Estadía:</span>
                        <span>{formatMoney(precioBaseOriginal)}</span>
                      </div>
                      {discAmt > 0 && (
                        <div className="flex justify-between text-green-600 font-medium">
                          <span>Descuento aplicado:</span>
                          <span>-{formatMoney(discAmt)}</span>
                        </div>
                      )}
                      {discAmt > 0 && (
                        <div className="flex justify-between text-gray-500 text-[11px]">
                          <span>Precio Base Neto:</span>
                          <span>{formatMoney(precioBaseNeto)}</span>
                        </div>
                      )}
                      {tienePlataforma && (
                        <div className="flex justify-between text-gray-600">
                          <span>Comisión Plataforma ({platComPct}%):</span>
                          <span>+{formatMoney(comisionPlataformaMonto)}</span>
                        </div>
                      )}
                      {aplicaIVA && (
                        <div className="flex justify-between text-gray-600">
                          <span>IVA (19%):</span>
                          <span>+{formatMoney(ivaMonto)}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-bold text-gray-900 pt-1.5 border-t border-gray-200 mt-1">
                        <span>Total a Pagar (Post-IVA):</span>
                        <span>{formatMoney(totalCliente)}</span>
                      </div>
                      {aplicaIVA && (
                        <div className="flex justify-between text-gray-400 text-[10px] pt-1">
                          <span>Precio Neto (Sin IVA):</span>
                          <span>{formatMoney(previewBreakdown.baseSinIva)}</span>
                        </div>
                      )}
                    </div>

                    <div className="bg-emerald-50/50 p-4 rounded-xl border border-emerald-100 text-xs space-y-1.5">
                      <h5 className="text-[10px] uppercase font-bold text-emerald-850 mb-1 flex items-center justify-between">
                        <span>🛡️ Ficha de Liquidación</span>
                        <span className="bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase">Uso Interno</span>
                      </h5>
                      {aplicaIVA && (
                        <div className="flex justify-between text-blue-700">
                          <span>IVA SII ({Math.round(IVA_RATE * 100)}%):</span>
                          <span>-{formatMoney(ivaMonto)}</span>
                        </div>
                      )}
                      {(tienePlataforma || platComPct > 0) && (
                        <div className="flex justify-between text-emerald-750">
                          <span>Comisión Plataforma ({platComPct}% s/Sin IVA):</span>
                          <span>-{formatMoney(comisionPlataformaMonto)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-emerald-800 font-bold pt-1.5 border-t border-emerald-100">
                        <span>Comisión Administración ({adminComPct}% s/Sin IVA):</span>
                        <span>-{formatMoney(adminComisionMonto)}</span>
                      </div>
                      <div className="flex justify-between text-emerald-950 font-extrabold text-sm pt-1 mt-1 border-t border-dashed border-emerald-200">
                        <span>Pago Neto Estimado al Dueño:</span>
                        <span>{formatMoney(pagoNetoDueño)}</span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="pt-4 flex gap-3">
                <button 
                  type="submit"
                  disabled={isCreating || isCapacityExceededForCreate}
                  className={`flex-1 font-bold py-3 px-4 rounded-xl transition-colors text-sm shadow-md active:scale-95 ${
                    (isCreating || isCapacityExceededForCreate)
                      ? 'bg-gray-300 text-gray-500 cursor-not-allowed opacity-70'
                      : 'bg-[#11d442] text-white hover:bg-[#0fb337]'
                  }`}
                >
                  {isCreating ? 'Creando Reserva...' : 'Crear y Guardar Reserva'}
                </button>
                <button 
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  disabled={isCreating}
                  className="px-6 py-3 font-bold text-gray-500 bg-gray-100 rounded-xl hover:bg-gray-200 text-sm transition-colors"
                >
                  Cancelar
                </button>
              </div>
            </form>
            ) : (
              <form onSubmit={handleCreateVenueBooking} className="space-y-5 animate-in fade-in">
                {/* Banner Informativo */}
                <div className="bg-purple-50 border border-purple-200 p-4 rounded-2xl text-xs text-purple-900 space-y-1">
                  <div className="font-extrabold flex items-center gap-2">
                    <span className="text-base">🎪</span>
                    <span>Uso Exclusivo de Instalaciones por 8 Horas Continuas</span>
                  </div>
                  <p className="text-purple-700 leading-relaxed text-[11px]">
                    Incluye Quincho techado equipado (parrilla, fogón, refrigeradores), Piscina familiar exclusiva, áreas verdes, baños exteriores y estacionamiento privado. Al confirmarse, el sistema bloquea automáticamente todas las cabañas en el calendario del complejo para garantizar la exclusividad del grupo.
                  </p>
                </div>

                {/* Bloque 1: Fecha y Horario */}
                <div className="bg-gray-50/50 p-4 rounded-2xl border border-gray-100 space-y-4">
                  <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center justify-between">
                    <span>📅 Fecha y Horario del Evento (8 Horas)</span>
                    <span className="text-[11px] font-medium text-purple-700 lowercase">Haz clic en un día disponible</span>
                  </h4>

                  {/* Calendario Interactivo de Disponibilidad de Recinto */}
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Calendario de Ocupación y Disponibilidad del Recinto *
                    </label>
                    {renderVenueCalendarAdmin()}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5">Fecha Seleccionada *</label>
                      <input
                        type="text"
                        readOnly
                        required
                        placeholder="Haz clic en el calendario"
                        className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm font-bold text-gray-900 shadow-inner cursor-default"
                        value={venueForm.event_date}
                      />
                      {venueForm.event_date ? (
                        occupiedVenueDates.includes(venueForm.event_date) ? (
                          <span className="text-[11px] text-red-600 font-bold block mt-1">
                            ⛔ Fecha ocupada por reservas o eventos
                          </span>
                        ) : (
                          <span className="text-[11px] text-emerald-600 font-bold block mt-1">
                            ✓ Fecha libre para uso exclusivo
                          </span>
                        )
                      ) : (
                        <span className="text-[10px] text-gray-400 block mt-1">
                          Por favor selecciona un día en el calendario de arriba
                        </span>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5">Hora Ingreso</label>
                      <input
                        type="time"
                        required
                        className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm font-semibold text-gray-800"
                        value={venueForm.start_time}
                        onChange={e => setVenueForm({ ...venueForm, start_time: e.target.value })}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5">Hora Salida</label>
                      <input
                        type="time"
                        required
                        className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm font-semibold text-gray-800"
                        value={venueForm.end_time}
                        onChange={e => setVenueForm({ ...venueForm, end_time: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Atajos Rápidos de Horario y Aviso Visual */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-gray-200/60">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-[11px] text-gray-500 font-medium">Horarios Estándar (8h):</span>
                      <button
                        type="button"
                        onClick={() => setVenueForm({ ...venueForm, start_time: '10:00', end_time: '18:00' })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          venueForm.start_time === '10:00' && venueForm.end_time === '18:00'
                            ? 'bg-purple-600 text-white border-purple-600'
                            : 'bg-white hover:bg-purple-50 text-purple-700 border-purple-200'
                        }`}
                      >
                        10:00 a 18:00
                      </button>
                      <button
                        type="button"
                        onClick={() => setVenueForm({ ...venueForm, start_time: '11:00', end_time: '19:00' })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          venueForm.start_time === '11:00' && venueForm.end_time === '19:00'
                            ? 'bg-purple-600 text-white border-purple-600'
                            : 'bg-white hover:bg-purple-50 text-purple-700 border-purple-200'
                        }`}
                      >
                        11:00 a 19:00
                      </button>
                      <button
                        type="button"
                        onClick={() => setVenueForm({ ...venueForm, start_time: '12:00', end_time: '20:00' })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          venueForm.start_time === '12:00' && venueForm.end_time === '20:00'
                            ? 'bg-purple-600 text-white border-purple-600'
                            : 'bg-white hover:bg-purple-50 text-purple-700 border-purple-200'
                        }`}
                      >
                        12:00 a 20:00 (Límite)
                      </button>
                    </div>

                    {(() => {
                      const scheduleWarning = getVenueScheduleWarning(venueForm.start_time, venueForm.end_time);
                      if (!scheduleWarning) return null;
                      return (
                        <span className={`text-[11px] font-semibold ${
                          scheduleWarning.type === 'error'
                            ? 'text-red-600 font-bold'
                            : scheduleWarning.type === 'warning'
                            ? 'text-amber-700'
                            : 'text-emerald-700 font-bold'
                        }`}>
                          {scheduleWarning.message}
                        </span>
                      );
                    })()}
                  </div>
                </div>

                {/* Bloque 2: Datos del Grupo y Responsable */}
                <div className="bg-gray-50/50 p-4 rounded-2xl border border-gray-100 space-y-4">
                  <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                    <span>👥 Datos del Grupo y Responsable</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5">Tipo de Grupo *</label>
                      <select
                        className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm font-semibold text-gray-800"
                        value={venueForm.group_type}
                        onChange={e => setVenueForm({ ...venueForm, group_type: e.target.value })}
                      >
                        <option value="paseo_curso">🎒 Paseo de Curso / Escolar</option>
                        <option value="adulto_mayor">👴 Club de Adulto Mayor</option>
                        <option value="familiar">🎉 Encuentro Familiar Masivo</option>
                        <option value="empresa">🏢 Empresa / Institución</option>
                        <option value="otro">🌟 Otro Evento Privado</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5">Nombre del Grupo / Colegio</label>
                      <input
                        type="text"
                        placeholder="Ej: Colegio San José - 4to B"
                        className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm"
                        value={venueForm.group_name}
                        onChange={e => setVenueForm({ ...venueForm, group_name: e.target.value })}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5">Nombre del Responsable *</label>
                      <input
                        type="text"
                        required
                        placeholder="Ej: Marcela Soto"
                        className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm"
                        value={venueForm.organizer_name}
                        onChange={e => setVenueForm({ ...venueForm, organizer_name: e.target.value })}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5">Teléfono (WhatsApp)</label>
                      <input
                        type="text"
                        placeholder="Ej: +56 9 1234 5678"
                        className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm"
                        value={venueForm.organizer_phone}
                        onChange={e => setVenueForm({ ...venueForm, organizer_phone: e.target.value })}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5">Correo Electrónico</label>
                      <input
                        type="email"
                        placeholder="marcela@correo.com"
                        className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm"
                        value={venueForm.organizer_email}
                        onChange={e => setVenueForm({ ...venueForm, organizer_email: e.target.value })}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5">RUT / Identificación</label>
                      <input
                        type="text"
                        placeholder="12.345.678-9"
                        className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm"
                        value={venueForm.organizer_rut}
                        onChange={e => setVenueForm({ ...venueForm, organizer_rut: e.target.value })}
                      />
                    </div>
                  </div>
                </div>

                {/* Bloque 3: Asistentes y Servicios Extras */}
                {(() => {
                  const details = calculateVenueQuoteDetails();
                  return (
                    <div className="bg-gray-50/50 p-4 rounded-2xl border border-gray-100 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200/60 pb-2">
                        <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                          <span>👥 Conteo de Asistentes</span>
                        </h4>
                        <span className="text-[11px] bg-purple-100 text-purple-800 px-2.5 py-0.5 rounded-full font-extrabold border border-purple-200">
                          Total: {details.totalGuests} personas ({details.payingGuests} pagantes)
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-gray-700 mb-1.5">Adultos *</label>
                          <input
                            type="number"
                            min="1"
                            required
                            className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm font-bold text-gray-900"
                            value={venueForm.adults_count}
                            onChange={e => setVenueForm({ ...venueForm, adults_count: Math.max(1, Number(e.target.value)) })}
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-gray-700 mb-1.5">Niños (3 a 17 años)</label>
                          <input
                            type="number"
                            min="0"
                            className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm font-bold text-gray-900"
                            value={venueForm.children_count}
                            onChange={e => setVenueForm({ ...venueForm, children_count: Math.max(0, Number(e.target.value)) })}
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-gray-700 mb-1.5">Menores de 3 años ($0)</label>
                          <input
                            type="number"
                            min="0"
                            className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm font-bold text-gray-900"
                            value={venueForm.under_3_years_count}
                            onChange={e => setVenueForm({ ...venueForm, under_3_years_count: Math.max(0, Number(e.target.value)) })}
                          />
                          <span className="text-[10px] text-gray-400 block mt-1">Exentos de cobro oficial</span>
                        </div>
                      </div>

                      {details.isOverCapacity && (
                        <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl text-xs text-amber-800 font-medium">
                          ⚠️ <strong>Aforo Máximo Superado:</strong> El grupo suma {details.totalGuests} personas, superando el límite estándar del recinto ({venueMaxCapacity} pers). Como administrador, puedes registrarlo bajo coordinación especial.
                        </div>
                      )}

                      <div className="pt-2 border-t border-gray-200/60 space-y-3">
                        <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-gray-700">
                          <input
                            type="checkbox"
                            checked={venueForm.has_bouncy_castle}
                            onChange={e => setVenueForm({ ...venueForm, has_bouncy_castle: e.target.checked })}
                            className="w-4 h-4 text-purple-600 rounded border-gray-300 focus:ring-purple-500 cursor-pointer"
                          />
                          <span>🎪 Traen Juego Inflable Propio (+{formatMoney(venueBouncyCastleFee)} de recargo por consumo de motor)</span>
                        </label>

                        <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-gray-700">
                          <input
                            type="checkbox"
                            checked={venueForm.includes_support_cabin}
                            onChange={e => setVenueForm({ ...venueForm, includes_support_cabin: e.target.checked })}
                            className="w-4 h-4 text-purple-600 rounded border-gray-300 focus:ring-purple-500 cursor-pointer"
                          />
                          <span>🏠 Asignar Cabaña de Apoyo (Para descanso, muda o lactancia)</span>
                        </label>

                        {venueForm.includes_support_cabin && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-purple-50/60 rounded-xl border border-purple-200">
                            <div>
                              <label className="block text-[11px] font-bold text-purple-900 mb-1">Cabaña Asignada</label>
                              <select
                                value={venueForm.support_cabin_id}
                                onChange={e => setVenueForm({ ...venueForm, support_cabin_id: e.target.value })}
                                className="w-full p-2 border border-purple-200 rounded-lg text-xs bg-white font-medium text-gray-800"
                              >
                                <option value="">-- Seleccionar Cabaña --</option>
                                {availableCabins.map(c => (
                                  <option key={c.id} value={c.id}>{c.name}</option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-purple-900 mb-1">Recargo Extra ($ CLP)</label>
                              <input
                                type="number"
                                placeholder="0"
                                value={venueForm.support_cabin_extra_fee}
                                onChange={e => setVenueForm({ ...venueForm, support_cabin_extra_fee: e.target.value })}
                                className="w-full p-2 border border-purple-200 rounded-lg text-xs bg-white font-medium text-gray-800"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Bloque 4: Desglose Financiero en Vivo */}
                {(() => {
                  const details = calculateVenueQuoteDetails();
                  return (
                    <div className="bg-gradient-to-br from-purple-50 to-indigo-50/40 p-4 rounded-2xl border border-purple-200 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-200/60 pb-2">
                        <h4 className="text-xs font-bold text-purple-950 uppercase tracking-wider flex items-center gap-1.5">
                          <span>💰 Desglose Oficial de Tarifa de Recinto</span>
                        </h4>
                        <span className="text-[11px] font-extrabold text-purple-800 bg-purple-100 px-2.5 py-0.5 rounded-full border border-purple-200">
                          {details.tierName}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-white p-3 rounded-xl border border-purple-150 shadow-xs">
                        <div>
                          <span className="text-gray-400 block text-[10px]">Tarifa Fija Tramo:</span>
                          <span className="font-bold text-gray-900 text-sm">{formatMoney(details.basePrice)}</span>
                        </div>
                        {details.bouncyFee > 0 && (
                          <div>
                            <span className="text-gray-400 block text-[10px]">Inflable Propio:</span>
                            <span className="font-semibold text-purple-800">+{formatMoney(details.bouncyFee)}</span>
                          </div>
                        )}
                        {details.supportCabinFee > 0 && (
                          <div>
                            <span className="text-gray-400 block text-[10px]">Cabaña Apoyo:</span>
                            <span className="font-semibold text-purple-800">+{formatMoney(details.supportCabinFee)}</span>
                          </div>
                        )}
                        <div>
                          <span className="text-gray-400 block text-[10px]">Total Recinto:</span>
                          <span className="font-black text-gray-950 text-base">{formatMoney(details.totalAmount)}</span>
                        </div>
                        <div>
                          <span className="text-gray-400 block text-[10px]">Abono 50% Mínimo:</span>
                          <span className="font-bold text-[#11d442] text-sm">{formatMoney(details.depositRequired)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Bloque 5: Estado Operativo y Registro de Abono */}
                <div className="bg-gray-50/50 p-4 rounded-2xl border border-gray-100 space-y-4">
                  <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                    <span>💳 Estado Operativo y Registro de Abono</span>
                  </h4>

                  {(() => {
                    const details = calculateVenueQuoteDetails();
                    return (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                        {/* Columna Izquierda: Estado Inicial */}
                        <div>
                          <label className="block text-xs font-bold text-gray-700 mb-1.5">Estado Inicial del Evento *</label>
                          <select
                            className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-xs font-bold text-gray-900 focus:ring-2 focus:ring-purple-400 focus:outline-none"
                            value={venueForm.status}
                            onChange={e => {
                              const nextStatus = e.target.value;
                              setVenueForm(prev => ({
                                ...prev,
                                status: nextStatus,
                                deposit_paid: nextStatus === 'Aprobada' ? '0' : prev.deposit_paid,
                                payment_method: nextStatus === 'Aprobada' ? 'Mercado Pago (Link)' : prev.payment_method
                              }));
                            }}
                          >
                            <option value="Confirmada">🟢 Confirmada (Con bloqueo total de cabañas)</option>
                            <option value="Aprobada">🟡 Aprobada (Enviar link de pago al cliente)</option>
                            <option value="Cotizacion_Pendiente">⚪ Cotización Pendiente (En revisión)</option>
                          </select>
                          
                          {/* Helper reactivo con altura consistente */}
                          <div className="mt-2 text-[11px] leading-tight min-h-[34px]">
                            {venueForm.status === 'Confirmada' ? (
                              <span className="text-purple-700 font-semibold flex items-start gap-1">
                                <span>✓</span>
                                <span>Bloquea automáticamente todas las cabañas para garantizar exclusividad y envía correo de confirmación.</span>
                              </span>
                            ) : venueForm.status === 'Aprobada' ? (
                              <span className="text-blue-700 font-semibold flex items-start gap-1">
                                <span>📧</span>
                                <span>Se enviará un correo con el botón de pago oficial del 50%. Al pagar, el recinto se bloqueará automáticamente.</span>
                              </span>
                            ) : (
                              <span className="text-gray-500 font-medium flex items-start gap-1">
                                <span>📋</span>
                                <span>Se guarda como cotización interna para revisión de delegación sin bloquear ni notificar aún.</span>
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Columna Derecha: Monto Abonado */}
                        <div>
                          <label className="block text-xs font-bold text-gray-700 mb-1.5">
                            {venueForm.status === 'Aprobada' ? 'Abono Requerido vía Link' : 'Monto Abonado Inicial ($ CLP)'}
                          </label>

                          {venueForm.status === 'Aprobada' ? (
                            <div className="p-3 bg-blue-50/80 border border-blue-200 rounded-xl space-y-1">
                              <div className="flex justify-between items-center text-xs">
                                <span className="text-blue-800 font-semibold">Abono 50% por cobrar:</span>
                                <span className="text-blue-900 font-black text-sm">
                                  {formatMoney(details.depositRequired)}
                                </span>
                              </div>
                              <p className="text-[11px] text-blue-600">
                                Abono registrado actualmente: <strong>$0</strong> (el organizador pagará vía Mercado Pago o Transferencia).
                              </p>
                            </div>
                          ) : (
                            <>
                              <input
                                type="number"
                                min={0}
                                placeholder="0 (o vacío si no hay abono aún)"
                                className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm font-bold text-gray-900 focus:ring-2 focus:ring-purple-400 focus:outline-none"
                                value={venueForm.deposit_paid}
                                onChange={e => setVenueForm({ ...venueForm, deposit_paid: e.target.value })}
                              />

                              {/* Atajos Rápidos de Abono organizados y alineados abajo del input */}
                              <div className="flex items-center gap-1.5 mt-2 flex-wrap min-h-[34px]">
                                <span className="text-[10px] text-gray-400 font-bold">Atajos:</span>
                                <button
                                  type="button"
                                  onClick={() => setVenueForm({ ...venueForm, deposit_paid: '0' })}
                                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                                    venueForm.deposit_paid === '0'
                                      ? 'bg-gray-700 text-white border-gray-700'
                                      : 'bg-white hover:bg-gray-100 text-gray-600 border-gray-200'
                                  }`}
                                >
                                  $0 (Sin Abono)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setVenueForm({ ...venueForm, deposit_paid: String(details.depositRequired) })}
                                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                                    venueForm.deposit_paid === String(details.depositRequired)
                                      ? 'bg-purple-600 text-white border-purple-600'
                                      : 'bg-purple-50 hover:bg-purple-100 text-purple-700 border-purple-200'
                                  }`}
                                >
                                  50% ({formatMoney(details.depositRequired)})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setVenueForm({ ...venueForm, deposit_paid: String(details.totalAmount) })}
                                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                                    venueForm.deposit_paid === String(details.totalAmount)
                                      ? 'bg-purple-600 text-white border-purple-600'
                                      : 'bg-purple-50 hover:bg-purple-100 text-purple-700 border-purple-200'
                                  }`}
                                >
                                  100% Total
                                </button>
                              </div>
                            </>
                          )}
                        </div>

                        {/* Fila 2: Método de Pago y Nº Comprobante */}
                        <div>
                          <label className="block text-xs font-bold text-gray-700 mb-1.5">Método de Pago</label>
                          <select
                            disabled={venueForm.status === 'Aprobada'}
                            className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-xs font-semibold disabled:bg-gray-100 disabled:text-gray-500"
                            value={venueForm.payment_method}
                            onChange={e => setVenueForm({ ...venueForm, payment_method: e.target.value })}
                          >
                            <option value="Transferencia">🏦 Transferencia Bancaria</option>
                            <option value="Efectivo">💵 Pago en Efectivo (Caja)</option>
                            <option value="POS Mercado Pago">📱 POS Mercado Pago / Tarjeta</option>
                            <option value="Mercado Pago (Link)">💳 Link de Pago Web (Mercado Pago)</option>
                            <option value="Otro">Otro Medio</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-gray-700 mb-1.5">Nº de Comprobante / Referencia</label>
                          <input
                            type="text"
                            disabled={venueForm.status === 'Aprobada'}
                            placeholder={venueForm.status === 'Aprobada' ? 'Se registrará automáticamente tras el pago' : 'Ej: Transf. Banco Estado #123456'}
                            className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-sm disabled:bg-gray-100 disabled:text-gray-400"
                            value={venueForm.payment_reference}
                            onChange={e => setVenueForm({ ...venueForm, payment_reference: e.target.value })}
                          />
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Bloque 6: Observaciones Administrativas */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1.5">Notas Administrativas u Observaciones</label>
                  <textarea
                    rows={2}
                    placeholder="Ej: Reserva acordada por teléfono. Llegan en bus de 40 personas..."
                    className="w-full px-4 py-2.5 border border-gray-200 rounded-xl bg-white text-xs"
                    value={venueForm.admin_notes}
                    onChange={e => setVenueForm({ ...venueForm, admin_notes: e.target.value })}
                  />
                </div>

                {/* Botones de Guardado y Cierre */}
                <div className="pt-4 flex gap-3">
                  <button
                    type="submit"
                    disabled={isCreatingVenue}
                    className={`flex-1 font-bold py-3 px-4 rounded-xl transition-all text-sm shadow-md active:scale-95 cursor-pointer ${
                      venueForm.status === 'Confirmada'
                        ? 'bg-purple-600 hover:bg-purple-700 text-white'
                        : 'bg-[#11d442] hover:bg-[#0fb337] text-white'
                    }`}
                  >
                    {isCreatingVenue
                      ? 'Guardando Evento...'
                      : venueForm.status === 'Confirmada'
                      ? '✓ Crear y Confirmar Recinto Completo (Bloqueo Total)'
                      : '✓ Guardar Solicitud de Recinto'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateModalOpen(false)}
                    disabled={isCreatingVenue}
                    className="px-6 py-3 font-bold text-gray-500 bg-gray-100 rounded-xl hover:bg-gray-200 text-sm transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
      {/* ========================================================================= */}
      {/* MODAL DE GESTIÓN DE PAGOS MÚLTIPLES E HISTORIAL DE TRANSACCIONES           */}
      {/* ========================================================================= */}
      {paymentsModalOpen && selectedBookingForPayments && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in overflow-y-auto">
          <div className="bg-white rounded-[24px] p-8 w-full max-w-2xl shadow-2xl relative my-8 max-h-[90vh] overflow-y-auto border border-gray-150">
            <button 
              onClick={() => {
                setPaymentsModalOpen(false);
                setSelectedBookingForPayments(null);
              }}
              className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <h3 className="text-xl font-bold text-gray-900 mb-2 flex items-center gap-2">
              💳 Historial y Registro de Pagos
            </h3>
            <p className="text-sm text-gray-500 mb-6">
              Gestiona los abonos y transacciones para la estadía de <strong className="text-gray-800">{selectedBookingForPayments.guest_name}</strong> en <strong className="text-gray-800">{selectedBookingForPayments.cabin?.name || 'Cabaña'}</strong>.
            </p>

            {/* Ficha Resumen de Saldos */}
            {(() => {
              const breakdown = getBookingBreakdown(selectedBookingForPayments);
              let totalAbonado = selectedBookingForPayments.booking_payments?.reduce((sum, p) => sum + p.amount, 0) || 0;
              if (totalAbonado === 0 && selectedBookingForPayments.payment_amount) {
                totalAbonado = selectedBookingForPayments.payment_amount;
              }
              const saldoPendiente = Math.max(0, breakdown.totalCliente - totalAbonado);
              
              return (
                <>
                  <div className="grid grid-cols-3 gap-4 bg-gray-55 p-4 rounded-2xl border border-gray-150 text-center">
                    <div>
                      <p className="text-[10px] uppercase font-bold text-gray-400">Total Reserva</p>
                      <p className="text-lg font-bold text-gray-900">{formatMoney(breakdown.totalCliente)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase font-bold text-blue-500">Total Abonado</p>
                      <p className="text-lg font-bold text-blue-700">{formatMoney(totalAbonado)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase font-bold text-gray-400">Saldo Pendiente</p>
                      {saldoPendiente === 0 ? (
                        <p className="text-lg font-bold text-green-600 flex items-center justify-center gap-1">
                          ✓ Pagado
                        </p>
                      ) : (
                        <p className="text-lg font-bold text-orange-600">{formatMoney(saldoPendiente)}</p>
                      )}
                    </div>
                  </div>

                  {/* Historial de Transacciones (Línea de Tiempo) */}
                  <div>
                    <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-3">🕒 Historial de Transacciones</h4>
                    {(!selectedBookingForPayments.booking_payments || selectedBookingForPayments.booking_payments.length === 0) && !selectedBookingForPayments.payment_amount ? (
                      <p className="text-xs text-gray-400 italic bg-gray-50/50 p-4 rounded-xl border border-dashed text-center">
                        No hay pagos registrados para esta reserva aún.
                      </p>
                    ) : (
                      <div className="relative border-l-2 border-gray-150 pl-4 space-y-4 ml-2">
                        {/* Pago Migrado/Inicial si aplica */}
                        {selectedBookingForPayments.payment_amount && (!selectedBookingForPayments.booking_payments || selectedBookingForPayments.booking_payments.length === 0) && (
                          <div className="relative">
                            <span className="absolute -left-[21px] mt-1.5 w-2.5 h-2.5 rounded-full bg-blue-500 ring-4 ring-white"></span>
                            <div className="bg-blue-50/40 p-3 rounded-xl border border-blue-100 text-xs">
                              <div className="flex justify-between font-bold text-blue-900 mb-1">
                                <span>Abono de Registro (Inicial)</span>
                                <span>{formatMoney(selectedBookingForPayments.payment_amount)}</span>
                              </div>
                              <div className="flex justify-between text-gray-500 text-[10px] mt-1">
                                <span>Método: Transferencia</span>
                                {selectedBookingForPayments.confirmed_at && (
                                  <span>Fecha: {new Date(selectedBookingForPayments.confirmed_at).toLocaleDateString('es-ES')}</span>
                                )}
                              </div>
                              {selectedBookingForPayments.payment_reference && (
                                <p className="text-[10px] text-gray-600 mt-1 font-mono">Ref: {selectedBookingForPayments.payment_reference}</p>
                              )}
                              {selectedBookingForPayments.payment_receipt_url && (
                                <a href={selectedBookingForPayments.payment_receipt_url} target="_blank" rel="noreferrer" className="text-blue-500 underline text-[10px] mt-1 block">
                                  Ver Comprobante
                                </a>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Pagos de la tabla booking_payments */}
                        {selectedBookingForPayments.booking_payments?.map((payment: any, i: number) => (
                          <div key={payment.id || i} className="relative">
                            <span className="absolute -left-[21px] mt-1.5 w-2.5 h-2.5 rounded-full bg-[#11d442] ring-4 ring-white"></span>
                            <div className="bg-gray-55/30 p-3 rounded-xl border border-gray-200 text-xs">
                              <div className="flex justify-between font-bold text-gray-900 mb-1">
                                <span>Abono Registrado #{i + 1}</span>
                                <span className="text-[#11d442] font-bold">{formatMoney(payment.amount)}</span>
                              </div>
                              <div className="flex justify-between text-gray-500 text-[10px] mt-1">
                                <span>Método: {payment.payment_method}</span>
                                <span>Fecha: {new Date(payment.created_at).toLocaleDateString('es-ES')}</span>
                              </div>
                              {payment.reference && (
                                <p className="text-[10px] text-gray-600 mt-1 font-mono">Ref: {payment.reference}</p>
                              )}
                              {payment.notes && (
                                <p className="text-[10px] text-gray-500 mt-1 italic">Obs: "{payment.notes}"</p>
                              )}
                              {payment.receipt_url && (
                                <a href={payment.receipt_url} target="_blank" rel="noreferrer" className="text-blue-500 underline text-[10px] mt-1 block">
                                  Ver Comprobante
                                </a>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Formulario para añadir nuevo abono */}
                  {saldoPendiente > 0 && (
                    <div className="space-y-4">
                      {selectedBookingForPayments.status === 'Pendiente' && (
                        <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4 text-xs leading-relaxed text-orange-900 shadow-sm animate-in slide-in-from-top-2 duration-300">
                          <div className="flex items-center gap-2 font-bold text-orange-950 mb-1.5">
                            <span className="text-base">💡</span>
                            <span className="uppercase tracking-wider text-[10px]">Abono Sugerido (50% Inicial)</span>
                          </div>
                          <p className="text-orange-850 font-medium">
                            Para formalizar y confirmar esta estadía de forma definitiva, se sugiere un abono inicial equivalente al 50% de la tarifa total.
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2 items-center">
                            {totalAbonado === 0 ? (
                              <>
                                <span className="text-[11px] text-orange-800 font-semibold">Valor Sugerido: <strong className="text-orange-950 font-extrabold">{formatMoney(Math.round(breakdown.totalCliente * 0.5))}</strong></span>
                                <button
                                  type="button"
                                  onClick={() => setPmsPaymentForm({ ...pmsPaymentForm, amount: Math.round(breakdown.totalCliente * 0.5).toString() })}
                                  className="bg-orange-600 hover:bg-orange-700 text-white font-extrabold px-3 py-1.5 rounded-xl text-[10px] uppercase shadow-md transition-all active:scale-95 cursor-pointer ml-auto"
                                >
                                  Pre-llenar 50%
                                </button>
                              </>
                            ) : (
                              (() => {
                                const sugerido50 = Math.round(breakdown.totalCliente * 0.5);
                                const faltaPara50 = Math.max(0, sugerido50 - totalAbonado);
                                if (faltaPara50 > 0) {
                                  return (
                                    <>
                                      <span className="text-[11px] text-orange-800 font-semibold">Faltante para 50%: <strong className="text-orange-950 font-extrabold">{formatMoney(faltaPara50)}</strong> (Abonado actual: {formatMoney(totalAbonado)})</span>
                                      <button
                                        type="button"
                                        onClick={() => setPmsPaymentForm({ ...pmsPaymentForm, amount: faltaPara50.toString() })}
                                        className="bg-orange-600 hover:bg-orange-700 text-white font-extrabold px-3 py-1.5 rounded-xl text-[10px] uppercase shadow-md transition-all active:scale-95 cursor-pointer ml-auto"
                                      >
                                        Pre-llenar Faltante
                                      </button>
                                    </>
                                  );
                                }
                                return (
                                  <span className="text-[11px] text-emerald-800 font-bold flex items-center gap-1">
                                    ✓ ¡Monto del 50% alcanzado! (Total abonado actual: {formatMoney(totalAbonado)})
                                  </span>
                                );
                              })()
                            )}
                          </div>
                        </div>
                      )}

                      <div className="bg-blue-50/30 p-6 rounded-2xl border border-blue-100/70 space-y-4">
                        <h4 className="text-xs font-bold text-blue-900 uppercase tracking-wider flex items-center gap-1">
                          ➕ Registrar Pago / Abono
                        </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">Monto a Abonar ($) *</label>
                          <input 
                            type="number"
                            placeholder="Monto en pesos"
                            className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-xs text-gray-800 font-semibold"
                            value={pmsPaymentForm.amount}
                            max={saldoPendiente}
                            onChange={e => setPmsPaymentForm({...pmsPaymentForm, amount: e.target.value})}
                          />
                          <p className="text-[9px] text-blue-500 mt-1 font-semibold flex justify-between">
                            <span>Sugerido (Total Restante):</span>
                            <button 
                              type="button" 
                              onClick={() => setPmsPaymentForm({...pmsPaymentForm, amount: saldoPendiente.toString()})}
                              className="underline hover:text-blue-700 cursor-pointer"
                            >
                              {formatMoney(saldoPendiente)}
                            </button>
                          </p>
                        </div>
                        <div>
                          <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">Método de Pago *</label>
                          <select
                            className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-xs font-semibold"
                            value={pmsPaymentForm.payment_method}
                            onChange={e => setPmsPaymentForm({...pmsPaymentForm, payment_method: e.target.value})}
                          >
                            <option value="Mercado Pago (Link)">💳 Mercado Pago (Link / QR)</option>
                            <option value="POS Mercado Pago">📱 POS Mercado Pago (Point Counter)</option>
                            <option value="Transbank Webpay">🔗 Transbank (Webpay Plus)</option>
                            <option value="Transferencia">🏦 Transferencia Bancaria</option>
                            <option value="Efectivo">💵 Pago en Efectivo (Caja)</option>
                            <option value="Otro">Otro Método</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">ID / Referencia de Pago</label>
                          <input 
                            type="text"
                            placeholder="Ej: MP-782910 o Voucher POS"
                            className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-xs"
                            value={pmsPaymentForm.reference}
                            onChange={e => setPmsPaymentForm({...pmsPaymentForm, reference: e.target.value})}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">Comprobante de Pago (Imagen)</label>
                          <input 
                            type="file"
                            accept="image/*"
                            className="w-full px-3 py-1.5 border border-gray-200 rounded-xl bg-white text-xs text-gray-500"
                            onChange={e => setPmsPaymentForm({...pmsPaymentForm, receiptFile: e.target.files?.[0] || null})}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">Observaciones</label>
                          <input 
                            type="text"
                            placeholder="Ej: Pago realizado por el acompañante..."
                            className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-xs"
                            value={pmsPaymentForm.notes}
                            onChange={e => setPmsPaymentForm({...pmsPaymentForm, notes: e.target.value})}
                          />
                        </div>
                      </div>
                      {(() => {
                        const montoIngresado = Number(pmsPaymentForm.amount) || 0;
                        const proyectadoTotal = totalAbonado + montoIngresado;
                        const esPendiente = selectedBookingForPayments.status === 'Pendiente';
                        const alcanza50 = proyectadoTotal >= Math.round(breakdown.totalCliente * 0.5);
                        
                        let buttonText = '✓ Registrar Abono';
                        let buttonStyles = "w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs uppercase tracking-wider transition-colors active:scale-95 shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer";
                        
                        if (isAddingPayment) {
                          buttonText = 'Registrando...';
                        } else if (esPendiente && alcanza50) {
                          buttonText = '✓ Registrar y Confirmar Reserva';
                          buttonStyles = "w-full py-2.5 bg-[#11d442] hover:bg-[#0fb337] text-white font-extrabold rounded-xl text-xs uppercase tracking-wider transition-all active:scale-95 shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer animate-in fade-in";
                        }
                        
                        return (
                          <button
                            type="button"
                            disabled={isAddingPayment || !pmsPaymentForm.amount || Number(pmsPaymentForm.amount) <= 0}
                            onClick={() => handleAddPmsPayment(selectedBookingForPayments.id)}
                            className={buttonStyles}
                          >
                            {buttonText}
                          </button>
                        );
                      })()}
                    </div>
                    </div>
                  )}

                  {/* SECCIÓN DE COMUNICACIONES DE WHATSAPP (SELLO HUMANO DEL ANFITRIÓN) */}
                  <div className="p-4 bg-emerald-50/50 rounded-2xl border border-emerald-200/70 space-y-3">
                    <h4 className="text-xs font-bold text-emerald-950 uppercase tracking-wider flex items-center gap-1.5">
                      <span>📲 Comunicaciones de WhatsApp (Sello Cercano del Rancho)</span>
                    </h4>
                    <p className="text-xs text-emerald-800">
                      Envía mensajes cálidos y personalizados al huésped ({selectedBookingForPayments.guest_phone || 'Sin teléfono'}) con un solo clic:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {/* Botón 1: Bienvenida */}
                      {selectedBookingForPayments.guest_phone && (() => {
                        const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://ranchocarmelitas.cl';
                        const portalUrl = `${baseUrl}/reserva/${selectedBookingForPayments.id.slice(0, 8)}`;
                        const msg = `¡Hola ${selectedBookingForPayments.guest_name}! Te saludamos de Rancho Carmelitas 🌿🏡. Confirmamos la reserva de la Cabaña ${selectedBookingForPayments.cabin?.name || ''} para el ${new Date(selectedBookingForPayments.check_in).toLocaleDateString('es-ES')} al ${new Date(selectedBookingForPayments.check_out).toLocaleDateString('es-ES')}. Tu estadía está asegurada. Puedes ver tu portal con ubicación GPS y saldo aquí: ${portalUrl}. ¡Quedamos atentos a lo que necesites!`;
                        return (
                          <a
                            href={`https://wa.me/${selectedBookingForPayments.guest_phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(msg)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block"
                          >
                            <button
                              type="button"
                              className="w-full py-2 px-3 bg-[#25D366] hover:bg-[#20bd5a] text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                            >
                              💬 Enviar Bienvenida Cálida
                            </button>
                          </a>
                        );
                      })()}

                      {/* Botón 2: Cobro Saldo Restante */}
                      {selectedBookingForPayments.guest_phone && saldoPendiente > 0 && (() => {
                        const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://ranchocarmelitas.cl';
                        const portalUrl = `${baseUrl}/reserva/${selectedBookingForPayments.id.slice(0, 8)}`;
                        const msg = `¡Hola ${selectedBookingForPayments.guest_name}! Te compartimos el enlace para revisar los detalles y saldar el restante (${formatMoney(saldoPendiente)}) de tu estadía en Rancho Carmelitas: ${portalUrl}. ¡Te esperamos con todo preparado!`;
                        return (
                          <a
                            href={`https://wa.me/${selectedBookingForPayments.guest_phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(msg)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block"
                          >
                            <button
                              type="button"
                              className="w-full py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                            >
                              💳 Enviar Link de Saldo
                            </button>
                          </a>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-gray-150 flex justify-end">
                    <button 
                      type="button" 
                      onClick={() => {
                        setPaymentsModalOpen(false);
                        setSelectedBookingForPayments(null);
                      }}
                      className="px-6 py-2.5 font-bold text-gray-500 bg-gray-100 rounded-xl hover:bg-gray-200 text-xs transition-colors"
                    >
                      Cerrar Panel
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DE CHECK-IN OPERATIVO RESTRICTIVO (PMS FASE 2)                      */}
      {/* ========================================================================= */}
      {checkInModalOpen && selectedBookingForCheckIn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in overflow-y-auto">
          <div className="bg-white rounded-[24px] p-8 w-full max-w-2xl shadow-2xl relative my-8 max-h-[90vh] overflow-y-auto border border-gray-150">
            <button 
              onClick={() => {
                setCheckInModalOpen(false);
                setSelectedBookingForCheckIn(null);
              }}
              className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <h3 className="text-xl font-bold text-gray-900 mb-2 flex items-center gap-1.5">
              🚗 Iniciar Check-In del Huésped
            </h3>
            <p className="text-sm text-gray-500 mb-6">
              Valida la ficha de registro y corrobora el pago del 100% para la cabaña <strong className="text-gray-800">{selectedBookingForCheckIn.cabin?.name || 'Cabaña'}</strong>.
            </p>

            {(() => {
              const breakdown = getBookingBreakdown(selectedBookingForCheckIn);
              let totalAbonado = selectedBookingForCheckIn.booking_payments?.reduce((sum, p) => sum + p.amount, 0) || 0;
              if (totalAbonado === 0 && selectedBookingForCheckIn.payment_amount) {
                totalAbonado = selectedBookingForCheckIn.payment_amount;
              }
              const saldoPendiente = Math.max(0, breakdown.totalCliente - totalAbonado);

              return (
                <div className="space-y-6">
                  {/* Ficha obligatoria de huésped */}
                  <div className="bg-gray-50 p-5 rounded-2xl border border-gray-150 space-y-4">
                    <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1">
                      🪪 Ficha de Registro de Alojamiento (Obligatoria)
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">RUT o Pasaporte *</label>
                        <input
                          type="text"
                          required
                          placeholder="Ej: 12.345.678-9"
                          className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-xs font-semibold"
                          value={checkInForm.guest_rut}
                          onChange={e => setCheckInForm({...checkInForm, guest_rut: formatRut(e.target.value)})}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">Patente de Vehículo</label>
                        <input
                          type="text"
                          placeholder="Ej: ABCD12"
                          className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-xs font-semibold uppercase"
                          value={checkInForm.vehicle_plate}
                          onChange={e => setCheckInForm({...checkInForm, vehicle_plate: e.target.value})}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">Nacionalidad / Ciudad Origen</label>
                        <input
                          type="text"
                          placeholder="Ej: Chilena / Santiago"
                          className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-xs"
                          value={checkInForm.guest_nationality}
                          onChange={e => setCheckInForm({...checkInForm, guest_nationality: e.target.value})}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">Fecha de Nacimiento</label>
                        <input
                          type="date"
                          className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-xs"
                          value={checkInForm.guest_birthdate}
                          onChange={e => setCheckInForm({...checkInForm, guest_birthdate: e.target.value})}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] uppercase font-bold text-gray-500 mb-1">Preferencias y Observaciones</label>
                        <textarea
                          placeholder="Ej: Alérgico a las plumas, prefiere calefacción encendida..."
                          className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-xs min-h-[50px]"
                          value={checkInForm.guest_preferences}
                          onChange={e => setCheckInForm({...checkInForm, guest_preferences: e.target.value})}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Estado Financiero y Restricción de Check-In */}
                  <div className="bg-gray-50 p-5 rounded-2xl border border-gray-150 space-y-4">
                    <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1">
                      💰 Verificación y Cobro de Saldo Restante
                    </h4>
                    <div className="flex justify-between items-center text-sm p-3 bg-white rounded-xl border border-gray-200">
                      <div>
                        <p className="text-xs text-gray-500 font-medium">Saldo Pendiente de Cobro:</p>
                        <p className="text-xl font-bold text-gray-900">{formatMoney(saldoPendiente)}</p>
                      </div>
                      {saldoPendiente === 0 ? (
                        <div className="bg-green-100 text-green-700 px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1">
                          ✓ Pagado 100%
                        </div>
                      ) : (
                        <div className="bg-red-50 text-red-700 border border-red-150 px-3 py-1.5 rounded-xl font-bold text-xs animate-pulse">
                          ⚠️ Cobro Pendiente
                        </div>
                      )}
                    </div>

                    {/* Si tiene saldo pendiente, habilitar formulario de cobro rápido */}
                    {saldoPendiente > 0 && (
                      <div className="bg-white p-4 rounded-xl border border-gray-200/80 space-y-3">
                        <p className="text-xs text-gray-600 font-semibold leading-relaxed">
                          💡 **Pago Requerido:** Deberás cobrar el saldo restante de <strong className="text-gray-900">{formatMoney(saldoPendiente)}</strong> para poder habilitar el check-in en el sistema. Registra el pago a continuación:
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[9px] uppercase font-bold text-gray-500 mb-0.5">Monto Cobrado ($) *</label>
                            <input 
                              type="number"
                              className="w-full px-3 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold"
                              value={pmsPaymentForm.amount}
                              onChange={e => setPmsPaymentForm({...pmsPaymentForm, amount: e.target.value})}
                              placeholder={saldoPendiente.toString()}
                            />
                            <button 
                              type="button" 
                              onClick={() => setPmsPaymentForm({...pmsPaymentForm, amount: saldoPendiente.toString()})}
                              className="text-[9px] text-blue-500 underline font-semibold mt-0.5"
                            >
                              Copiar saldo restante
                            </button>
                          </div>
                          <div>
                            <label className="block text-[9px] uppercase font-bold text-gray-500 mb-0.5">Método de Pago *</label>
                            <select
                              className="w-full px-3 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold"
                              value={pmsPaymentForm.payment_method}
                              onChange={e => setPmsPaymentForm({...pmsPaymentForm, payment_method: e.target.value})}
                            >
                              <option value="Transferencia">Transferencia</option>
                              <option value="Efectivo">Efectivo en Check-in</option>
                              <option value="Tarjeta">Tarjeta de Crédito/Débito</option>
                            </select>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isAddingPayment || !pmsPaymentForm.amount}
                          onClick={async () => {
                            await handleAddPmsPayment(selectedBookingForCheckIn.id);
                          }}
                          className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs uppercase transition-colors"
                        >
                          {isAddingPayment ? 'Registrando Pago...' : '✓ Registrar Pago de Saldo'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Acciones del Check-in */}
                  <div className="pt-4 border-t border-gray-150 flex gap-3">
                    <button
                      type="button"
                      onClick={handlePmsCheckIn}
                      disabled={isProcessingCheckIn || saldoPendiente > 0 || !checkInForm.guest_rut}
                      className={`flex-1 py-3 px-4 rounded-xl font-bold text-sm text-white shadow-md transition-all active:scale-95 flex items-center justify-center gap-1.5 ${
                        saldoPendiente > 0 || !checkInForm.guest_rut
                          ? 'bg-gray-300 text-gray-500 cursor-not-allowed opacity-70'
                          : 'bg-[#11d442] hover:bg-[#0fb337]'
                      }`}
                      title={saldoPendiente > 0 ? 'Falta liquidar el saldo pendiente' : !checkInForm.guest_rut ? 'RUT del huésped requerido' : 'Ingresar Huésped'}
                    >
                      {isProcessingCheckIn ? 'Procesando Check-In...' : '🚗 Completar Check-In & Entregar Cabaña'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCheckInModalOpen(false);
                        setSelectedBookingForCheckIn(null);
                      }}
                      className="px-6 py-3 font-bold text-gray-500 bg-gray-100 rounded-xl hover:bg-gray-200 text-sm"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DE CHECK-OUT OPERATIVO (PMS FASE 2)                                 */}
      {/* ========================================================================= */}
      {checkOutModalOpen && selectedBookingForCheckOut && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-[24px] p-8 w-full max-w-md shadow-2xl relative border border-gray-150">
            <button 
              onClick={() => {
                setCheckOutModalOpen(false);
                setSelectedBookingForCheckOut(null);
              }}
              className="absolute top-6 right-6 text-gray-400 hover:text-gray-600 transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <h3 className="text-xl font-bold text-gray-900 mb-2 flex items-center gap-1.5">
              🔑 Registrar Check-Out
            </h3>
            <p className="text-sm text-gray-500 mb-6 leading-relaxed">
              Confirma la salida física de <strong className="text-gray-800">{selectedBookingForCheckOut.guest_name}</strong> de la cabaña <strong>{selectedBookingForCheckOut.cabin?.name}</strong>.
            </p>

            <div className="space-y-5">
              {/* Checklist de Entrega */}
              <div className="bg-gray-50 p-4 rounded-2xl border border-gray-150 space-y-3">
                <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">📋 Auditoría Física de Salida:</h4>
                <label className="flex items-center gap-3 cursor-pointer py-1 select-none">
                  <input type="checkbox" required className="w-4 h-4 text-blue-600 rounded border-gray-300 cursor-pointer" />
                  <span className="text-xs font-bold text-gray-700">🔑 Llaves de Rancho Carmelitas devueltas</span>
                </label>
                <label className="flex items-center gap-3 cursor-pointer py-1 select-none">
                  <input type="checkbox" required className="w-4 h-4 text-blue-600 rounded border-gray-300 cursor-pointer" />
                  <span className="text-xs font-bold text-gray-700">🔍 Cabaña inspeccionada y sin daños mayores</span>
                </label>
              </div>

              {/* Registro de Observaciones/Daños */}
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">Observaciones, Daños o Pérdidas</label>
                <textarea
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl bg-gray-50 text-xs font-semibold focus:bg-white focus:outline-none min-h-[60px]"
                  placeholder="Ej: Todo en orden, o: Taza de baño trizada..."
                  value={checkOutNotes}
                  onChange={e => setCheckOutNotes(e.target.value)}
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button 
                  onClick={handlePmsCheckOut}
                  disabled={isProcessingCheckOut}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-xl shadow-md transition-all active:scale-95 disabled:opacity-50 text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isProcessingCheckOut ? 'Procesando...' : 'Confirmar Check-Out'}
                </button>
                <button 
                  onClick={() => {
                    setCheckOutModalOpen(false);
                    setSelectedBookingForCheckOut(null);
                  }}
                  disabled={isProcessingCheckOut}
                  className="px-6 py-3 font-bold text-gray-500 bg-gray-100 rounded-xl hover:bg-gray-200 transition-colors text-sm"
                >
                  Volver
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ReservasPage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#11d442]"></div>
      </div>
    }>
      <ReservasContent />
    </Suspense>
  );
}
