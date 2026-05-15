import React, { useState } from "react";

const App = () => {
  const [form, setForm] = useState({
    name: "",
    phone: "",
    service: "Classic Haircut",
    date: "",
    time: "Morning (09:00 - 12:00)",
  });
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
      const res = await fetch(`${API_URL}/api/book`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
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
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4 selection:bg-amber-500/30">
      <div className="w-full max-w-md bg-zinc-900 border border-zinc-800/50 rounded-2xl p-8 shadow-[0_20px_50px_rgba(0,0,0,0.5)]">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-black mb-2 tracking-tight bg-linear-to-r from-amber-200 via-amber-400 to-amber-600 bg-clip-text text-transparent">
            BARBERFLOW
          </h1>
          <p className="text-zinc-500 uppercase text-xs tracking-[0.2em] font-bold">
            Elite Grooming Systems
          </p>
        </div>

        {sent ? (
          <div className="text-center space-y-4 animate-in fade-in zoom-in duration-500">
            <div className="w-16 h-16 bg-emerald-500/10 border border-emerald-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <span className="text-2xl">✨</span>
            </div>
            <h2 className="text-2xl font-bold text-white">Request Received</h2>
            <p className="text-zinc-400 text-sm leading-relaxed">
              We've sent your request to the barber. <br />
              You will receive a confirmation shortly.
            </p>
            <button
              onClick={() => setSent(false)}
              className="mt-4 text-xs text-zinc-500 hover:text-amber-400 transition-colors uppercase tracking-widest font-bold cursor-pointer"
            >
              ← Back to Booking
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-xs uppercase tracking-widest font-bold text-zinc-500 mb-2 ml-1">
                Full Name
              </label>
              <input
                required
                placeholder="Enter your name"
                className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500 outline-none transition-all placeholder:text-zinc-600"
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-widest font-bold text-zinc-500 mb-2 ml-1">
                Phone Number
              </label>
              <input
                required
                type="tel"
                placeholder="+1 (555) 000-0000"
                className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500 outline-none transition-all placeholder:text-zinc-600"
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-widest font-bold text-zinc-500 mb-2 ml-1">
                Service
              </label>
              <select
                className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-amber-500/50 transition-all appearance-none cursor-pointer"
                onChange={(e) => setForm({ ...form, service: e.target.value })}
              >
                <option value="Classic Haircut">
                  Classic Haircut (45 min)
                </option>
                <option value="Beard Sculpting">
                  Beard Sculpting (30 min)
                </option>
                <option value="The Royal Combo">
                  The Royal Combo (75 min)
                </option>
              </select>
            </div>
            <div>
              <label className="block text-xs uppercase tracking-widest font-bold text-zinc-500 mb-2 ml-1">
                Preferred Date
              </label>
              <input
                type="date"
                required
                className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 text-zinc-100 outline-none focus:ring-2 focus:ring-amber-500/50 cursor-pointer"
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-widest font-bold text-zinc-500 mb-2 ml-1">
                Preferred Time
              </label>
              <select
                className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-amber-500/50 cursor-pointer"
                onChange={(e) => setForm({ ...form, time: e.target.value })}
              >
                <option value="Morning (09:00 - 12:00)">
                  Morning (09:00 - 12:00)
                </option>
                <option value="Afternoon (12:00 - 17:00)">
                  Afternoon (12:00 - 17:00)
                </option>
                <option value="Evening (17:00 - 21:00)">
                  Evening (17:00 - 21:00)
                </option>
              </select>
            </div>
            <button
              disabled={loading}
              className="w-full bg-linear-to-b from-amber-400 to-amber-600 hover:from-amber-300 hover:to-amber-500 text-black font-black py-4 rounded-xl mt-4 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50 shadow-[0_10px_20px_rgba(245,158,11,0.2)] uppercase tracking-widest text-sm"
            >
              {loading ? "Processing..." : "Confirm Booking"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default App;
