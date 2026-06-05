import React, { useState, useEffect } from "react";
import { NETLIFY_NICHES } from "./config";
import type { Config } from "./config";

// Типы для слотов
interface Slot {
  time: string;
  isBooked: boolean;
}

// Типы состояния формы
interface FormData {
  name: string;
  phone: string;
  date: string;
  telegramUsername: string;
}

// Тип для тела ошибки от сервера
interface ApiErrorResponse {
  errors?: Array<{ msg: string }>;
  error?: string;
}

const App: React.FC = () => {
  const queryParams = new URLSearchParams(window.location.search);
  const currentMode = queryParams.get("mode") || "barber";

  const config: Config = NETLIFY_NICHES[currentMode] ?? NETLIFY_NICHES.barber;

  const [form, setForm] = useState<FormData>({
    name: "",
    phone: "",
    date: "",
    telegramUsername: "",
  });

  const [selectedService, setSelectedService] = useState<string>(
    config.services[0]?.name || "",
  );

  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedExactTime, setSelectedExactTime] = useState<string>("");
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [sent, setSent] = useState<boolean>(false);

  useEffect(() => {
    document.title = `${config.title} | ${config.subtitle}`;
  }, [config]);

  useEffect(() => {
    const serviceNames = config.services.map((s) => s.name);
    queueMicrotask(() => {
      setSelectedService((prevService) => {
        if (serviceNames.includes(prevService)) {
          return prevService;
        }
        return serviceNames[0] || "";
      });
    });
  }, [config]);

  useEffect(() => {
    if (!form.date) return;
    const fetchSlots = async () => {
      setLoadingSlots(true);
      setSelectedExactTime("");
      try {
        const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
        const res = await fetch(`${API_URL}/api/slots?date=${form.date}`);
        const data = await res.json();
        setSlots(data.slots);
      } catch (err) {
        console.error("Failed to load slots", err);
      } finally {
        setLoadingSlots(false);
      }
    };
    fetchSlots();
  }, [form.date]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExactTime) {
      alert("Please select an exact time");
      return;
    }
    setLoading(true);
    try {
      const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
      const payload = {
        name: form.name,
        phone: form.phone,
        service: selectedService,
        date: form.date,
        exactTime: selectedExactTime,
        telegramUsername: form.telegramUsername || "",
      };

      const res = await fetch(`${API_URL}/api/book`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        setSent(true);
        setForm({
          name: "",
          phone: "",
          date: "",
          telegramUsername: "",
        });
        setSelectedService(config.services[0]?.name || "");
        setSelectedExactTime("");
      } else {
        const errorData: ApiErrorResponse = await res.json().catch(() => ({}));
        let errorMessage = "Server error";
        if (errorData.errors && Array.isArray(errorData.errors)) {
          errorMessage = errorData.errors
            .map((e: { msg: string }) => e.msg)
            .join(", ");
        } else if (errorData.error) {
          errorMessage = errorData.error;
        }
        throw new Error(errorMessage);
      }
    } catch (err) {
      alert(`Error: ${(err as Error).message}`);
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const today = new Date().toISOString().split("T")[0];

  const handleBackToBooking = () => {
    setSent(false);
    setLoading(false);
    setForm({
      name: "",
      phone: "",
      date: "",
      telegramUsername: "",
    });
    setSelectedService(config.services[0]?.name || "");
    setSelectedExactTime("");
  };

  return (
    <div
      className={`min-h-screen ${config.bgColor} ${config.textColor} flex items-center justify-center p-4 transition-colors duration-300`}
    >
      <div
        className={`w-full max-w-md ${config.cardBg} rounded-2xl p-8 shadow-[0_20px_50px_rgba(0,0,0,0.4)]`}
      >
        <div className="text-center mb-8">
          <h1
            className={`text-4xl font-black mb-2 tracking-tight ${config.titleGradient}`}
          >
            {config.title}
          </h1>
          <p
            className={`${config.subTextColor} uppercase text-xs tracking-[0.2em] font-bold`}
          >
            {config.subtitle}
          </p>
        </div>

        {sent ? (
          <div className="text-center space-y-4 animate-in fade-in zoom-in duration-500">
            <div className="w-16 h-16 bg-emerald-500/10 border border-emerald-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <span className="text-2xl">✨</span>
            </div>
            <h2 className="text-2xl font-bold">Request Received</h2>
            <p className={`${config.subTextColor} text-sm leading-relaxed`}>
              We've sent your request straight to the provider. <br />
              You will receive a confirmation shortly.
            </p>
            <button
              onClick={handleBackToBooking}
              className={`mt-4 text-xs transition-colors uppercase tracking-widest font-bold cursor-pointer ${config.backLinkColor}`}
            >
              ← Back to Booking
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label
                className={`block text-xs uppercase tracking-widest font-bold ${config.subTextColor} mb-2 ml-1`}
              >
                Full Name
              </label>
              <input
                required
                placeholder="Enter your name"
                className={`w-full ${config.inputStyle} rounded-xl px-4 py-3 outline-none transition-all placeholder:text-zinc-600`}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>

            <div>
              <label
                className={`block text-xs uppercase tracking-widest font-bold ${config.subTextColor} mb-2 ml-1`}
              >
                Phone Number
              </label>
              <input
                required
                type="tel"
                placeholder="+1 (555) 000-0000"
                className={`w-full ${config.inputStyle} rounded-xl px-4 py-3 outline-none transition-all placeholder:text-zinc-600`}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>

            <div>
              <label
                className={`block text-xs uppercase tracking-widest font-bold ${config.subTextColor} mb-2 ml-1`}
              >
                Service
              </label>
              <select
                value={selectedService}
                className={`w-full ${config.inputStyle} rounded-xl px-4 py-3 outline-none transition-all appearance-none cursor-pointer`}
                onChange={(e) => setSelectedService(e.target.value)}
              >
                {config.services.map((service, index) => (
                  <option
                    key={index}
                    value={service.name}
                    className="text-zinc-900 bg-white"
                  >
                    {service.name} (${service.price} — {service.duration})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                className={`block text-xs uppercase tracking-widest font-bold ${config.subTextColor} mb-2 ml-1`}
              >
                Preferred Date
              </label>
              <input
                type="date"
                required
                min={today}
                className={`w-full ${config.inputStyle} rounded-xl px-4 py-3 outline-none cursor-pointer`}
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </div>

            <div>
              <label
                className={`block text-xs uppercase tracking-widest font-bold ${config.subTextColor} mb-2 ml-1`}
              >
                Exact Time
              </label>
              {loadingSlots ? (
                <div className="text-center py-2 text-sm">Loading slots...</div>
              ) : (
                <div className="grid grid-cols-4 gap-2">
                  {slots.map((slot) => (
                    <button
                      key={slot.time}
                      type="button"
                      disabled={slot.isBooked}
                      onClick={() => setSelectedExactTime(slot.time)}
                      className={`
                        py-2 rounded-lg text-sm font-medium transition-all
                        ${
                          slot.isBooked
                            ? "bg-zinc-800 text-zinc-500 cursor-not-allowed opacity-50"
                            : selectedExactTime === slot.time
                              ? "bg-emerald-600 text-white"
                              : "bg-zinc-800 hover:bg-zinc-700 text-white"
                        }
                      `}
                    >
                      {slot.time}
                      {slot.isBooked && (
                        <span className="block text-[10px]">booked</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs uppercase tracking-widest font-bold text-zinc-400 mb-2 ml-1">
                Telegram Username (optional)
              </label>
              <div className="flex items-center gap-1">
                <span className="text-zinc-500">@</span>
                <input
                  type="text"
                  placeholder="username"
                  className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-3 outline-none focus:border-emerald-500 transition-colors"
                  value={form.telegramUsername}
                  onChange={(e) =>
                    setForm({ ...form, telegramUsername: e.target.value })
                  }
                />
              </div>
              <p className="text-xs text-zinc-500 mt-1">
                To receive booking notifications directly
              </p>

              <div className="mt-4 p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/20 text-center">
                <p className="text-xs text-zinc-300">
                  🤖 <strong>To receive notifications</strong> about
                  confirmation or cancellation, please send the{" "}
                  <code className="bg-black/30 px-1 rounded">/start</code>{" "}
                  command to our bot.
                </p>
                <a
                  href="https://t.me/dsbarberflow_bot"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block mt-2 text-emerald-400 text-sm font-medium hover:underline"
                >
                  📲 Go to bot → @dsbarberflow_bot
                </a>
              </div>
            </div>

            <button
              disabled={loading}
              className={`w-full ${config.btnStyle} text-sm font-black py-4 rounded-xl mt-4 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50 uppercase tracking-widest`}
            >
              {loading ? "Processing..." : config.buttonText}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default App;
