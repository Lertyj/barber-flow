import React, { useState, useEffect } from "react";
import { NETLIFY_NICHES } from "./config";

const App = () => {
  const queryParams = new URLSearchParams(window.location.search);
  const currentMode = queryParams.get("mode") || "barber";

  const config = NETLIFY_NICHES[currentMode] || NETLIFY_NICHES.barber;

  const [form, setForm] = useState({
    name: "",
    phone: "",
    service: "",
    date: "",
    time: "Morning (09:00 - 12:00)",
  });

  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    document.title = `${config.title} | ${config.subtitle}`;
  }, [config]);

  const isServiceValid = config.services.some((s) => s.name === form.service);
  const selectedService = isServiceValid
    ? form.service
    : config.services[0]?.name || "";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
      const payload = { ...form, service: selectedService };

      const res = await fetch(`${API_URL}/api/book`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) setSent(true);
      else throw new Error("Server error");
    } catch (err) {
      alert("Connection error. Please try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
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
              onClick={() => setSent(false)}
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
                onChange={(e) => setForm({ ...form, service: e.target.value })}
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
                className={`w-full ${config.inputStyle} rounded-xl px-4 py-3 outline-none cursor-pointer`}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </div>

            <div>
              <label
                className={`block text-xs uppercase tracking-widest font-bold ${config.subTextColor} mb-2 ml-1`}
              >
                Preferred Time
              </label>
              <select
                className={`w-full ${config.inputStyle} rounded-xl px-4 py-3 outline-none cursor-pointer`}
                onChange={(e) => setForm({ ...form, time: e.target.value })}
              >
                <option
                  value="Morning (09:00 - 12:00)"
                  className="text-zinc-900 bg-white"
                >
                  Morning (09:00 - 12:00)
                </option>
                <option
                  value="Afternoon (12:00 - 17:00)"
                  className="text-zinc-900 bg-white"
                >
                  Afternoon (12:00 - 17:00)
                </option>
                <option
                  value="Evening (17:00 - 21:00)"
                  className="text-zinc-900 bg-white"
                >
                  Evening (17:00 - 21:00)
                </option>
              </select>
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
