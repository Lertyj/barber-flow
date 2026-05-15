require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const { Telegraf, Markup } = require("telegraf");

const app = express();
app.use(
  cors({
    origin: [
      "https://barber-flow-template.netlify.app",
      "http://localhost:5173",
    ],
    methods: ["POST", "GET"],
    credentials: true,
  }),
);
app.use(express.json());

// MongoDB Connection
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("✅ MongoDB Connected"))
  .catch((err) => console.error("❌ DB Error:", err));

// Appointment Model (Updated with Date and Time)
const Appointment = mongoose.model(
  "Appointment",
  new mongoose.Schema({
    customerName: String,
    customerPhone: String,
    service: String,
    date: String,
    time: String,
    status: { type: String, default: "pending" },
  }),
);

const bot = new Telegraf(process.env.BOT_TOKEN);
app.get("/", (req, res) => res.send("Server is awake!"));

// API Endpoint for Booking
app.post("/api/book", async (req, res) => {
  try {
    const { name, phone, service, date, time } = req.body;

    // Save to Database
    const appointment = await Appointment.create({
      customerName: name,
      customerPhone: phone,
      service,
      date,
      time,
    });

    // Send Notification to Telegram
    await bot.telegram.sendMessage(
      process.env.ADMIN_TG_ID,
      `✂️ *New Booking Request!*\n\n👤 *Name:* ${name}\n📞 *Phone:* ${phone}\n🔥 *Service:* ${service}\n📅 *Date:* ${date}\n⏰ *Time:* ${time}`,
      {
        parse_mode: "Markdown",
        ...Markup.inlineKeyboard([
          [
            Markup.button.callback(
              "✅ Confirm Appointment",
              `confirm_${appointment._id}`,
            ),
          ],
        ]),
      },
    );

    res.status(200).json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Bot Action Handling
bot.action(/confirm_(.+)/, async (ctx) => {
  const appointmentId = ctx.match[1];
  try {
    await Appointment.findByIdAndUpdate(appointmentId, { status: "confirmed" });
    ctx.editMessageText(`✅ Appointment #${appointmentId} has been confirmed!`);
  } catch (err) {
    ctx.reply("❌ Error confirming the appointment.");
  }
});

bot.launch();
app.listen(process.env.PORT || 5000, () => console.log("🚀 Server is running"));
