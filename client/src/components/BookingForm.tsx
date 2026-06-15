import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { NETLIFY_NICHES } from "../config";
import type { Config } from "../config";
const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
interface Slot {
  time: string;
  isBooked: boolean;
}

const formatLocalDate = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const BookingForm: React.FC = () => {
  const queryParams = new URLSearchParams(window.location.search);
  const currentMode = queryParams.get("mode") || "barber";
  const config: Config = NETLIFY_NICHES[currentMode] ?? NETLIFY_NICHES.barber;

  const [form, setForm] = useState({
    name: "",
    phone: "",
    date: "",
    telegramUsername: "",
    comment: "",
  });
  const [selectedService, setSelectedService] = useState("");
  const [masters, setMasters] = useState<any[]>([]);
  const [selectedMaster, setSelectedMaster] = useState("any");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedTime, setSelectedTime] = useState("");
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [checkoutAptId, setCheckoutAptId] = useState<string | null>(null);
  const [isPrepaid, setIsPrepaid] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isServiceOpen, setIsServiceOpen] = useState(false);

  // Dynamic database services states
  const [dbServices, setDbServices] = useState<any[]>([]);
  const [loadingServices, setLoadingServices] = useState(false);

  // Reviews submission states removed

  // Fetch services from DB
  useEffect(() => {
    const fetchServices = async () => {
      setLoadingServices(true);
      try {
        const res = await fetch(`${API_URL}/api/services`);
        if (res.ok) {
          const data = await res.json();
          setDbServices(data.services || []);
        }
      } catch (err) {
        console.error("Error fetching services:", err);
      } finally {
        setLoadingServices(false);
      }
    };
    fetchServices();
  }, [API_URL]);

  const categoryFilter = currentMode === "beauty" ? "beauty" : currentMode === "tattoo" ? "tattoo" : "barber";
  const filteredServices = dbServices.filter((s) => s.category === categoryFilter);

  // Set default service
  useEffect(() => {
    if (filteredServices.length > 0 && !selectedService) {
      setSelectedService(filteredServices[0].name);
    }
  }, [filteredServices, selectedService]);

  // Pay form state
  const [payForm, setPayForm] = useState({
    number: "",
    name: "",
    expiry: "",
    cvv: "",
  });
  const [isFlipped, setIsFlipped] = useState(false);
  const [paying, setPaying] = useState(false);

  // Fetch masters
  useEffect(() => {
    const fetchMasters = async () => {
      try {
        const res = await fetch(`${API_URL}/api/masters`);
        if (res.ok) {
          const data = await res.json();
          setMasters(data.masters);
        }
      } catch (err) {
        console.error("Error fetching masters:", err);
      }
    };
    fetchMasters();
  }, [API_URL]);

  // Fetch slots
  useEffect(() => {
    if (!form.date) return;
    const fetchSlots = async () => {
      setLoadingSlots(true);
      setErrorMessage("");
      setSelectedTime(""); // Reset selected time when slot constraints change
      try {
        const res = await fetch(
          `${API_URL}/api/slots?date=${form.date}&service=${encodeURIComponent(
            selectedService
          )}&masterId=${selectedMaster}`
        );
        if (!res.ok) throw new Error("Failed to load slots");
        const data = (await res.json()) as { slots: Slot[] };
        setSlots(data.slots);
      } catch (err) {
        console.error(err);
        setErrorMessage("Не удалось загрузить свободные слоты.");
      } finally {
        setLoadingSlots(false);
      }
    };
    fetchSlots();
  }, [form.date, selectedService, selectedMaster, API_URL]);

  // Reset master selection if service changes to one they don't support
  useEffect(() => {
    if (selectedMaster !== "any") {
      const activeMaster = masters.find((m) => m._id === selectedMaster);
      if (activeMaster && !activeMaster.services.includes(selectedService)) {
        setSelectedMaster("any");
      }
    }
    setSelectedTime("");
  }, [selectedService, masters, selectedMaster]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTime) {
      setErrorMessage("Пожалуйста, выберите время записи.");
      return;
    }
    setLoading(true);
    setErrorMessage("");
    try {
      const res = await fetch(`${API_URL}/api/book`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          phone: form.phone,
          service: selectedService,
          date: form.date,
          exactTime: selectedTime,
          telegramUsername: form.telegramUsername,
          comment: form.comment,
          masterId: selectedMaster,
        }),
      });
      const data = await res.json() as { success: boolean; appointmentId: string; error?: string };
      if (res.ok && data.success) {
        // Go to checkout step instead of immediate success
        setCheckoutAptId(data.appointmentId);
      } else {
        setErrorMessage(
          data.error || "Произошла ошибка при бронировании. Попробуйте снова."
        );
      }
    } catch (err) {
      setErrorMessage("Ошибка сети. Проверьте подключение к интернету.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaying(true);
    setErrorMessage("");
    try {
      const res = await fetch(`${API_URL}/api/book/${checkoutAptId}/pay-deposit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardHolder: payForm.name,
          cardNumber: payForm.number,
        }),
      });
      if (res.ok) {
        setIsPrepaid(true);
        setSent(true);
        setCheckoutAptId(null);
      } else {
        const errData = await res.json().catch(() => ({}));
        setErrorMessage(
          errData.error || "Ошибка проведения платежа. Попробуйте снова."
        );
      }
    } catch (err) {
      console.error(err);
      setErrorMessage("Ошибка сети при проведении платежа.");
    } finally {
      setPaying(false);
    }
  };

  // Helper to format card number with spaces
  const handleCardNumberChange = (value: string) => {
    const v = value.replace(/\s+/g, "").replace(/[^0-9]/gi, "");
    const matches = v.match(/\d{4,16}/g);
    const match = (matches && matches[0]) || "";
    const parts = [];

    for (let i = 0, len = match.length; i < len; i += 4) {
      parts.push(match.substring(i, i + 4));
    }

    if (parts.length > 0) {
      setPayForm({ ...payForm, number: parts.join(" ") });
    } else {
      setPayForm({ ...payForm, number: v });
    }
  };

  // Helper to format expiry date (MM/YY)
  const handleExpiryChange = (value: string) => {
    const v = value.replace(/\s+/g, "").replace(/[^0-9]/gi, "");
    if (v.length >= 2) {
      setPayForm({ ...payForm, expiry: `${v.substring(0, 2)}/${v.substring(2, 4)}` });
    } else {
      setPayForm({ ...payForm, expiry: v });
    }
  };

  const today = formatLocalDate(new Date());

  // Niche-specific styling overrides
  const isBeauty = currentMode === "beauty";
  const isTattoo = currentMode === "tattoo";

  // Dynamic theme colors
  const gradientText = isBeauty
    ? "from-pink-400 via-rose-400 to-pink-600"
    : isTattoo
      ? "from-neutral-100 to-neutral-400"
      : "from-amber-400 via-amber-500 to-amber-600";
  const accentBorder = isBeauty
    ? "border-rose-500/20 focus:border-rose-400"
    : isTattoo
      ? "border-neutral-800 focus:border-neutral-400"
      : "border-amber-500/20 focus:border-amber-500";

  const accentRing = isBeauty
    ? "focus:ring-rose-500/30"
    : isTattoo
      ? "focus:ring-neutral-400/30"
      : "focus:ring-amber-500/30";
  const accentBg = isBeauty ? "bg-rose-500" : isTattoo ? "bg-neutral-100" : "bg-amber-500";
  const buttonStyle = isBeauty
    ? "from-pink-500 to-rose-600 hover:from-pink-400 hover:to-rose-500 text-white shadow-rose-500/20"
    : isTattoo
      ? "bg-white hover:bg-neutral-200 text-black shadow-neutral-100/5"
      : "from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black shadow-amber-500/20";

  const scrollbarStyles = isBeauty
    ? "[&::-webkit-scrollbar-thumb]:bg-rose-500/30 hover:[&::-webkit-scrollbar-thumb]:bg-rose-500/50"
    : isTattoo
      ? "[&::-webkit-scrollbar-thumb]:bg-white/20 hover:[&::-webkit-scrollbar-thumb]:bg-white/40"
      : "[&::-webkit-scrollbar-thumb]:bg-amber-500/30 hover:[&::-webkit-scrollbar-thumb]:bg-amber-500/50";

  if (sent) {
    return (
      <div className={`min-h-screen ${config.bgColor} flex items-center justify-center p-3.5 sm:p-6 transition-all duration-500`}>
        <div className="bg-zinc-900/60 backdrop-blur-xl rounded-3xl p-6 sm:p-8 text-center max-w-md w-full border border-zinc-800/80 shadow-2xl animate-fade-in">
          <div className={`w-20 h-20 ${isBeauty ? "bg-pink-500/10 border-pink-500/30" : isTattoo ? "bg-white/10 border-white/30" : "bg-amber-500/10 border-amber-500/30"} rounded-full flex items-center justify-center mx-auto mb-6 border`}>
            <svg
              className={`w-10 h-10 ${isBeauty ? "text-pink-500" : isTattoo ? "text-white" : "text-amber-500"}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-white mb-3 tracking-wide">
            Запись подтверждена!
          </h2>
          <p className="text-zinc-400 mb-6 text-sm">
            {isPrepaid
              ? "Предоплата успешно зачислена. Ваша запись подтверждена и внесена в расписание мастера."
              : "Ваша запись успешно создана и внесена в расписание мастера. Оплата будет произведена в салоне."
            }
          </p>
          <div className="flex flex-col gap-2">
            <Link
              to="/dashboard"
              className={`w-full py-3 rounded-xl text-sm font-semibold transition-all duration-300 text-center ${
                isBeauty ? "bg-rose-500 text-white" : isTattoo ? "bg-white text-black" : "bg-amber-500 text-black"
              }`}
            >
              Войти в личный кабинет
            </Link>
            <button
              onClick={() => setSent(false)}
              className={`px-6 py-2.5 rounded-xl text-xs transition-all duration-300 hover:scale-[1.02] cursor-pointer ${
                isBeauty ? "text-pink-400 hover:text-pink-300" : isTattoo ? "text-white hover:text-neutral-300" : "text-amber-400 hover:text-amber-300"
              }`}
            >
              ← Записаться еще раз
            </button>
          </div>
        </div>
      </div>
    );
  }

  // CHECKOUT SCREEN (Glassmorphic Prepayment)
  if (checkoutAptId) {
    return (
      <div className={`min-h-screen ${config.bgColor} ${config.textColor} flex items-center justify-center p-3.5 sm:p-6 transition-colors duration-500`}>
        <div className="max-w-md w-full bg-zinc-900/60 backdrop-blur-xl rounded-3xl p-6 sm:p-8 border border-zinc-800/80 shadow-2xl relative overflow-hidden animate-slide-up">
          <h2 className="text-2xl font-bold text-center text-white mb-2">Оплата предоплаты</h2>
          <p className="text-zinc-400 text-center text-xs mb-6 uppercase tracking-wider">Для подтверждения записи внесите 500₽</p>
          
          {errorMessage && (
            <div className="bg-red-500/10 border border-red-500/30 text-red-400 text-xs rounded-xl p-3 mb-5 text-center">
              ⚠️ {errorMessage}
            </div>
          )}

          {/* 3D Flipping Credit Card Mockup */}
          <div className="w-full max-w-xs mx-auto h-44 mb-8" style={{ perspective: "1000px" }}>
            <div 
              className="relative w-full h-full duration-700 transition-all"
              style={{ 
                transformStyle: "preserve-3d", 
                transform: isFlipped ? "rotateY(180deg)" : "rotateY(0deg)" 
              }}
            >
              {/* Front side */}
              <div 
                className="absolute inset-0 w-full h-full rounded-2xl p-5 bg-gradient-to-br from-zinc-800 via-zinc-900 to-black border border-zinc-700/50 flex flex-col justify-between shadow-2xl"
                style={{ backfaceVisibility: "hidden" }}
              >
                <div className="flex justify-between items-center">
                  <span className="text-[9px] text-zinc-500 tracking-wider uppercase font-mono">BARBER FLOW PAY</span>
                  <span className="text-zinc-400 font-bold text-sm tracking-widest italic font-serif">CARD</span>
                </div>
                <div>
                  <div className="w-9 h-6 bg-amber-500/20 rounded border border-amber-500/30 mb-3 flex items-center justify-center">
                    <div className="w-6 h-4 border border-amber-500/40 rounded bg-amber-500/10"></div>
                  </div>
                  <div className="text-zinc-200 font-mono tracking-widest text-base">
                    {payForm.number || "•••• •••• •••• ••••"}
                  </div>
                </div>
                <div className="flex justify-between items-end text-[10px] font-mono text-zinc-500 uppercase">
                  <div className="overflow-hidden max-w-[180px]">
                    <span className="block text-[8px] text-zinc-600">CARDHOLDER</span>
                    <span className="text-zinc-300 font-medium truncate block">{payForm.name || "YOUR NAME"}</span>
                  </div>
                  <div className="flex-shrink-0">
                    <span className="block text-[8px] text-zinc-600">EXPIRES</span>
                    <span className="text-zinc-300 font-medium block">{payForm.expiry || "MM/YY"}</span>
                  </div>
                </div>
              </div>

              {/* Back side */}
              <div 
                className="absolute inset-0 w-full h-full rounded-2xl bg-zinc-900 border border-zinc-800 flex flex-col justify-between py-5 shadow-2xl"
                style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
              >
                <div className="w-full h-9 bg-black"></div>
                <div className="px-5">
                  <span className="text-[8px] text-zinc-500 uppercase font-mono block mb-1">CVV CODE</span>
                  <div className="bg-zinc-800 h-8 rounded flex items-center justify-end px-3 border border-zinc-700">
                    <span className="text-white font-mono text-sm font-bold tracking-widest italic">{payForm.cvv || "•••"}</span>
                  </div>
                </div>
                <div className="px-5 text-[8px] text-zinc-600 font-mono flex justify-between items-center">
                  <span>SECURE SIMULATOR</span>
                  <span>SSL SECURE</span>
                </div>
              </div>
            </div>
          </div>

          {/* Pay Form inputs */}
          <form onSubmit={handlePaySubmit} className="space-y-4">
            <div>
              <label className="block text-zinc-400 text-xs font-bold uppercase tracking-wider mb-1">Номер карты</label>
              <input
                required
                type="text"
                placeholder="0000 0000 0000 0000"
                className={`w-full bg-black/40 border ${accentBorder} rounded-xl px-4 py-2.5 text-white font-mono text-sm placeholder-zinc-700 outline-none focus:ring-2 ${accentRing}`}
                value={payForm.number}
                maxLength={19}
                onChange={(e) => handleCardNumberChange(e.target.value)}
                onFocus={() => setIsFlipped(false)}
              />
            </div>
            
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-zinc-400 text-xs font-bold uppercase tracking-wider mb-1">Срок действия</label>
                <input
                  required
                  type="text"
                  placeholder="ММ/ГГ"
                  className={`w-full bg-black/40 border ${accentBorder} rounded-xl px-4 py-2.5 text-white font-mono text-sm placeholder-zinc-700 outline-none focus:ring-2 ${accentRing}`}
                  value={payForm.expiry}
                  maxLength={5}
                  onChange={(e) => handleExpiryChange(e.target.value)}
                  onFocus={() => setIsFlipped(false)}
                />
              </div>
              <div>
                <label className="block text-zinc-400 text-xs font-bold uppercase tracking-wider mb-1">CVV код</label>
                <input
                  required
                  type="password"
                  placeholder="•••"
                  className={`w-full bg-black/40 border ${accentBorder} rounded-xl px-4 py-2.5 text-white font-mono text-sm placeholder-zinc-700 outline-none focus:ring-2 ${accentRing}`}
                  value={payForm.cvv}
                  maxLength={3}
                  onChange={(e) => setPayForm({ ...payForm, cvv: e.target.value.replace(/[^0-9]/g, "") })}
                  onFocus={() => setIsFlipped(true)}
                  onBlur={() => setIsFlipped(false)}
                />
              </div>
            </div>

            <div>
              <label className="block text-zinc-400 text-xs font-bold uppercase tracking-wider mb-1">Владелец карты</label>
              <input
                required
                type="text"
                placeholder="IVAN IVANOV"
                className={`w-full bg-black/40 border ${accentBorder} rounded-xl px-4 py-2.5 text-white font-mono text-sm uppercase placeholder-zinc-700 outline-none focus:ring-2 ${accentRing}`}
                value={payForm.name}
                onChange={(e) => setPayForm({ ...payForm, name: e.target.value.toUpperCase() })}
                onFocus={() => setIsFlipped(false)}
              />
            </div>

            <button
              type="submit"
              disabled={paying}
              className={`w-full bg-gradient-to-b ${buttonStyle} font-bold py-3 rounded-xl mt-4 transition-all duration-300 disabled:opacity-50 uppercase tracking-widest text-xs shadow-lg cursor-pointer flex items-center justify-center`}
            >
              {paying ? (
                <span className="flex items-center space-x-2">
                  <svg className="animate-spin h-4 w-4 text-current" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  <span>Проведение платежа...</span>
                </span>
              ) : (
                "Оплатить 500₽ предоплаты"
              )}
            </button>
            <button
              type="button"
              disabled={paying}
              onClick={() => {
                setIsPrepaid(false);
                setSent(true);
                setCheckoutAptId(null);
              }}
              className={`w-full bg-transparent border border-zinc-700 text-zinc-400 font-bold py-3 rounded-xl mt-2 transition-all duration-300 hover:bg-zinc-800 hover:text-white disabled:opacity-50 uppercase tracking-widest text-xs cursor-pointer flex items-center justify-center`}
            >
              Оплатить в салоне (Без предоплаты)
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen ${config.bgColor} ${config.textColor} flex flex-col items-center justify-center p-3.5 sm:p-6 transition-colors duration-500`}>
      <div className="max-w-lg w-full bg-zinc-900/60 backdrop-blur-xl rounded-3xl p-5 sm:p-8 border border-zinc-800/80 shadow-2xl animate-slide-up relative overflow-hidden">
        {/* Link to cabinet */}
        <div className="flex justify-end mb-2">
          <Link
            to="/dashboard"
            className={`text-xs font-semibold ${
              isBeauty ? "text-pink-400 hover:text-pink-300" : isTattoo ? "text-white hover:text-neutral-300" : "text-amber-400 hover:text-amber-300"
            } transition-all flex items-center gap-1`}
          >
            👤 Личный кабинет →
          </Link>
        </div>

        {/* Glow decorative element */}
        <div className={`absolute -top-20 -right-20 w-40 h-40 rounded-full -z-10 ${isBeauty ? "bg-pink-500/10 blur-3xl" : isTattoo ? "bg-white/5 blur-3xl" : "bg-amber-500/10 blur-3xl"}`}></div>

        {/* Header */}
        <div className="text-center mb-6 sm:mb-8">
          <div className={`w-16 h-1 rounded-full ${accentBg} mx-auto mb-4`}></div>
          <h1 className={`text-3xl sm:text-4xl font-extrabold tracking-tight bg-gradient-to-r ${gradientText} bg-clip-text text-transparent`}>
            {config.title}
          </h1>
          <p className="text-zinc-400 text-xs uppercase tracking-widest mt-2 font-medium">
            {config.subtitle}
          </p>
        </div>

        {errorMessage && (
          <div className="bg-red-500/10 border border-red-500/30 text-red-400 text-sm rounded-xl p-3.5 mb-6 text-center animate-fade-in">
            ⚠️ {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
          {/* Name */}
          <div>
            <label className="block text-zinc-400 text-xs font-bold uppercase tracking-wider mb-2">
              Имя и фамилия
            </label>
            <input
              required
              placeholder="Иван Иванов"
              className={`w-full bg-black/40 border ${accentBorder} rounded-xl px-4 py-3 text-white placeholder-zinc-600 outline-none transition-all duration-300 focus:ring-2 ${accentRing}`}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>

          {/* Phone */}
          <div>
            <label className="block text-zinc-400 text-xs font-bold uppercase tracking-wider mb-2">
              Телефон
            </label>
            <input
              required
              type="tel"
              placeholder="+7 (999) 123-45-67"
              className={`w-full bg-black/40 border ${accentBorder} rounded-xl px-4 py-3 text-white placeholder-zinc-600 outline-none transition-all duration-300 focus:ring-2 ${accentRing}`}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>

          {/* Service */}
          <div className="relative">
            <label className="block text-zinc-400 text-xs font-bold uppercase tracking-wider mb-2.5">
              Услуга
            </label>
            {loadingServices ? (
              <div className="text-zinc-500 text-center py-4 flex items-center justify-center space-x-2">
                <svg className="animate-spin h-5 w-5 text-zinc-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                <span>Загрузка услуг...</span>
              </div>
            ) : filteredServices.length === 0 ? (
              <div className="text-zinc-500 text-center py-2 text-sm">Услуги временно недоступны.</div>
            ) : (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsServiceOpen(!isServiceOpen)}
                  className={`w-full flex items-center justify-between bg-black/40 border ${accentBorder} rounded-xl px-4 py-3 text-white placeholder-zinc-600 outline-none transition-all duration-300 focus:ring-2 ${accentRing}`}
                >
                  <span className="truncate pr-4 font-medium">
                    {filteredServices.find(s => s.name === selectedService)?.name || "Выберите услугу"}
                  </span>
                  <svg className={`w-4 h-4 text-zinc-500 transition-transform duration-300 ${isServiceOpen ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {isServiceOpen && (
                  <div className={`absolute z-20 w-full mt-2 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl overflow-hidden animate-fade-in`}>
                    <ul className={`max-h-60 overflow-y-auto ${scrollbarStyles} [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-zinc-950/40 [&::-webkit-scrollbar-thumb]:rounded-full`}>
                      {filteredServices.map((s) => (
                        <li key={s._id}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedService(s.name);
                              setIsServiceOpen(false);
                            }}
                            className={`w-full text-left px-4 py-3 hover:bg-zinc-800/80 transition-colors duration-200 border-b border-zinc-800/50 last:border-0 flex justify-between items-center ${
                              selectedService === s.name ? "bg-zinc-800/50 text-white" : "text-zinc-300"
                            }`}
                          >
                            <span className="font-medium text-sm">{s.name}</span>
                            <span className="text-xs text-zinc-500 font-semibold">{s.duration} мин • {s.price}₽</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Master Selection */}
          <div>
            <label className="block text-zinc-400 text-xs font-bold uppercase tracking-wider mb-2">
              Выбор мастера
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSelectedMaster("any")}
                className={`p-3 rounded-xl border text-left transition-all duration-300 flex items-center space-x-3 cursor-pointer
                  ${
                    selectedMaster === "any"
                      ? `${accentBorder} ${isBeauty ? "bg-rose-500/10" : isTattoo ? "bg-white/10" : "bg-amber-500/10"}`
                      : "bg-black/30 border-zinc-800 hover:border-zinc-700"
                  }
                `}
              >
                <div className={`w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-xs font-bold ${selectedMaster === "any" ? (isBeauty ? "text-rose-400 border border-rose-500/30" : isTattoo ? "text-white border border-white/30" : "text-amber-400 border border-amber-500/30") : "text-zinc-500"}`}>
                  ★
                </div>
                <div>
                  <h4 className="text-xs font-bold text-zinc-200">Любой свободный</h4>
                  <p className="text-[10px] text-zinc-500">Быстрая запись</p>
                </div>
              </button>

              {masters
                .filter((m) => m.services.includes(selectedService))
                .map((m) => {
                  const isSelected = selectedMaster === m._id;
                  return (
                    <button
                      key={m._id}
                      type="button"
                      onClick={() => setSelectedMaster(m._id)}
                      className={`p-3 rounded-xl border text-left transition-all duration-300 flex items-center space-x-3 cursor-pointer
                        ${
                          isSelected
                            ? `${accentBorder} ${isBeauty ? "bg-rose-500/10" : isTattoo ? "bg-white/10" : "bg-amber-500/10"}`
                            : "bg-black/30 border-zinc-800 hover:border-zinc-700"
                        }
                      `}
                    >
                      {m.avatar ? (
                        <img
                          src={m.avatar}
                          alt={m.name}
                          className="w-10 h-10 rounded-full object-cover border border-zinc-800"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-xs font-bold text-zinc-500">
                          {m.name[0]}
                        </div>
                      )}
                      <div className="overflow-hidden">
                        <h4 className="text-xs font-bold text-zinc-200 truncate">{m.name.split(" ")[0]}</h4>
                        <p className="text-[10px] text-zinc-500 truncate">{m.role}</p>
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Date */}
          <div>
            <label className="block text-zinc-400 text-xs font-bold uppercase tracking-wider mb-2">
              Дата визита
            </label>
            <input
              type="date"
              required
              min={today}
              style={{ colorScheme: "dark" }}
              className={`w-full bg-black/40 border ${accentBorder} rounded-xl px-4 py-3 text-white outline-none transition-all duration-300 focus:ring-2 ${accentRing}`}
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
            />
          </div>

          {/* Time slots */}
          {form.date && (
            <div>
              <label className="block text-zinc-400 text-xs font-bold uppercase tracking-wider mb-3">
                Доступное время
              </label>
              {loadingSlots ? (
                <div className="text-zinc-500 text-center py-4 flex items-center justify-center space-x-2">
                  <svg className="animate-spin h-5 w-5 text-zinc-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  <span>Загрузка времени...</span>
                </div>
              ) : slots.length === 0 ? (
                <div className="text-zinc-500 text-center py-2 text-sm">Нет свободных слотов на этот день.</div>
              ) : (
                <div className={`grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-1
                  [&::-webkit-scrollbar]:w-1.5 
                  [&::-webkit-scrollbar-track]:bg-zinc-950/20 
                  [&::-webkit-scrollbar-thumb]:rounded-full 
                  ${scrollbarStyles}`}
                  style={{
                    scrollbarColor: isBeauty 
                      ? "rgba(244,63,94,0.3) rgba(9,9,11,0.2)" 
                      : isTattoo 
                        ? "rgba(255,255,255,0.2) rgba(9,9,11,0.2)" 
                        : "rgba(245,158,11,0.3) rgba(9,9,11,0.2)",
                    scrollbarWidth: "thin"
                  }}
                >
                  {slots.map((slot) => (
                    <button
                      key={slot.time}
                      type="button"
                      disabled={slot.isBooked}
                      onClick={() => setSelectedTime(slot.time)}
                      className={`
                        py-2.5 rounded-xl text-sm font-medium transition-all duration-300 cursor-pointer
                        ${
                          slot.isBooked
                            ? "bg-zinc-900/40 text-zinc-700 line-through cursor-not-allowed border border-transparent"
                            : selectedTime === slot.time
                              ? `${accentBg} text-black font-bold shadow-lg`
                              : "bg-black/30 border border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:text-white"
                        }
                      `}
                    >
                      {slot.time}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Telegram */}
          <div>
            <label className="block text-zinc-400 text-xs font-bold uppercase tracking-wider mb-2">
              Telegram (для уведомлений)
            </label>
            <div className="flex relative">
              <span className={`bg-black/50 border border-r-0 border-zinc-800 rounded-l-xl px-3.5 py-3 text-zinc-400 flex items-center`}>
                @
              </span>
              <input
                placeholder="username"
                className={`flex-1 bg-black/40 border ${accentBorder} rounded-r-xl px-4 py-3 text-white placeholder-zinc-600 outline-none transition-all duration-300 focus:ring-2 ${accentRing}`}
                value={form.telegramUsername}
                onChange={(e) => setForm({ ...form, telegramUsername: e.target.value })}
              />
            </div>
          </div>

          {/* Comment */}
          <div>
            <label className="block text-zinc-400 text-xs font-bold uppercase tracking-wider mb-2">
              Особые пожелания
            </label>
            <textarea
              rows={2}
              placeholder="Дополнительные пожелания к записи..."
              className={`w-full bg-black/40 border ${accentBorder} rounded-xl px-4 py-3 text-white placeholder-zinc-600 outline-none resize-none transition-all duration-300 focus:ring-2 ${accentRing}`}
              value={form.comment}
              onChange={(e) => setForm({ ...form, comment: e.target.value })}
              maxLength={500}
            />
            <div className="text-right text-[10px] text-zinc-600 mt-1">
              {form.comment.length}/500
            </div>
          </div>

          {/* Telegram bot instruction */}
          <div className="bg-zinc-950/40 border border-zinc-800/60 rounded-xl p-3.5 text-center">
            <p className="text-xs text-zinc-500">
              🤖 Чтобы получать уведомления, отправьте команду{" "}
              <code className={`bg-zinc-900 px-1.5 py-0.5 rounded font-mono ${isBeauty ? "text-pink-400" : isTattoo ? "text-white" : "text-amber-400"}`}>
                /start
              </code>{" "}
              боту @dsbarberflow_bot
            </p>
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={loading}
            className={`w-full bg-gradient-to-b ${buttonStyle} font-bold py-3.5 rounded-xl mt-4 transition-all duration-300 active:scale-[0.98] disabled:opacity-50 uppercase tracking-widest text-xs shadow-lg cursor-pointer flex items-center justify-center`}
          >
            {loading ? (
              <span className="flex items-center space-x-2">
                <svg className="animate-spin h-4 w-4 text-current" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                  <span>Обработка...</span>
              </span>
            ) : (
              config.buttonText
            )}
          </button>
        </form>
      </div>
    </div>
  );
};

export default BookingForm;
