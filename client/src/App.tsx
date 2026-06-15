import React from "react";
import { Routes, Route } from "react-router-dom";
import BookingForm from "./components/BookingForm";
import AdminPanel from "./admin/AdminPanel";
import ClientDashboard from "./components/ClientDashboard";

const App: React.FC = () => {
  return (
    <Routes>
      <Route path="/" element={<BookingForm />} />
      <Route path="/admin" element={<AdminPanel />} />
      <Route path="/dashboard" element={<ClientDashboard />} />
    </Routes>
  );
};

export default App;
