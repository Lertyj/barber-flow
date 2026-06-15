import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";

interface Master {
  name: string;
  role: string;
}

interface Appointment {
  _id: string;
  customerName: string;
  customerPhone: string;
  service: string;
  date: string;
  exactTime: string;
  status: "pending" | "confirmed" | "cancelled" | "completed" | "no_show";
  paymentStatus: "unpaid" | "deposit_paid" | "fully_paid";
  depositAmount: number;
  masterId: Master | null;
}

const ClientDashboard: React.FC = () => {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"phone" | "code" | "dashboard">("phone");
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(localStorage.getItem("client_token"));
  const [clientName, setClientName] = useState(localStorage.getItem("client_name") || "");
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [infoMessage, setInfoMessage] = useState("");

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

  useEffect(() => {
    if (token) {
      fetchAppointments();
      setStep("dashboard");
    }
  }, [token]);

  const fetchAppointments = async () => {
    try {
      const res = await fetch(`${API_URL}/api/client/appointments`, {
        headers: {
          Authorization: `Bearer ${token || localStorage.getItem("client_token")}`,
        },
      });
      if (res.ok) {
        const data = await res.json() as { appointments: Appointment[] };
        setAppointments(data.appointments);
      } else {
        handleLogout();
      }
    } catch (err) {
      console.error(err);
      setErrorMessage("Ошибка загрузки записей.");
    }
  };

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone) return;
    setLoading(true);
    setErrorMessage("");
    setInfoMessage("");
    try {
      const res = await fetch(`${API_URL}/api/auth/send-code`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json() as { success: boolean; demoCode?: string; message: string };
      if (res.ok && data.success) {
        setStep("code");
        setInfoMessage(data.message);
        if (data.demoCode) {
          setDemoCode(data.demoCode);
        }
      } else {
        setErrorMessage("Не удалось отправить код.");
      }
    } catch (err) {
      console.error(err);
      setErrorMessage("Ошибка сети.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code) return;
    setLoading(true);
    setErrorMessage("");
    try {
      const res = await fetch(`${API_URL}/api/auth/verify-code`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, code }),
      });
      const data = await res.json() as { success: boolean; token: string; clientName: string; error?: string };
      if (res.ok && data.success) {
        localStorage.setItem("client_token", data.token);
        localStorage.setItem("client_name", data.clientName);
        setToken(data.token);
        setClientName(data.clientName);
        setStep("dashboard");
      } else {
        setErrorMessage(data.error || "Неверный код.");
      }
    } catch (err) {
      console.error(err);
      setErrorMessage("Ошибка верификации.");
    } finally {
      setLoading(false);
    }
  };

  const handleCancelAppointment = async (id: string) => {
    if (!window.confirm("Вы уверены, что хотите отменить эту запись?")) return;
    setErrorMessage("");
    try {
      const res = await fetch(`${API_URL}/api/client/appointments/${id}/cancel`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (res.ok) {
        fetchAppointments();
      } else {
        const errData = await res.json() as { error?: string };
        setErrorMessage(errData.error || "Не удалось отменить запись.");
      }
    } catch (err) {
      console.error(err);
      setErrorMessage("Ошибка сети при отмене записи.");
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("client_token");
    localStorage.removeItem("client_name");
    setToken(null);
    setClientName("");
    setStep("phone");
    setPhone("");
    setCode("");
    setDemoCode(null);
    setAppointments([]);
  };

  const upcoming = appointments.filter(
    (a) => a.status === "pending" || a.status === "confirmed"
  );
  const history = appointments.filter(
    (a) => a.status === "completed" || a.status === "cancelled" || a.status === "no_show"
  );

  const getStatusBadge = (status: string) => {
    const styles: Record<string, string> = {
      pending: "bg-amber-500/10 text-amber-400 border-amber-500/20",
      confirmed: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
      completed: "bg-zinc-500/10 text-zinc-400 border-zinc-500/20",
      cancelled: "bg-rose-500/10 text-rose-400 border-rose-500/20",
      no_show: "bg-red-500/10 text-red-400 border-red-500/20",
    };
    const labels: Record<string, string> = {
      pending: "Ожидает",
      confirmed: "Подтверждено",
      completed: "Выполнено",
      cancelled: "Отменено",
      no_show: "Неявка",
    };
    return (
      <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${styles[status] || ""}`}>
        {labels[status] || status}
      </span>
    );
  };

  const getPaymentBadge = (status: string) => {
    const styles: Record<string, string> = {
      unpaid: "bg-zinc-800 text-zinc-400 border-zinc-700",
      deposit_paid: "bg-blue-500/10 text-blue-400 border-blue-500/20",
      fully_paid: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
    };
    const labels: Record<string, string> = {
      unpaid: "Не оплачено",
      deposit_paid: "Предоплата 500₽",
      fully_paid: "Оплачено",
    };
    return (
      <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${styles[status] || ""}`}>
        {labels[status] || status}
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-white flex flex-col font-sans">
      {/* Header */}
      <header className="border-b border-zinc-800/80 bg-zinc-950/60 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
          <Link to="/" className="text-xl font-bold tracking-wider text-amber-500 hover:text-amber-400 transition-colors">
            BARBER<span className="text-white">FLOW</span>
          </Link>
          {step === "dashboard" && (
            <button
              onClick={handleLogout}
              className="px-4 py-1.5 rounded-xl border border-zinc-800 hover:border-zinc-700 text-sm hover:bg-zinc-900 transition-all font-medium text-zinc-400 hover:text-white"
            >
              Выйти
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-10 flex flex-col justify-center">
        {errorMessage && (
          <div className="mb-6 p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm">
            {errorMessage}
          </div>
        )}

        {/* STEP 1: Phone Login */}
        {step === "phone" && (
          <div className="max-w-md w-full mx-auto bg-zinc-900/40 border border-zinc-800/80 backdrop-blur-xl rounded-3xl p-8 shadow-2xl">
            <h2 className="text-2xl font-bold mb-2 text-center text-zinc-100">Личный кабинет</h2>
            <p className="text-zinc-400 text-sm text-center mb-6">
              Введите номер телефона, чтобы посмотреть свои записи и управлять ими
            </p>
            <form onSubmit={handleSendCode} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-2">
                  Номер телефона
                </label>
                <input
                  type="tel"
                  placeholder="+7 (999) 111-22-33"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full bg-zinc-950/80 border border-zinc-800/80 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/10 transition-all placeholder:text-zinc-600"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-amber-500 hover:bg-amber-400 text-black font-semibold py-3 rounded-xl transition-all shadow-lg shadow-amber-500/10 flex items-center justify-center gap-2"
              >
                {loading ? "Отправка..." : "Получить код доступа"}
              </button>
            </form>
          </div>
        )}

        {/* STEP 2: Code Verification */}
        {step === "code" && (
          <div className="max-w-md w-full mx-auto bg-zinc-900/40 border border-zinc-800/80 backdrop-blur-xl rounded-3xl p-8 shadow-2xl">
            <h2 className="text-2xl font-bold mb-2 text-center text-zinc-100">Подтверждение входа</h2>
            <p className="text-zinc-400 text-sm text-center mb-6">
              Код авторизации отправлен на ваш аккаунт
            </p>

            {infoMessage && (
              <div className="mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs text-center font-medium">
                {infoMessage}
              </div>
            )}

            {demoCode && (
              <div className="mb-6 p-4 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs text-center">
                Тестовый код для демо-входа: <strong className="text-white text-base ml-1 tracking-widest">{demoCode}</strong>
              </div>
            )}

            <form onSubmit={handleVerifyCode} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-2">
                  Код подтверждения
                </label>
                <input
                  type="text"
                  placeholder="123456"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full bg-zinc-950/80 border border-zinc-800/80 rounded-xl px-4 py-3 text-white text-center text-xl font-bold tracking-widest focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/10 transition-all placeholder:text-zinc-700"
                  required
                />
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep("phone")}
                  className="flex-1 border border-zinc-800 hover:border-zinc-700 text-zinc-300 font-semibold py-3 rounded-xl transition-all"
                >
                  Назад
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 bg-amber-500 hover:bg-amber-400 text-black font-semibold py-3 rounded-xl transition-all shadow-lg shadow-amber-500/10 flex items-center justify-center"
                >
                  {loading ? "Проверка..." : "Войти"}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* STEP 3: Client Dashboard */}
        {step === "dashboard" && (
          <div className="space-y-8 animate-fade-in">
            {/* Hero Profile Panel */}
            <div className="bg-zinc-900/30 border border-zinc-800/80 backdrop-blur-xl rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6 shadow-2xl relative overflow-hidden">
              <div className="absolute top-0 right-0 w-64 h-64 bg-amber-500/5 rounded-full blur-3xl -z-10"></div>
              <div>
                <span className="text-amber-500 text-xs font-semibold uppercase tracking-wider">Личный кабинет</span>
                <h1 className="text-3xl font-extrabold text-white tracking-wide mt-1">
                  Привет, {clientName || "Гость"}!
                </h1>
                <p className="text-zinc-400 text-sm mt-1">Рады видеть тебя снова. Здесь ты можешь контролировать свои визиты.</p>
              </div>
              <Link
                to="/"
                className="bg-amber-500 hover:bg-amber-400 text-black font-semibold px-6 py-3 rounded-xl transition-all shadow-lg shadow-amber-500/10 hover:shadow-amber-500/20 text-center flex-shrink-0"
              >
                + Записаться на сеанс
              </Link>
            </div>

            {/* Upcoming Appointments */}
            <div>
              <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
                <span className="w-2.5 h-2.5 bg-amber-500 rounded-full"></span>
                Предстоящие визиты ({upcoming.length})
              </h2>
              {upcoming.length === 0 ? (
                <div className="bg-zinc-900/10 border border-zinc-800/60 rounded-2xl p-8 text-center text-zinc-500 text-sm">
                  У вас нет предстоящих записей. Самое время запланировать новый визит!
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {upcoming.map((apt) => (
                    <div
                      key={apt._id}
                      className="bg-zinc-900/30 border border-zinc-800/60 rounded-2xl p-5 hover:border-zinc-700/80 transition-all flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex justify-between items-start gap-2 mb-3">
                          <h3 className="font-bold text-zinc-100">{apt.service}</h3>
                          <div className="flex flex-col items-end gap-1.5">
                            {getStatusBadge(apt.status)}
                            {getPaymentBadge(apt.paymentStatus)}
                          </div>
                        </div>
                        <div className="space-y-1.5 text-sm text-zinc-400 mb-5">
                          <p className="flex items-center gap-2">
                            <span className="text-zinc-600">Дата:</span> {apt.date}
                          </p>
                          <p className="flex items-center gap-2">
                            <span className="text-zinc-600">Время:</span> {apt.exactTime}
                          </p>
                          <p className="flex items-center gap-2">
                            <span className="text-zinc-600">Мастер:</span> {apt.masterId ? apt.masterId.name : "Любой доступный"}
                          </p>
                        </div>
                      </div>
                      {apt.status !== "cancelled" && (
                        <button
                          onClick={() => handleCancelAppointment(apt._id)}
                          className="w-full py-2 rounded-xl border border-rose-500/20 hover:border-rose-500/40 text-rose-400 text-xs font-semibold hover:bg-rose-500/5 transition-all mt-auto"
                        >
                          Отменить запись
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Visit History */}
            <div>
              <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
                <span className="w-2.5 h-2.5 bg-zinc-600 rounded-full"></span>
                История посещений ({history.length})
              </h2>
              {history.length === 0 ? (
                <div className="bg-zinc-900/10 border border-zinc-800/60 rounded-2xl p-8 text-center text-zinc-500 text-sm">
                  История посещений пока пуста.
                </div>
              ) : (
                <div className="overflow-hidden border border-zinc-800/60 rounded-2xl bg-zinc-900/10">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-zinc-800/80 bg-zinc-900/30 text-zinc-400 font-medium">
                          <th className="p-4">Услуга</th>
                          <th className="p-4">Дата и время</th>
                          <th className="p-4">Мастер</th>
                          <th className="p-4 text-right">Статус</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/50">
                        {history.map((apt) => (
                          <tr key={apt._id} className="hover:bg-zinc-900/20 transition-all">
                            <td className="p-4 font-semibold text-zinc-200">{apt.service}</td>
                            <td className="p-4 text-zinc-400">
                              {apt.date} в {apt.exactTime}
                            </td>
                            <td className="p-4 text-zinc-400">
                              {apt.masterId ? apt.masterId.name : "Любой"}
                            </td>
                            <td className="p-4 text-right">{getStatusBadge(apt.status)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-900 bg-zinc-950 py-6 text-center text-zinc-600 text-xs">
        <p>© 2026 Barber Flow. Все права защищены.</p>
      </footer>
    </div>
  );
};

export default ClientDashboard;
