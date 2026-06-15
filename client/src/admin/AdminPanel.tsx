import React, { useState, useEffect } from "react";

interface Slot {
  time: string;
  isBooked: boolean;
}

interface Appointment {
  _id: string;
  customerName: string;
  customerPhone: string;
  telegramUsername: string;
  service: string;
  date: string;
  exactTime: string;
  comment: string;
  status: "pending" | "confirmed" | "cancelled" | "completed" | "no_show";
  cancellationReason: string;
  paymentStatus: "unpaid" | "deposit_paid" | "fully_paid";
  depositAmount: number;
  masterId: { _id: string; name: string } | null;
  createdAt: string;
}


interface ServiceItem {
  _id: string;
  name: string;
  duration: number;
  price: number;
  category: "barber" | "beauty" | "tattoo";
}

interface MasterItem {
  _id: string;
  name: string;
  role: string;
  avatar: string;
  services: string[];
  workingHours: { start: string; end: string };
  daysOff: number[];
}

interface BreakItem {
  _id: string;
  masterId: { _id: string; name: string } | null;
  date: string;
  startTime: string;
  endTime: string;
  type: "lunch" | "break" | "sick" | "personal";
}

interface ClientProfile {
  _id: string;
  name: string;
  phone: string;
  telegramUsername: string;
  notes: string;
  visitsCount: number;
  noShowsCount: number;
  totalSpent: number;
  isBlacklisted: boolean;
}

const formatLocalDate = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const AdminPanel: React.FC = () => {
  const [token, setToken] = useState<string | null>(localStorage.getItem("admin_token"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isRegistering, setIsRegistering] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // App data states
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loadingAppts, setLoadingAppts] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sortField, setSortField] = useState<"date" | "createdAt">("date");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  // CRM client profiles states
  const [clients, setClients] = useState<ClientProfile[]>([]);
  const [editingClientNotesId, setEditingClientNotesId] = useState<string | null>(null);
  const [clientNotesText, setClientNotesText] = useState("");

  // Services CRUD states
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [isServiceModalOpen, setIsServiceModalOpen] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [serviceForm, setServiceForm] = useState({
    name: "",
    duration: 30,
    price: 1000,
    category: "barber" as "barber" | "beauty" | "tattoo",
  });

  // Masters CRUD states
  const [masters, setMasters] = useState<MasterItem[]>([]);
  const [isMasterModalOpen, setIsMasterModalOpen] = useState(false);
  const [editingMasterId, setEditingMasterId] = useState<string | null>(null);
  const [masterForm, setMasterForm] = useState({
    name: "",
    role: "",
    avatar: "",
    services: [] as string[],
    workingHours: { start: "09:00", end: "21:00" },
    daysOff: [] as number[],
  });

  // Breaks states
  const [breaks, setBreaks] = useState<BreakItem[]>([]);
  const [isBreakModalOpen, setIsBreakModalOpen] = useState(false);
  const [breakForm, setBreakForm] = useState({
    masterId: "",
    date: formatLocalDate(new Date()),
    startTime: "13:00",
    endTime: "14:00",
    type: "lunch" as "lunch" | "break" | "sick" | "personal",
  });

  // Export Date Range
  const [exportRange, setExportRange] = useState({
    startDate: "",
    endDate: "",
  });

  // Navigation: "appointments" | "services" | "masters" | "breaks" | "crm" | "analytics"
  const [activeTab, setActiveTab] = useState<"appointments" | "services" | "masters" | "breaks" | "crm" | "analytics">(
    (localStorage.getItem("admin_nav_tab") as any) || "appointments"
  );
  // Subtab for appointments: "list" | "calendar"
  const [apptSubTab, setApptSubTab] = useState<"list" | "calendar">("list");

  // Calendar states
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth());
  const [selectedCalDate, setSelectedCalDate] = useState<string>(formatLocalDate(new Date()));

  // Modal / action states
  const [selectedApptForCancel, setSelectedApptForCancel] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  // Reschedule states
  const [rescheduleApptId, setRescheduleApptId] = useState<string | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleTime, setRescheduleTime] = useState("");
  const [rescheduleSlots, setRescheduleSlots] = useState<Slot[]>([]);
  const [loadingRescheduleSlots, setLoadingRescheduleSlots] = useState(false);

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

  useEffect(() => {
    if (token) {
      fetchAppointments();
      fetchServices();
      fetchMasters();
      fetchBreaks();
      fetchClients();
    }
  }, [token]);

  useEffect(() => {
    localStorage.setItem("admin_nav_tab", activeTab);
  }, [activeTab]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccessMsg("");
    try {
      const res = await fetch(`${API_URL}/api/admin/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.token) {
        localStorage.setItem("admin_token", data.token);
        setToken(data.token);
      } else {
        setError(data.error || "Ошибка входа.");
      }
    } catch (err) {
      console.error(err);
      setError("Ошибка подключения.");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccessMsg("");
    try {
      const res = await fetch(`${API_URL}/api/admin/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setSuccessMsg(data.message || "Запрос на регистрацию отправлен.");
        setIsRegistering(false);
      } else {
        setError(data.error || "Ошибка регистрации.");
      }
    } catch (err) {
      console.error(err);
      setError("Ошибка подключения.");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("admin_token");
    setToken(null);
  };

  // FETCHING DATA FUNCTIONS
  const fetchAppointments = async () => {
    setLoadingAppts(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/appointments`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      const data = await res.json() as { appointments: Appointment[] };
      setAppointments(data.appointments || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingAppts(false);
    }
  };

  const fetchServices = async () => {
    try {
      const res = await fetch(`${API_URL}/api/services`);
      if (res.ok) {
        const data = await res.json() as { services: ServiceItem[] };
        setServices(data.services || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchMasters = async () => {
    try {
      const res = await fetch(`${API_URL}/api/masters`);
      if (res.ok) {
        const data = await res.json() as { masters: MasterItem[] };
        setMasters(data.masters || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchBreaks = async () => {
    try {
      const res = await fetch(`${API_URL}/api/admin/breaks`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json() as { breaks: BreakItem[] };
        setBreaks(data.breaks || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchClients = async () => {
    try {
      const res = await fetch(`${API_URL}/api/admin/clients`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json() as { clients: ClientProfile[] };
        setClients(data.clients || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // SERVICES CRUD
  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editingServiceId
      ? `${API_URL}/api/admin/services/${editingServiceId}`
      : `${API_URL}/api/admin/services`;
    const method = editingServiceId ? "PUT" : "POST";

    try {
      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(serviceForm),
      });
      if (res.ok) {
        setIsServiceModalOpen(false);
        setEditingServiceId(null);
        setServiceForm({
          name: "",
          duration: 30,
          price: 1000,
          category: "barber",
        });
        fetchServices();
      } else {
        const err = await res.json() as { error?: string };
        alert(err.error || "Ошибка сохранения услуги");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteService = async (id: string) => {
    if (!window.confirm("Удалить эту услугу?")) return;
    try {
      const res = await fetch(`${API_URL}/api/admin/services/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        fetchServices();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // MASTERS CRUD
  const handleSaveMaster = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editingMasterId
      ? `${API_URL}/api/admin/masters/${editingMasterId}`
      : `${API_URL}/api/admin/masters`;
    const method = editingMasterId ? "PUT" : "POST";

    try {
      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(masterForm),
      });
      if (res.ok) {
        setIsMasterModalOpen(false);
        setEditingMasterId(null);
        setMasterForm({
          name: "",
          role: "",
          avatar: "",
          services: [],
          workingHours: { start: "09:00", end: "21:00" },
          daysOff: [],
        });
        fetchMasters();
      } else {
        const err = await res.json() as { error?: string };
        alert(err.error || "Ошибка сохранения мастера");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteMaster = async (id: string) => {
    if (!window.confirm("Удалить этого мастера? Все его перерывы будут также удалены.")) return;
    try {
      const res = await fetch(`${API_URL}/api/admin/masters/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        fetchMasters();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // BREAKS CRUD
  const handleSaveBreak = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!breakForm.masterId) {
      alert("Выберите мастера!");
      return;
    }
    try {
      const res = await fetch(`${API_URL}/api/admin/breaks`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(breakForm),
      });
      if (res.ok) {
        setIsBreakModalOpen(false);
        setBreakForm({
          masterId: "",
          date: formatLocalDate(new Date()),
          startTime: "13:00",
          endTime: "14:00",
          type: "lunch",
        });
        fetchBreaks();
      } else {
        const err = await res.json() as { error?: string };
        alert(err.error || "Ошибка сохранения перерыва");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteBreak = async (id: string) => {
    if (!window.confirm("Удалить этот перерыв?")) return;
    try {
      const res = await fetch(`${API_URL}/api/admin/breaks/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        fetchBreaks();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // CRM OPERATIONS
  const handleSaveNotes = async (id: string) => {
    try {
      const res = await fetch(`${API_URL}/api/admin/clients/${id}/notes`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ notes: clientNotesText }),
      });
      if (res.ok) {
        setEditingClientNotesId(null);
        setClients((prev) =>
          prev.map((c) => (c._id === id ? { ...c, notes: clientNotesText } : c))
        );
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleBlacklist = async (id: string, isBlacklisted: boolean) => {
    try {
      const res = await fetch(`${API_URL}/api/admin/clients/${id}/blacklist`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ isBlacklisted }),
      });
      if (res.ok) {
        setClients((prev) =>
          prev.map((c) => (c._id === id ? { ...c, isBlacklisted } : c))
        );
      }
    } catch (err) {
      console.error(err);
    }
  };

  // APPOINTMENTS ACTIONS
  const updateStatus = async (
    id: string,
    status: "confirmed" | "cancelled" | "completed" | "no_show",
    reason?: string
  ) => {
    setActionLoadingId(id);
    try {
      const res = await fetch(`${API_URL}/api/admin/appointments/${id}/status`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status, cancellationReason: reason }),
      });
      if (res.ok) {
        setAppointments((prev) =>
          prev.map((a) => (a._id === id ? { ...a, status, cancellationReason: reason || "" } : a))
        );
        setSelectedApptForCancel(null);
        setCancelReason("");
        // Reload CRM to reflect stats
        fetchClients();
      } else {
        const err = await res.json() as { error?: string };
        alert(err.error || "Ошибка смены статуса");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoadingId(null);
    }
  };

  // Reschedule Slots Load
  useEffect(() => {
    if (!rescheduleApptId || !rescheduleDate) return;
    const appt = appointments.find((a) => a._id === rescheduleApptId);
    if (!appt) return;

    const fetchRescheduleSlots = async () => {
      setLoadingRescheduleSlots(true);
      try {
        const res = await fetch(
          `${API_URL}/api/slots?date=${rescheduleDate}&service=${encodeURIComponent(
            appt.service
          )}&masterId=${appt.masterId ? appt.masterId._id : "any"}`
        );
        if (res.ok) {
          const data = (await res.json()) as { slots: Slot[] };
          setRescheduleSlots(data.slots);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingRescheduleSlots(false);
      }
    };
    fetchRescheduleSlots();
  }, [rescheduleApptId, rescheduleDate, API_URL, appointments]);

  const handleReschedule = async (id: string, date: string, exactTime: string) => {
    if (!date || !exactTime) return;
    setActionLoadingId(id);
    try {
      const res = await fetch(`${API_URL}/api/admin/appointments/${id}/reschedule`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ date, exactTime }),
      });
      if (res.ok) {
        setAppointments((prev) =>
          prev.map((a) => (a._id === id ? { ...a, date, exactTime } : a))
        );
        setRescheduleApptId(null);
        setRescheduleDate("");
        setRescheduleTime("");
      } else {
        const err = await res.json() as { error?: string };
        alert(err.error || "Ошибка при переносе");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoadingId(null);
    }
  };

  // Financial mappings
  const getServicePrice = (serviceName: string): number => {
    const found = services.find((s) => s.name === serviceName);
    return found ? found.price : 1000;
  };

  // Appointment filtering
  const filteredAppointments = appointments
    .filter((appt) => {
      const matchesStatus = statusFilter === 'all' ? true : appt.status === statusFilter;
      const matchesSearch =
        appt.customerName.toLowerCase().includes(search.toLowerCase()) ||
        appt.customerPhone.includes(search) ||
        (appt.telegramUsername && appt.telegramUsername.toLowerCase().includes(search.toLowerCase())) ||
        appt.service.toLowerCase().includes(search.toLowerCase());
      return matchesStatus && matchesSearch;
    })
    .sort((a, b) => {
      const aVal = sortField === 'date' ? a.date : a.createdAt;
      const bVal = sortField === 'date' ? b.date : b.createdAt;
      if (aVal < bVal) return sortDirection === 'asc' ? -1 : 1;
      if (aVal > bVal) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });

  // Statistics calculation
  const stats = {
    total: appointments.length,
    pending: appointments.filter((a) => a.status === "pending").length,
    confirmed: appointments.filter((a) => a.status === "confirmed").length,
    completed: appointments.filter((a) => a.status === "completed").length,
    cancelled: appointments.filter((a) => a.status === "cancelled").length,
    no_show: appointments.filter((a) => a.status === "no_show").length,
  };

  const completedRevenue = appointments
    .filter((a) => a.status === "completed")
    .reduce((sum, a) => sum + getServicePrice(a.service), 0);

  const pendingRevenue = appointments
    .filter((a) => a.status === "confirmed" || a.status === "pending")
    .reduce((sum, a) => sum + getServicePrice(a.service), 0);

  const cancelledLoss = appointments
    .filter((a) => a.status === "cancelled" || a.status === "no_show")
    .reduce((sum, a) => sum + getServicePrice(a.service), 0);

  const totalCompletedOrCancelled = stats.completed + stats.cancelled + stats.no_show;
  const noShowRate = totalCompletedOrCancelled > 0
    ? Math.round(((stats.cancelled + stats.no_show) / totalCompletedOrCancelled) * 100)
    : 0;

  // Chart daily activity line
  const last7Days = Array.from({ length: 7 })
    .map((_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - i);
      return formatLocalDate(d);
    })
    .reverse();

  const dailyData = last7Days.map((date) => {
    const dayAppts = appointments.filter((a) => a.date === date);
    return {
      date: date.substring(5),
      completed: dayAppts.filter((a) => a.status === "completed").length,
      cancelled: dayAppts.filter((a) => a.status === "cancelled" || a.status === "no_show").length,
    };
  });

  const maxVal = Math.max(...dailyData.map((d) => Math.max(d.completed, d.cancelled)), 5);

  const pointsCompleted = dailyData
    .map((d, idx) => `${50 + idx * 65},${140 - (d.completed / maxVal) * 100}`)
    .join(" ");

  const pointsCancelled = dailyData
    .map((d, idx) => `${50 + idx * 65},${140 - (d.cancelled / maxVal) * 100}`)
    .join(" ");

  const popularServices = Object.values(
    appointments.reduce((acc, appt) => {
      if (!acc[appt.service]) {
        acc[appt.service] = { name: appt.service, count: 0 };
      }
      acc[appt.service].count++;
      return acc;
    }, {} as Record<string, { name: string; count: number }>)
  ).sort((a, b) => b.count - a.count);

  // Export report handler
  const handleExportCSV = () => {
    const { startDate, endDate } = exportRange;
    const url = `${API_URL}/api/admin/export/csv?startDate=${startDate}&endDate=${endDate}`;
    
    // Download file
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `report.csv`);
    // Pass Bearer header via a virtual form or simply use standard window open with token or since it's admin,
    // we can fetch it first and create an object URL!
    // This is much safer as it passes the JWT token correctly in headers!
    fetch(url, {
      headers: { Authorization: `Bearer ${token}` }
    })
    .then(res => res.blob())
    .then(blob => {
      const fileUrl = window.URL.createObjectURL(blob);
      link.href = fileUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    })
    .catch(err => console.error("Export error:", err));
  };

  // Calendar rendering helpers
  const monthsRu = [
    "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
    "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"
  ];
  const weekdaysRu = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

  const prevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((prev) => prev - 1);
    } else {
      setCurrentMonth((prev) => prev - 1);
    }
  };

  const nextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear((prev) => prev + 1);
    } else {
      setCurrentMonth((prev) => prev + 1);
    }
  };

  const days = Array.from(
    { length: new Date(currentYear, currentMonth + 1, 0).getDate() },
    (_, i) => i + 1
  );
  const offset = (new Date(currentYear, currentMonth, 1).getDay() + 6) % 7;

  const appointmentsOnCalDate = appointments
    .filter((a) => a.date === selectedCalDate)
    .sort((a, b) => a.exactTime.localeCompare(b.exactTime));

  if (!token) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-zinc-900/60 backdrop-blur-xl rounded-3xl p-8 border border-zinc-800/80 shadow-2xl relative overflow-hidden">
          <div className="absolute -top-10 -right-10 w-32 h-32 bg-amber-500/10 rounded-full blur-2xl"></div>

          <div className="text-center mb-8">
            <div className="w-16 h-1 bg-amber-500 mx-auto mb-4 rounded-full"></div>
            <h1 className="text-3xl font-extrabold tracking-wide bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 bg-clip-text text-transparent">
              BARBERFLOW
            </h1>
            <p className="text-zinc-500 text-xs uppercase tracking-widest mt-1">Административная панель</p>
          </div>

          {error && (
            <div className="bg-red-500/10 border border-red-500/30 text-red-400 text-sm rounded-xl p-3 mb-6 text-center">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm rounded-xl p-3 mb-6 text-center">
              {successMsg}
            </div>
          )}

          <form onSubmit={isRegistering ? handleRegister : handleLogin} className="space-y-6">
            <div>
              <label className="block text-zinc-400 text-xs font-bold uppercase tracking-wider mb-2">
                Email
              </label>
              <input
                type="email"
                required
                placeholder="admin@example.com"
                className="w-full bg-black/40 border border-zinc-800 focus:border-amber-500/60 rounded-xl px-4 py-3 text-white outline-none transition duration-300 focus:ring-2 focus:ring-amber-500/20"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-zinc-400 text-xs font-bold uppercase tracking-wider mb-2">
                Пароль
              </label>
              <input
                type="password"
                required
                placeholder="••••••••"
                className="w-full bg-black/40 border border-zinc-800 focus:border-amber-500/60 rounded-xl px-4 py-3 text-white outline-none transition duration-300 focus:ring-2 focus:ring-amber-500/20"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-bold py-3.5 rounded-xl transition-all duration-300 uppercase tracking-wider text-xs shadow-lg cursor-pointer flex items-center justify-center"
            >
              {loading ? "Обработка..." : isRegistering ? "Зарегистрироваться" : "Войти"}
            </button>
            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setIsRegistering(!isRegistering);
                  setError("");
                  setSuccessMsg("");
                }}
                className="text-zinc-500 text-xs hover:text-amber-500 transition underline underline-offset-4"
              >
                {isRegistering ? "Уже есть аккаунт? Войти" : "Нет аккаунта? Зарегистрироваться"}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-4 sm:p-6 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-zinc-900/30 border border-zinc-800/80 p-5 rounded-2xl">
          <div>
            <h1 className="text-2xl font-extrabold bg-gradient-to-r from-amber-400 to-amber-600 bg-clip-text text-transparent">
              BARBERFLOW BUSINESS
            </h1>
            <p className="text-zinc-500 text-xs uppercase tracking-widest mt-1">Панель управления салоном</p>
          </div>
          <button
            onClick={handleLogout}
            className="px-4 py-2 bg-zinc-850 hover:bg-zinc-800 text-zinc-300 rounded-xl text-sm font-semibold transition cursor-pointer hover:text-white border border-zinc-800"
          >
            Выйти
          </button>
        </div>

        {/* Global Statistics Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="bg-zinc-900/30 border border-zinc-850 p-4 rounded-xl">
            <span className="text-zinc-500 text-[10px] font-bold uppercase tracking-wider block">Записей всего</span>
            <span className="text-2xl font-black text-white mt-1 block">{stats.total}</span>
          </div>
          <div className="bg-zinc-900/30 border border-amber-500/20 p-4 rounded-xl">
            <span className="text-amber-500/70 text-[10px] font-bold uppercase tracking-wider block">Ожидают</span>
            <span className="text-2xl font-black text-amber-500 mt-1 block">{stats.pending}</span>
          </div>
          <div className="bg-zinc-900/30 border border-emerald-500/20 p-4 rounded-xl">
            <span className="text-emerald-500/70 text-[10px] font-bold uppercase tracking-wider block">Подтверждено</span>
            <span className="text-2xl font-black text-emerald-500 mt-1 block">{stats.confirmed}</span>
          </div>
          <div className="bg-zinc-900/30 border border-blue-500/20 p-4 rounded-xl">
            <span className="text-blue-500/70 text-[10px] font-bold uppercase tracking-wider block">Завершено</span>
            <span className="text-2xl font-black text-blue-500 mt-1 block">{stats.completed}</span>
          </div>
          <div className="bg-zinc-900/30 border border-red-500/20 p-4 rounded-xl">
            <span className="text-red-500/70 text-[10px] font-bold uppercase tracking-wider block">Отмены (Неявки)</span>
            <span className="text-2xl font-black text-red-550 mt-1 block">{stats.cancelled + stats.no_show}</span>
          </div>
        </div>

        {/* Primary Navigation Tabs */}
        <div className="flex overflow-x-auto whitespace-nowrap border-b border-zinc-800 bg-zinc-900/10 p-1 rounded-xl">
          {[
            { id: "appointments", label: "📅 Записи" },
            { id: "services", label: "✂️ Услуги" },
            { id: "masters", label: "👥 Мастера" },
            { id: "breaks", label: "☕ Перерывы" },
            { id: "crm", label: "👥 CRM Клиенты" },
            { id: "analytics", label: "📊 Аналитика & Отчеты" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as any)}
              className={`px-5 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition cursor-pointer ${
                activeTab === t.id
                  ? "bg-amber-500 text-black shadow-md font-extrabold"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* TAB 1: APPOINTMENTS VIEW */}
        {activeTab === "appointments" && (
          <div className="space-y-4">
            <div className="flex gap-2 border-b border-zinc-900 pb-2">
              <button
                onClick={() => setApptSubTab("list")}
                className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
                  apptSubTab === "list" ? "bg-zinc-800 text-white" : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                📋 Список
              </button>
              <button
                onClick={() => setApptSubTab("calendar")}
                className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
                  apptSubTab === "calendar" ? "bg-zinc-800 text-white" : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                📅 Календарь
              </button>
            </div>

            {apptSubTab === "list" ? (
              <div className="space-y-4">
                {/* Filters & Search */}
                <div className="flex flex-col md:flex-row gap-3 justify-between items-center bg-zinc-900/20 p-4 rounded-xl border border-zinc-850">
                  <div className="flex flex-wrap gap-1.5 w-full md:w-auto">
                    {['all', 'pending', 'confirmed', 'completed', 'cancelled', 'no_show'].map((filter) => (
                      <button
                        key={filter}
                        onClick={() => setStatusFilter(filter)}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition cursor-pointer ${
                          statusFilter === filter ? 'bg-amber-500 text-black font-extrabold' : 'bg-zinc-900 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {filter === 'all' ? 'Все' : filter === 'pending' ? 'Ожидают' : filter === 'confirmed' ? 'Одобрено' : filter === 'completed' ? 'Завершено' : filter === 'cancelled' ? 'Отменено' : 'Неявка'}
                      </button>
                    ))}
                    {/* Sorting controls */}
                    <div className="flex items-center gap-2 ml-4">
                      <label className="text-xs text-zinc-400">Сортировать по:</label>
                      <select
                        value={sortField}
                        onChange={(e) => setSortField(e.target.value as any)}
                        className="bg-zinc-800 text-zinc-200 rounded px-2 py-1 text-xs"
                      >
                        <option value="date">Дата записи</option>
                        <option value="createdAt">Дата бронирования</option>
                      </select>
                      <button
                        onClick={() => setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                        className="text-xs text-zinc-400 underline"
                      >
                        {sortDirection === 'asc' ? '↑' : '↓'}
                      </button>
                    </div>

                  </div>
                  <input
                    type="text"
                    placeholder="Поиск по имени, телефону..."
                    className="w-full md:max-w-xs bg-black/40 border border-zinc-800 rounded-lg px-4 py-2 text-sm outline-none focus:border-amber-500/50"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>

                {loadingAppts ? (
                  <div className="text-center py-10 text-zinc-500">Загрузка...</div>
                ) : filteredAppointments.length === 0 ? (
                  <div className="text-center py-10 text-zinc-500 bg-zinc-900/10 border border-zinc-850 rounded-xl">Ничего не найдено</div>
                ) : (
                  <div className="grid gap-3">
                    {filteredAppointments.map((appt) => (
                      <AppointmentCard
                        key={appt._id}
                        appt={appt}
                        actionLoadingId={actionLoadingId}
                        updateStatus={updateStatus}
                        setSelectedApptForCancel={setSelectedApptForCancel}
                        openRescheduleModal={(id, d, t) => {
                          setRescheduleApptId(id);
                          setRescheduleDate(d);
                          setRescheduleTime(t);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            ) : (
              // Calendar Grid Sub-tab
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start animate-fade-in">
                <div className="lg:col-span-2 bg-zinc-900/30 border border-zinc-850 rounded-2xl p-5 space-y-4">
                  <div className="flex justify-between items-center">
                    <h2 className="text-lg font-bold">{monthsRu[currentMonth]} {currentYear}</h2>
                    <div className="flex gap-1.5">
                      <button onClick={prevMonth} className="px-3 py-1 bg-zinc-800 rounded hover:bg-zinc-700">◀</button>
                      <button onClick={nextMonth} className="px-3 py-1 bg-zinc-800 rounded hover:bg-zinc-700">▶</button>
                    </div>
                  </div>
                  <div className="grid grid-cols-7 gap-1.5 text-center">
                    {weekdaysRu.map((day) => (
                      <div key={day} className="text-zinc-500 text-xs font-bold py-1.5 uppercase">{day}</div>
                    ))}
                    {Array.from({ length: offset }).map((_, idx) => (
                      <div key={`empty-${idx}`} className="aspect-square bg-zinc-950/20 border border-transparent rounded-lg"></div>
                    ))}
                    {days.map((dayNum) => {
                      const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
                      const dayAppts = appointments.filter((a) => a.date === dateStr);
                      const isSelected = selectedCalDate === dateStr;
                      const p = dayAppts.filter(a => a.status === "pending").length;
                      const c = dayAppts.filter(a => a.status === "confirmed").length;

                      return (
                        <button
                          key={`day-${dayNum}`}
                          onClick={() => setSelectedCalDate(dateStr)}
                          className={`aspect-square flex flex-col justify-between p-1.5 rounded-lg border transition cursor-pointer ${
                            isSelected ? "bg-amber-500/10 border-amber-500" : dayAppts.length > 0 ? "bg-zinc-900/80 border-zinc-800 hover:border-zinc-750" : "bg-zinc-950/30 border-zinc-900"
                          }`}
                        >
                          <span className={`text-xs font-bold w-full text-right ${isSelected ? "text-amber-500" : "text-zinc-400"}`}>{dayNum}</span>
                          <div className="flex gap-0.5 justify-center w-full mt-1">
                            {p > 0 && <span className="w-1.5 h-1.5 bg-amber-500 rounded-full" />}
                            {c > 0 && <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />}
                            {dayAppts.length - p - c > 0 && <span className="w-1.5 h-1.5 bg-zinc-600 rounded-full" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Calendar Details Sidebar */}
                <div className="bg-zinc-900/30 border border-zinc-850 rounded-2xl p-5 space-y-4 min-h-[400px]">
                  <h3 className="font-bold text-base">Записи на {selectedCalDate}</h3>
                  {appointmentsOnCalDate.length === 0 ? (
                    <div className="text-zinc-500 text-center py-10 text-sm">Нет записей на этот день</div>
                  ) : (
                    <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
                      {appointmentsOnCalDate.map((appt) => (
                        <div key={appt._id} className="bg-zinc-950/60 border border-zinc-850 p-4 rounded-xl space-y-2 relative">
                          <div className="flex justify-between items-center">
                            <span className="text-xs font-extrabold text-amber-500">⏱️ {appt.exactTime}</span>
                            <span className={`text-[9px] px-2 py-0.5 rounded font-extrabold uppercase border ${appt.status === "confirmed" ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" : appt.status === "pending" ? "bg-amber-500/10 text-amber-400 border-amber-500/20" : "bg-zinc-800 text-zinc-500 border-transparent"}`}>
                              {appt.status}
                            </span>
                          </div>
                          <div>
                            <h4 className="text-xs font-bold text-zinc-100">{appt.customerName}</h4>
                            <p className="text-[10px] text-zinc-400 mt-0.5">✂️ {appt.service} | 👤 Мастер: {appt.masterId ? appt.masterId.name : "Любой"}</p>
                          </div>
                          <div className="flex gap-1.5 pt-1">
                            {appt.status === "pending" && (
                              <button onClick={() => updateStatus(appt._id, "confirmed")} className="flex-1 py-1 bg-emerald-600 text-black text-[9px] font-bold rounded uppercase">Одобрить</button>
                            )}
                            {appt.status === "confirmed" && (
                              <button onClick={() => updateStatus(appt._id, "completed")} className="flex-1 py-1 bg-blue-600 text-white text-[9px] font-bold rounded uppercase">Выполнено</button>
                            )}
                            {(appt.status === "pending" || appt.status === "confirmed") && (
                              <button onClick={() => setSelectedApptForCancel(appt._id)} className="flex-1 py-1 bg-zinc-800 text-red-400 text-[9px] font-bold rounded uppercase border border-zinc-700">Отклонить</button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: SERVICES MANAGEMENT */}
        {activeTab === "services" && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold">Список предоставляемых услуг</h2>
              <button
                onClick={() => {
                  setEditingServiceId(null);
                  setServiceForm({
                    name: "",
                    duration: 30,
                    price: 1000,
                    category: "barber",
                  });
                  setIsServiceModalOpen(true);
                }}
                className="px-4 py-2 bg-amber-500 text-black font-bold text-xs rounded-xl hover:bg-amber-400 transition"
              >
                + Добавить услугу
              </button>
            </div>

            <div className="overflow-hidden border border-zinc-850 rounded-xl bg-zinc-900/10">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-zinc-900/50 border-b border-zinc-800 text-zinc-400 text-xs uppercase tracking-wider">
                    <th className="p-4">Название</th>
                    <th className="p-4">Длительность</th>
                    <th className="p-4">Стоимость</th>
                    <th className="p-4">Категория</th>
                    <th className="p-4 text-right">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-850">
                  {services.map((s) => (
                    <tr key={s._id} className="hover:bg-zinc-900/20">
                      <td className="p-4 font-bold text-white">
                        <div>{s.name}</div>
                      </td>
                      <td className="p-4 text-zinc-300">{s.duration} минут</td>
                      <td className="p-4 text-zinc-300">{s.price}₽</td>
                      <td className="p-4 text-zinc-500 capitalize">{s.category}</td>
                      <td className="p-4 text-right flex justify-end gap-2">
                        <button
                          onClick={() => {
                            setEditingServiceId(s._id);
                            setServiceForm({
                              name: s.name,
                              duration: s.duration,
                              price: s.price,
                              category: s.category,
                            });
                            setIsServiceModalOpen(true);
                          }}
                          className="px-2.5 py-1 bg-zinc-800 border border-zinc-700 text-zinc-300 rounded hover:text-white text-xs"
                        >
                          Изменить
                        </button>
                        <button
                          onClick={() => handleDeleteService(s._id)}
                          className="px-2.5 py-1 bg-zinc-900 border border-zinc-800 text-rose-500 rounded hover:bg-rose-950/20 text-xs"
                        >
                          Удалить
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: MASTERS MANAGEMENT */}
        {activeTab === "masters" && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold">Специалисты салона</h2>
              <button
                onClick={() => {
                  setEditingMasterId(null);
                  setMasterForm({
                    name: "",
                    role: "",
                    avatar: "",
                    services: [],
                    workingHours: { start: "09:00", end: "21:00" },
                    daysOff: [],
                  });
                  setIsMasterModalOpen(true);
                }}
                className="px-4 py-2 bg-amber-500 text-black font-bold text-xs rounded-xl hover:bg-amber-400 transition"
              >
                + Добавить мастера
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {masters.map((m) => (
                <div key={m._id} className="bg-zinc-900/30 border border-zinc-850 p-5 rounded-2xl flex flex-col justify-between hover:border-zinc-700 transition">
                  <div className="flex items-start gap-4">
                    {m.avatar ? (
                      <img src={m.avatar} alt={m.name} className="w-12 h-12 rounded-full object-cover border border-zinc-800" />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-500 font-bold">{m.name[0]}</div>
                    )}
                    <div className="overflow-hidden">
                      <h3 className="font-bold text-white text-base">{m.name}</h3>
                      <p className="text-xs text-amber-500">{m.role}</p>
                      <p className="text-[10px] text-zinc-500 mt-1.5 flex gap-1.5 flex-wrap">
                        <span className="bg-black/30 px-1.5 py-0.5 rounded border border-zinc-800">⏱️ {m.workingHours.start} - {m.workingHours.end}</span>
                        <span className="bg-black/30 px-1.5 py-0.5 rounded border border-zinc-800">☕ Выходные: {m.daysOff.join(", ")}</span>
                      </p>
                      <div className="mt-3 flex flex-wrap gap-1">
                        {m.services.map((srv, idx) => (
                          <span key={idx} className="bg-zinc-900 text-zinc-400 border border-zinc-800 px-2 py-0.5 rounded text-[9px]">{srv}</span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 border-t border-zinc-850/60 pt-4 mt-4">
                    <button
                      onClick={() => {
                        setEditingMasterId(m._id);
                        setMasterForm({
                          name: m.name,
                          role: m.role,
                          avatar: m.avatar,
                          services: m.services,
                          workingHours: m.workingHours,
                          daysOff: m.daysOff,
                        });
                        setIsMasterModalOpen(true);
                      }}
                      className="px-3 py-1.5 bg-zinc-800 border border-zinc-700 text-zinc-300 rounded-lg hover:text-white text-xs"
                    >
                      Изменить
                    </button>
                    <button
                      onClick={() => handleDeleteMaster(m._id)}
                      className="px-3 py-1.5 bg-zinc-900 border border-zinc-800 text-rose-500 rounded-lg hover:bg-rose-950/20 text-xs"
                    >
                      Удалить
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: BREAKS MANAGEMENT */}
        {activeTab === "breaks" && (
          <div className="space-y-4 animate-fade-in">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold">Расписание перерывов и больничных</h2>
              <button
                onClick={() => setIsBreakModalOpen(true)}
                className="px-4 py-2 bg-amber-500 text-black font-bold text-xs rounded-xl hover:bg-amber-400 transition"
              >
                + Заблокировать время
              </button>
            </div>

            <div className="overflow-hidden border border-zinc-850 rounded-xl bg-zinc-900/10">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-zinc-900/50 border-b border-zinc-800 text-zinc-400 text-xs uppercase">
                    <th className="p-4">Мастер</th>
                    <th className="p-4">Дата</th>
                    <th className="p-4">Время</th>
                    <th className="p-4">Тип блокировки</th>
                    <th className="p-4 text-right">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-850">
                  {breaks.map((b) => (
                    <tr key={b._id} className="hover:bg-zinc-900/20">
                      <td className="p-4 font-bold text-white">{b.masterId ? b.masterId.name : "Удаленный мастер"}</td>
                      <td className="p-4 text-zinc-300">{b.date}</td>
                      <td className="p-4 text-zinc-300">{b.startTime} - {b.endTime}</td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border capitalize ${b.type === "lunch" ? "bg-amber-500/10 text-amber-400 border-amber-500/20" : b.type === "sick" ? "bg-red-500/10 text-red-400 border-red-500/20" : "bg-zinc-800 text-zinc-400 border-transparent"}`}>
                          {b.type === "lunch" ? "Обед" : b.type === "sick" ? "Больничный" : b.type === "personal" ? "Личное" : "Перерыв"}
                        </span>
                      </td>
                      <td className="p-4 text-right">
                        <button
                          onClick={() => handleDeleteBreak(b._id)}
                          className="px-2.5 py-1 bg-zinc-900 border border-zinc-800 text-rose-500 rounded hover:bg-rose-950/20 text-xs"
                        >
                          Удалить
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 5: CRM CLIENTS */}
        {activeTab === "crm" && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold">База клиентов (CRM)</h2>
            <div className="overflow-hidden border border-zinc-850 rounded-xl bg-zinc-900/10">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-zinc-900/50 border-b border-zinc-800 text-zinc-400 text-xs uppercase tracking-wider">
                    <th className="p-4">Имя клиента</th>
                    <th className="p-4">Телефон</th>
                    <th className="p-4">Визиты / Неявки</th>
                    <th className="p-4">Сумма расходов</th>
                    <th className="p-4">Заметки</th>
                    <th className="p-4 text-right">Статус доступа</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-850">
                  {clients.map((c) => (
                    <tr key={c._id} className={`hover:bg-zinc-900/20 ${c.isBlacklisted ? "bg-red-950/5" : ""}`}>
                      <td className="p-4">
                        <div className="font-bold text-white flex items-center gap-2">
                          {c.name}
                          {c.isBlacklisted && <span className="px-1.5 py-0.5 rounded bg-red-650 text-white text-[8px] uppercase">БАН</span>}
                        </div>
                        {c.telegramUsername && <span className="text-[10px] text-sky-400">@{c.telegramUsername}</span>}
                      </td>
                      <td className="p-4 text-zinc-400 font-mono text-xs">{c.phone}</td>
                      <td className="p-4 text-zinc-300 font-bold text-xs">
                        {c.visitsCount} визитов <span className="text-zinc-600">/</span> <span className="text-red-400">{c.noShowsCount} неявок</span>
                      </td>
                      <td className="p-4 text-zinc-300 font-bold text-xs">{c.totalSpent}₽</td>
                      <td className="p-4 text-xs text-zinc-400 max-w-xs truncate">
                        {editingClientNotesId === c._id ? (
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={clientNotesText}
                              onChange={(e) => setClientNotesText(e.target.value)}
                              className="bg-black border border-zinc-800 rounded px-2 py-1 text-xs text-white"
                            />
                            <button onClick={() => handleSaveNotes(c._id)} className="text-emerald-500 hover:text-emerald-400">Save</button>
                            <button onClick={() => setEditingClientNotesId(null)} className="text-zinc-500">Cancel</button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="truncate block flex-1">{c.notes || "—"}</span>
                            <button
                              onClick={() => {
                                setEditingClientNotesId(c._id);
                                setClientNotesText(c.notes || "");
                              }}
                              className="text-amber-500 hover:text-amber-400 text-[10px] flex-shrink-0"
                            >
                              ✏️
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="p-4 text-right">
                        <button
                          onClick={() => handleToggleBlacklist(c._id, !c.isBlacklisted)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                            c.isBlacklisted
                              ? "bg-zinc-800 text-white border border-zinc-700 hover:border-zinc-500"
                              : "bg-red-950/20 text-red-400 hover:bg-red-950/40 border border-red-900/30"
                          }`}
                        >
                          {c.isBlacklisted ? "Разблокировать" : "Заблокировать"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 6: ANALYTICS & CSV REPORTS */}
        {activeTab === "analytics" && (
          <div className="space-y-6">
            
            {/* Financial analytics */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="bg-zinc-900/40 border border-emerald-500/30 p-5 rounded-2xl flex flex-col justify-between shadow-lg relative overflow-hidden">
                <div className="absolute right-4 top-4 text-2xl opacity-20">💰</div>
                <span className="text-zinc-500 text-xs font-bold uppercase tracking-wider">Выручка за визиты</span>
                <span className="text-2xl font-black text-emerald-500 mt-2">{completedRevenue}₽</span>
              </div>
              <div className="bg-zinc-900/40 border border-amber-500/30 p-5 rounded-2xl flex flex-col justify-between shadow-lg relative overflow-hidden">
                <div className="absolute right-4 top-4 text-2xl opacity-20">⏳</div>
                <span className="text-zinc-500 text-xs font-bold uppercase tracking-wider">Ожидаемая выручка</span>
                <span className="text-2xl font-black text-amber-500 mt-2">{pendingRevenue}₽</span>
              </div>
              <div className="bg-zinc-900/40 border border-red-500/30 p-5 rounded-2xl flex flex-col justify-between shadow-lg relative overflow-hidden">
                <div className="absolute right-4 top-4 text-2xl opacity-20">🚫</div>
                <span className="text-zinc-500 text-xs font-bold uppercase tracking-wider">Потери от неявок</span>
                <span className="text-2xl font-black text-red-500 mt-2">{cancelledLoss}₽</span>
              </div>
              <div className="bg-zinc-900/40 border border-zinc-700/50 p-5 rounded-2xl flex flex-col justify-between shadow-lg relative overflow-hidden">
                <div className="absolute right-4 top-4 text-2xl opacity-20">📉</div>
                <span className="text-zinc-500 text-xs font-bold uppercase tracking-wider">Процент неявок</span>
                <span className="text-2xl font-black text-white mt-2">{noShowRate}%</span>
              </div>
            </div>

            {/* CSV Export Panel */}
            <div className="bg-zinc-900/30 border border-zinc-850 p-6 rounded-2xl shadow-xl space-y-4">
              <div>
                <h3 className="text-base font-bold text-white">Экспорт отчетов по записям</h3>
                <p className="text-zinc-500 text-xs mt-0.5">Выберите диапазон дат для формирования Excel/CSV таблицы визитов</p>
              </div>
              <div className="flex flex-col sm:flex-row items-end gap-3 max-w-xl">
                <div className="flex-1 w-full">
                  <label className="block text-zinc-500 text-[10px] uppercase font-bold mb-1">C даты</label>
                  <input
                    type="date"
                    className="w-full bg-black/40 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white"
                    value={exportRange.startDate}
                    onChange={(e) => setExportRange({ ...exportRange, startDate: e.target.value })}
                  />
                </div>
                <div className="flex-1 w-full">
                  <label className="block text-zinc-500 text-[10px] uppercase font-bold mb-1">По дату</label>
                  <input
                    type="date"
                    className="w-full bg-black/40 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white"
                    value={exportRange.endDate}
                    onChange={(e) => setExportRange({ ...exportRange, endDate: e.target.value })}
                  />
                </div>
                <button
                  onClick={handleExportCSV}
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold rounded-lg uppercase tracking-wider shadow cursor-pointer w-full sm:w-auto"
                >
                  Скачать CSV
                </button>
              </div>
            </div>

            {/* Graphs grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Activity Dynamics */}
              <div className="bg-zinc-900/30 border border-zinc-850 p-5 rounded-2xl shadow-xl space-y-3">
                <h3 className="text-sm font-bold">Активность за неделю (визиты / неявки)</h3>
                <svg viewBox="0 0 460 180" className="w-full overflow-visible">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <line key={idx} x1="45" y1={40 + idx * 33.3} x2="450" y2={40 + idx * 33.3} stroke="#27272a" strokeDasharray="4 4" />
                  ))}
                  <text x="35" y="44" fill="#71717a" fontSize="10" textAnchor="end">{Math.round(maxVal)}</text>
                  <text x="35" y="144" fill="#71717a" fontSize="10" textAnchor="end">0</text>
                  
                  <polyline fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={pointsCompleted} />
                  <polyline fill="none" stroke="#ef4444" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={pointsCancelled} />

                  {dailyData.map((d, idx) => (
                    <g key={idx}>
                      {d.completed > 0 && <circle cx={50 + idx * 65} cy={140 - (d.completed / maxVal) * 100} r="3" fill="#10b981" />}
                      {d.cancelled > 0 && <circle cx={50 + idx * 65} cy={140 - (d.cancelled / maxVal) * 100} r="3" fill="#ef4444" />}
                      <text x={50 + idx * 65} y="160" fill="#71717a" fontSize="9" textAnchor="middle">{d.date}</text>
                    </g>
                  ))}
                </svg>
              </div>

              {/* Popular Services chart */}
              <div className="bg-zinc-900/30 border border-zinc-850 p-5 rounded-2xl shadow-xl space-y-4">
                <h3 className="text-sm font-bold">Рейтинг востребованности услуг</h3>
                {popularServices.length === 0 ? (
                  <div className="text-zinc-500 text-center py-10 text-xs">Нет данных</div>
                ) : (
                  <div className="space-y-3.5 pt-2">
                    {popularServices.slice(0, 5).map((serv) => {
                      const widthPercent = (serv.count / Math.max(...popularServices.map((s) => s.count), 1)) * 100;
                      return (
                        <div key={serv.name} className="space-y-1">
                          <div className="flex justify-between text-xs font-semibold">
                            <span className="text-zinc-300">{serv.name}</span>
                            <span className="text-amber-500 font-bold">{serv.count} записей</span>
                          </div>
                          <div className="w-full bg-zinc-950/80 rounded-full h-2 overflow-hidden border border-zinc-900">
                            <div className="bg-gradient-to-r from-amber-500 to-amber-600 h-full rounded-full" style={{ width: `${widthPercent}%` }}></div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

          </div>
        )}

        {/* SERVICES CRUD MODAL */}
        {isServiceModalOpen && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <form onSubmit={handleSaveService} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 max-w-sm w-full shadow-2xl space-y-4">
              <h3 className="text-base font-bold">{editingServiceId ? "Редактировать услугу" : "Добавить новую услугу"}</h3>
              
              <div>
                <label className="block text-zinc-500 text-[10px] font-bold uppercase mb-1">Название услуги</label>
                <input
                  required
                  type="text"
                  className="w-full bg-black/40 border border-zinc-850 rounded-lg px-3 py-2 text-sm text-white"
                  value={serviceForm.name}
                  onChange={(e) => setServiceForm({ ...serviceForm, name: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-500 text-[10px] font-bold uppercase mb-1">Длительность (мин)</label>
                  <input
                    required
                    type="number"
                    min={15}
                    step={15}
                    className="w-full bg-black/40 border border-zinc-850 rounded-lg px-3 py-2 text-sm text-white"
                    value={serviceForm.duration}
                    onChange={(e) => setServiceForm({ ...serviceForm, duration: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="block text-zinc-500 text-[10px] font-bold uppercase mb-1">Стоимость (₽)</label>
                  <input
                    required
                    type="number"
                    min={100}
                    step={100}
                    className="w-full bg-black/40 border border-zinc-850 rounded-lg px-3 py-2 text-sm text-white"
                    value={serviceForm.price}
                    onChange={(e) => setServiceForm({ ...serviceForm, price: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div>
                <label className="block text-zinc-500 text-[10px] font-bold uppercase mb-1">Категория</label>
                <select
                  className="w-full bg-zinc-950 border border-zinc-850 rounded-lg px-3 py-2 text-sm text-white outline-none"
                  value={serviceForm.category}
                  onChange={(e) => setServiceForm({ ...serviceForm, category: e.target.value as any })}
                >
                  <option value="barber">Barber</option>
                  <option value="beauty">Beauty</option>
                  <option value="tattoo">Tattoo</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setIsServiceModalOpen(false)} className="px-4 py-2 bg-zinc-800 text-zinc-400 rounded-lg text-xs font-semibold">Отмена</button>
                <button type="submit" className="px-4 py-2 bg-amber-500 text-black font-bold rounded-lg text-xs">Сохранить</button>
              </div>
            </form>
          </div>
        )}

        {/* MASTERS CRUD MODAL */}
        {isMasterModalOpen && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <form onSubmit={handleSaveMaster} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
              <h3 className="text-base font-bold">{editingMasterId ? "Редактировать мастера" : "Создать профиль мастера"}</h3>
              
              <div>
                <label className="block text-zinc-500 text-[10px] font-bold uppercase mb-1">Имя мастера</label>
                <input
                  required
                  type="text"
                  className="w-full bg-black/40 border border-zinc-850 rounded-lg px-3 py-2 text-sm text-white"
                  value={masterForm.name}
                  onChange={(e) => setMasterForm({ ...masterForm, name: e.target.value })}
                />
              </div>

              <div>
                <label className="block text-zinc-500 text-[10px] font-bold uppercase mb-1">Должность</label>
                <input
                  required
                  type="text"
                  placeholder="Старший Барбер"
                  className="w-full bg-black/40 border border-zinc-850 rounded-lg px-3 py-2 text-sm text-white"
                  value={masterForm.role}
                  onChange={(e) => setMasterForm({ ...masterForm, role: e.target.value })}
                />
              </div>

              <div>
                <label className="block text-zinc-500 text-[10px] font-bold uppercase mb-1">Ссылка на фото/аватар</label>
                <input
                  type="text"
                  placeholder="https://..."
                  className="w-full bg-black/40 border border-zinc-850 rounded-lg px-3 py-2 text-xs text-white"
                  value={masterForm.avatar}
                  onChange={(e) => setMasterForm({ ...masterForm, avatar: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-500 text-[10px] font-bold uppercase mb-1">Начало смены</label>
                  <input
                    type="text"
                    placeholder="09:00"
                    className="w-full bg-black/40 border border-zinc-850 rounded-lg px-3 py-2 text-sm text-white"
                    value={masterForm.workingHours.start}
                    onChange={(e) => setMasterForm({ ...masterForm, workingHours: { ...masterForm.workingHours, start: e.target.value } })}
                  />
                </div>
                <div>
                  <label className="block text-zinc-500 text-[10px] font-bold uppercase mb-1">Конец смены</label>
                  <input
                    type="text"
                    placeholder="21:00"
                    className="w-full bg-black/40 border border-zinc-850 rounded-lg px-3 py-2 text-sm text-white"
                    value={masterForm.workingHours.end}
                    onChange={(e) => setMasterForm({ ...masterForm, workingHours: { ...masterForm.workingHours, end: e.target.value } })}
                  />
                </div>
              </div>

              <div>
                <label className="block text-zinc-500 text-[10px] font-bold uppercase mb-1.5">Предоставляемые услуги</label>
                <div className="grid grid-cols-2 gap-1.5 max-h-32 overflow-y-auto border border-zinc-850 p-2.5 rounded-lg bg-black/20 text-xs">
                  {services.map((s) => {
                    const isChecked = masterForm.services.includes(s.name);
                    return (
                      <label key={s._id} className="flex items-center gap-1.5 cursor-pointer py-0.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {
                            const newServices = isChecked
                              ? masterForm.services.filter((name) => name !== s.name)
                              : [...masterForm.services, s.name];
                            setMasterForm({ ...masterForm, services: newServices });
                          }}
                        />
                        <span className="truncate">{s.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-zinc-500 text-[10px] font-bold uppercase mb-1.5">Выходные дни</label>
                <div className="flex gap-1.5 justify-between">
                  {weekdaysRu.map((dayName, idx) => {
                    const weekdayIndex = (idx + 1) % 7; // Convert list index to JS Date.getDay index (0=Sun, 1=Mon...)
                    const isOff = masterForm.daysOff.includes(weekdayIndex);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          const newDaysOff = isOff
                            ? masterForm.daysOff.filter((d) => d !== weekdayIndex)
                            : [...masterForm.daysOff, weekdayIndex];
                          setMasterForm({ ...masterForm, daysOff: newDaysOff });
                        }}
                        className={`w-7 h-7 text-[10px] rounded-full border flex items-center justify-center font-bold cursor-pointer transition ${
                          isOff ? "bg-red-500/20 border-red-500 text-red-400" : "bg-zinc-800 border-zinc-700 text-zinc-400"
                        }`}
                      >
                        {dayName}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setIsMasterModalOpen(false)} className="px-4 py-2 bg-zinc-800 text-zinc-400 rounded-lg text-xs font-semibold">Отмена</button>
                <button type="submit" className="px-4 py-2 bg-amber-500 text-black font-bold rounded-lg text-xs">Сохранить</button>
              </div>
            </form>
          </div>
        )}

        {/* BLOCK BREAK MODAL */}
        {isBreakModalOpen && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <form onSubmit={handleSaveBreak} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 max-w-sm w-full shadow-2xl space-y-4">
              <h3 className="text-base font-bold">Заблокировать время мастера</h3>
              
              <div>
                <label className="block text-zinc-500 text-[10px] font-bold uppercase mb-1">Мастер</label>
                <select
                  required
                  className="w-full bg-zinc-950 border border-zinc-850 rounded-lg px-3 py-2 text-sm text-white outline-none"
                  value={breakForm.masterId}
                  onChange={(e) => setBreakForm({ ...breakForm, masterId: e.target.value })}
                >
                  <option value="">Выберите специалиста...</option>
                  {masters.map((m) => (
                    <option key={m._id} value={m._id}>{m.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-zinc-500 text-[10px] font-bold uppercase mb-1">Дата блокировки</label>
                <input
                  required
                  type="date"
                  className="w-full bg-black/40 border border-zinc-850 rounded-lg px-3 py-2 text-xs text-white"
                  value={breakForm.date}
                  onChange={(e) => setBreakForm({ ...breakForm, date: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-500 text-[10px] font-bold uppercase mb-1">Начало</label>
                  <input
                    required
                    type="text"
                    placeholder="13:00"
                    className="w-full bg-black/40 border border-zinc-850 rounded-lg px-3 py-2 text-sm text-white"
                    value={breakForm.startTime}
                    onChange={(e) => setBreakForm({ ...breakForm, startTime: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-zinc-500 text-[10px] font-bold uppercase mb-1">Конец</label>
                  <input
                    required
                    type="text"
                    placeholder="14:00"
                    className="w-full bg-black/40 border border-zinc-850 rounded-lg px-3 py-2 text-sm text-white"
                    value={breakForm.endTime}
                    onChange={(e) => setBreakForm({ ...breakForm, endTime: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="block text-zinc-500 text-[10px] font-bold uppercase mb-1">Причина блокировки</label>
                <select
                  className="w-full bg-zinc-950 border border-zinc-850 rounded-lg px-3 py-2 text-sm text-white outline-none"
                  value={breakForm.type}
                  onChange={(e) => setBreakForm({ ...breakForm, type: e.target.value as any })}
                >
                  <option value="lunch">Обед / Ланч</option>
                  <option value="break">Перерыв</option>
                  <option value="sick">Больничный</option>
                  <option value="personal">Личные дела</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setIsBreakModalOpen(false)} className="px-4 py-2 bg-zinc-800 text-zinc-400 rounded-lg text-xs font-semibold">Отмена</button>
                <button type="submit" className="px-4 py-2 bg-amber-500 text-black font-bold rounded-lg text-xs">Заблокировать</button>
              </div>
            </form>
          </div>
        )}

        {/* Decline Modal */}
        {selectedApptForCancel && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
              <h3 className="text-lg font-bold text-white">Укажите причину отмены</h3>
              <p className="text-zinc-400 text-sm">Клиент получит уведомление об отмене записи в Telegram.</p>
              <textarea
                rows={3}
                placeholder="Причина отмены..."
                className="w-full bg-black/40 border border-zinc-800 rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-red-500/50 resize-none"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
              <div className="flex justify-end gap-3">
                <button onClick={() => setSelectedApptForCancel(null)} className="px-4 py-2 bg-zinc-800 text-zinc-400 hover:text-white rounded-lg text-xs font-semibold">Отмена</button>
                <button onClick={() => updateStatus(selectedApptForCancel, "cancelled", cancelReason)} disabled={!cancelReason.trim()} className="px-4 py-2 bg-red-650 text-white rounded-lg text-xs font-semibold disabled:opacity-50">Отклонить запись</button>
              </div>
            </div>
          </div>
        )}

        {/* Reschedule Modal */}
        {rescheduleApptId && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
              <h3 className="text-lg font-bold text-white">Перенос записи</h3>
              <div>
                <label className="block text-zinc-400 text-xs font-bold uppercase tracking-wider mb-2">Выберите новую дату</label>
                <input
                  type="date"
                  required
                  min={formatLocalDate(new Date())}
                  style={{ colorScheme: "dark" }}
                  className="w-full bg-black/40 border border-zinc-800 rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-amber-500/50"
                  value={rescheduleDate}
                  onChange={(e) => {
                    setRescheduleDate(e.target.value);
                    setRescheduleTime("");
                  }}
                />
              </div>

              {rescheduleDate && (
                <div>
                  <label className="block text-zinc-400 text-xs font-bold uppercase tracking-wider mb-3">Выберите новое время</label>
                  {loadingRescheduleSlots ? (
                    <div className="text-zinc-500 text-center py-4 text-xs">Загрузка времени...</div>
                  ) : rescheduleSlots.length === 0 ? (
                    <div className="text-zinc-500 text-center py-2 text-xs">Нет свободных слотов.</div>
                  ) : (
                    <div className="grid grid-cols-4 gap-2 max-h-36 overflow-y-auto pr-1 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-zinc-950/20 [&::-webkit-scrollbar-thumb]:bg-amber-500/30 hover:[&::-webkit-scrollbar-thumb]:bg-amber-500/50 [&::-webkit-scrollbar-thumb]:rounded-full" style={{ scrollbarColor: "rgba(245,158,11,0.3) rgba(9,9,11,0.2)", scrollbarWidth: "thin" }}>
                      {rescheduleSlots.map((slot) => (
                        <button key={slot.time} type="button" disabled={slot.isBooked} onClick={() => setRescheduleTime(slot.time)} className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${slot.isBooked ? "bg-zinc-955/40 text-zinc-800 line-through cursor-not-allowed border border-transparent" : rescheduleTime === slot.time ? "bg-amber-500 text-black font-bold" : "bg-black/30 border border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:text-white"}`}>
                          {slot.time}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button onClick={() => { setRescheduleApptId(null); setRescheduleDate(""); setRescheduleTime(""); }} className="px-4 py-2 bg-zinc-800 text-zinc-400 hover:text-white rounded-lg text-xs font-semibold">Отмена</button>
                <button onClick={() => handleReschedule(rescheduleApptId, rescheduleDate, rescheduleTime)} disabled={!rescheduleDate || !rescheduleTime || actionLoadingId !== null} className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-black rounded-lg text-xs font-bold uppercase tracking-wider disabled:opacity-50">Перенести</button>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};

interface AppointmentCardProps {
  appt: Appointment;
  actionLoadingId: string | null;
  updateStatus: (id: string, status: "confirmed" | "cancelled" | "completed" | "no_show", reason?: string) => Promise<void>;
  setSelectedApptForCancel: (id: string) => void;
  openRescheduleModal: (id: string, date: string, time: string) => void;
}

const AppointmentCard: React.FC<AppointmentCardProps> = ({
  appt,
  actionLoadingId,
  updateStatus,
  setSelectedApptForCancel,
  openRescheduleModal,
}) => {
  return (
    <div className="bg-zinc-900/40 border border-zinc-800/80 rounded-2xl p-5 hover:border-amber-500/35 transition-all duration-300 relative overflow-hidden">
      <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${appt.status === "pending" ? "bg-amber-500" : appt.status === "confirmed" ? "bg-emerald-500" : appt.status === "completed" ? "bg-blue-500" : "bg-red-500"}`}></div>

      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 pl-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            <h3 className="text-lg font-bold text-white">{appt.customerName}</h3>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider border ${appt.status === "pending" ? "bg-amber-500/10 text-amber-500 border-amber-500/20" : appt.status === "confirmed" ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20" : appt.status === "completed" ? "bg-blue-500/10 text-blue-500 border-blue-500/20" : "bg-red-500/10 text-red-500 border-red-500/20"}`}>
              {appt.status === "pending" ? "ожидает" : appt.status === "confirmed" ? "одобрен" : appt.status === "completed" ? "выполнен" : appt.status === "no_show" ? "не явился" : "отменен"}
            </span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider border ${appt.paymentStatus === "deposit_paid" ? "bg-blue-500/10 text-blue-400 border-blue-500/20" : "bg-zinc-800 text-zinc-500 border-transparent"}`}>
              {appt.paymentStatus === "deposit_paid" ? "Предоплата 500₽" : "Не оплачено"}
            </span>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-400">
            <span className="flex items-center gap-1.5">📞 {appt.customerPhone}</span>
            {appt.telegramUsername && <span className="flex items-center gap-1.5 text-sky-400">✈️ @{appt.telegramUsername}</span>}
            <span className="flex items-center gap-1.5 text-zinc-300 font-semibold">✂️ {appt.service}</span>
            <span className="flex items-center gap-1.5 text-zinc-500">👤 Мастер: {appt.masterId ? appt.masterId.name : "Любой"}</span>
          </div>

          {appt.comment && <p className="text-zinc-500 text-xs bg-black/25 px-3 py-2 rounded-lg border border-zinc-850 italic">💬 Комментарий: {appt.comment}</p>}
          {appt.status === "cancelled" && appt.cancellationReason && (
            <p className="text-red-400/90 text-xs bg-red-500/5 px-3 py-2 rounded-lg border border-red-500/10">🚫 Причина отмены: {appt.cancellationReason}</p>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 w-full lg:w-auto justify-between lg:justify-end">
          <div className="bg-black/20 border border-zinc-850 px-4 py-2.5 rounded-xl text-center sm:min-w-36">
            <span className="block text-[10px] text-zinc-500 font-bold uppercase tracking-wider">Дата и время</span>
            <span className="block text-sm font-extrabold text-amber-500 mt-0.5">{appt.date} ({appt.exactTime})</span>
          </div>

          <div className="flex gap-2 w-full sm:w-auto">
            {appt.status === "pending" && (
              <>
                <button disabled={actionLoadingId === appt._id} onClick={() => updateStatus(appt._id, "confirmed")} className="flex-1 sm:flex-none px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-black font-bold rounded-xl text-xs uppercase tracking-wider cursor-pointer transition disabled:opacity-50">Одобрить</button>
                <button disabled={actionLoadingId === appt._id} onClick={() => setSelectedApptForCancel(appt._id)} className="flex-1 sm:flex-none px-4 py-2.5 bg-zinc-800 hover:bg-red-950/40 text-red-400 border border-zinc-700 rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer transition disabled:opacity-50">Отклонить</button>
                <button disabled={actionLoadingId === appt._id} onClick={() => openRescheduleModal(appt._id, appt.date, appt.exactTime)} className="flex-1 sm:flex-none px-4 py-2.5 bg-zinc-850 hover:bg-zinc-800 text-zinc-300 border border-zinc-700 rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer transition disabled:opacity-50">Перенести</button>
              </>
            )}

            {appt.status === "confirmed" && (
              <>
                <button disabled={actionLoadingId === appt._id} onClick={() => updateStatus(appt._id, "completed")} className="flex-1 sm:flex-none px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs uppercase tracking-wider cursor-pointer transition disabled:opacity-50">Выполнено</button>
                <button disabled={actionLoadingId === appt._id} onClick={() => updateStatus(appt._id, "no_show")} className="flex-1 sm:flex-none px-4 py-2.5 bg-red-650 hover:bg-red-500 text-white font-bold rounded-xl text-xs uppercase tracking-wider cursor-pointer transition disabled:opacity-50">Не явился</button>
                <button disabled={actionLoadingId === appt._id} onClick={() => openRescheduleModal(appt._id, appt.date, appt.exactTime)} className="flex-1 sm:flex-none px-4 py-2.5 bg-zinc-850 hover:bg-zinc-800 text-zinc-300 border border-zinc-700 rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer transition disabled:opacity-50">Перенести</button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminPanel;
