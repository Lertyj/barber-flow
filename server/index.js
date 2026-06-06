require("dotenv").config();
const moment = require("moment-timezone");

const SYSTEM_TIMEZONE = process.env.TIMEZONE || "UTC";
console.log(`🕒 System timezone: ${SYSTEM_TIMEZONE}`);

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const { Telegraf, Markup } = require("telegraf");
const rateLimit = require("express-rate-limit");
const helmet = require("helmet");
const { body, validationResult } = require("express-validator");

const requiredEnv = ["MONGO_URI", "BOT_TOKEN", "ADMIN_TG_ID"];
const missingEnv = requiredEnv.filter((key) => !process.env[key]);
if (missingEnv.length > 0) {
  console.error(`❌ Missing: ${missingEnv.join(", ")}`);
  process.exit(1);
}
console.log("✅ Environment variables OK");

const app = express();
app.use(helmet());

const allowedOrigins = [
  "http://localhost:5173",
  "https://barber-flow-template.netlify.app",
];
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    methods: ["POST", "GET"],
    credentials: true,
  }),
);
app.use(express.json());

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  message: { error: "Too many booking attempts, please try again later." },
});
app.use("/api/", limiter);

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("✅ MongoDB Connected"))
  .catch((err) => console.error("❌ DB Error:", err));

// ------------------- SCHEMAS -------------------
const appointmentSchema = new mongoose.Schema(
  {
    customerName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 50,
    },
    customerPhone: { type: String, required: true, trim: true },
    telegramUsername: { type: String, trim: true, default: "" },
    service: { type: String, required: true, trim: true },
    date: { type: String, required: true },
    exactTime: { type: String, required: true },
    status: {
      type: String,
      default: "pending",
      enum: ["pending", "confirmed", "cancelled", "completed"],
    },
    cancellationReason: { type: String, default: "" },
    reminder24hSent: { type: Boolean, default: false },
    reminder6hSent: { type: Boolean, default: false },
    reminder15minSent: { type: Boolean, default: false },
  },
  { timestamps: true },
);
const Appointment = mongoose.model("Appointment", appointmentSchema);

const telegramUserSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
  },
  chatId: { type: Number, required: true },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});
const TelegramUser = mongoose.model("TelegramUser", telegramUserSchema);

const pendingNotificationSchema = new mongoose.Schema({
  username: { type: String, required: true, lowercase: true, trim: true },
  message: { type: String, required: true },
  createdAt: { type: Date, default: Date.now, expires: 86400 },
});
const PendingNotification = mongoose.model(
  "PendingNotification",
  pendingNotificationSchema,
);

const bot = new Telegraf(process.env.BOT_TOKEN);
const declineProcess = new Map();

setInterval(() => {
  const now = Date.now();
  for (const [chatId, data] of declineProcess.entries()) {
    if (data.createdAt && now - data.createdAt > 5 * 60 * 1000) {
      declineProcess.delete(chatId);
    }
  }
}, 60 * 1000);

// ------------------- UTILS -------------------
function generateGoogleCalendarUrl(apt) {
  const [year, month, day] = apt.date.split("-");
  const [hour, minute] = apt.exactTime.split(":");
  const start = `${year}${month}${day}T${hour}${minute}00`;
  const endHour = (Number(hour) + 1).toString().padStart(2, "0");
  const end = `${year}${month}${day}T${endHour}${minute}00`;

  const title = encodeURIComponent(`Barber: ${apt.service}`);
  const details = encodeURIComponent(
    `Customer: ${apt.customerName}\nPhone: ${apt.customerPhone}\nService: ${apt.service}\nBooking ID: ${apt._id}`,
  );
  const location = encodeURIComponent("Barber Shop");
  return `https://www.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${start}/${end}&details=${details}&location=${location}&sf=true&output=xml`;
}

async function sendOrStoreNotification(username, message) {
  if (!username) return false;
  const cleanUsername = username.replace(/^@/, "").toLowerCase();
  const user = await TelegramUser.findOne({ username: cleanUsername });
  if (user && user.chatId) {
    try {
      await bot.telegram.sendMessage(user.chatId, message, {
        parse_mode: "Markdown",
      });
      console.log(`✅ Notification sent to @${cleanUsername}`);
      return true;
    } catch (e) {
      console.error(`❌ Error sending to @${cleanUsername}:`, e.message);
      await PendingNotification.create({ username: cleanUsername, message });
      return false;
    }
  } else {
    console.log(`⏳ User @${cleanUsername} not registered. Storing in queue.`);
    await PendingNotification.create({ username: cleanUsername, message });
    return false;
  }
}

// ------------------- REMINDERS (исправленные с moment-timezone) -------------------
async function sendReminders() {
  const now = moment.tz(SYSTEM_TIMEZONE);
  console.log(`🕒 Checking reminders at ${now.format()}`);

  const todayStr = now.format("YYYY-MM-DD");
  const appointments = await Appointment.find({
    status: "confirmed",
    date: { $gte: todayStr },
  });

  for (const apt of appointments) {
    const aptDateTime = moment.tz(
      `${apt.date} ${apt.exactTime}`,
      SYSTEM_TIMEZONE,
    );
    const diffMinutes = aptDateTime.diff(now, "minutes");
    if (diffMinutes < 0) {
      if (apt.status === "confirmed") {
        apt.status = "completed";
        await apt.save();
        console.log(`📅 #${apt._id} marked as completed (past appointment)`);
      }
      continue;
    }

    console.log(
      `📅 #${apt._id} ${apt.date} ${apt.exactTime} → diff = ${diffMinutes.toFixed(1)} min`,
    );

    async function sendWithButtons(message, type) {
      const username = apt.telegramUsername?.replace(/^@/, "").toLowerCase();
      const user = username ? await TelegramUser.findOne({ username }) : null;
      if (user && user.chatId) {
        await bot.telegram.sendMessage(user.chatId, message, {
          parse_mode: "Markdown",
          ...Markup.inlineKeyboard([
            [
              Markup.button.callback(
                "✅ I'll come",
                `remind_confirm_${apt._id}`,
              ),
              Markup.button.callback(
                "❌ Cancel booking",
                `remind_cancel_${apt._id}`,
              ),
            ],
          ]),
        });
        console.log(
          `✅ ${type} reminder sent to @${username} for ${apt.date} ${apt.exactTime}`,
        );
      } else {
        await sendOrStoreNotification(apt.telegramUsername, message);
      }
    }

    // 24 часа (1440 мин) с допуском ±2 часа (1320–1560)
    if (!apt.reminder24hSent && diffMinutes >= 1320 && diffMinutes <= 1560) {
      const message = `⏰ *Reminder (24 hours before)*\n\nHello ${apt.customerName},\nyou have an appointment tomorrow at ${apt.exactTime}.\nService: ${apt.service}\n\nWe look forward to seeing you!`;
      await sendWithButtons(message, "24h");
      apt.reminder24hSent = true;
      await apt.save();
    }
    // 6 часов (360 мин) с допуском ±1 час (300–420)
    else if (!apt.reminder6hSent && diffMinutes >= 300 && diffMinutes <= 420) {
      const message = `⏰ *Reminder (6 hours before)*\n\nHello ${apt.customerName},\nyou have an appointment today at ${apt.exactTime}.\nService: ${apt.service}\n\nWe look forward to seeing you!`;
      await sendWithButtons(message, "6h");
      apt.reminder6hSent = true;
      await apt.save();
    }
    // 15 минут с допуском ±10 минут (5–25)
    else if (!apt.reminder15minSent && diffMinutes >= 5 && diffMinutes <= 25) {
      const message = `⏰ *Reminder (15 minutes before)*\n\nHello ${apt.customerName},\nyour appointment is in 15 minutes at ${apt.exactTime}.\nService: ${apt.service}\n\nWe look forward to seeing you!`;
      await sendWithButtons(message, "15min");
      apt.reminder15minSent = true;
      await apt.save();
    }
  }
}

// ------------------- /start HANDLER -------------------
bot.start(async (ctx) => {
  const chatId = ctx.chat.id;
  const username = ctx.from.username;
  if (!username) {
    return ctx.reply(
      "❌ Please set a Telegram username to receive booking notifications.",
    );
  }
  try {
    await TelegramUser.findOneAndUpdate(
      { username: username.toLowerCase() },
      { chatId, updatedAt: new Date() },
      { upsert: true },
    );
    const pending = await PendingNotification.find({
      username: username.toLowerCase(),
    });
    if (pending.length > 0) {
      await ctx.reply(
        `📬 You have ${pending.length} pending notification(s). Sending now...`,
      );
      for (const notif of pending) {
        try {
          await ctx.telegram.sendMessage(chatId, notif.message, {
            parse_mode: "Markdown",
          });
        } catch (e) {
          console.error(`❌ Error sending pending: ${e.message}`);
        }
      }
      await PendingNotification.deleteMany({
        username: username.toLowerCase(),
      });
    } else {
      await ctx.reply(
        "✅ Registered! You'll receive notifications about your bookings.\n\n💡 If you already made a booking, a notification will arrive automatically.",
      );
    }
  } catch (err) {
    console.error("Start error:", err);
    ctx.reply("❌ Error. Try again later.");
  }
});

// ------------------- REMINDER BUTTON HANDLERS -------------------
bot.action(/^remind_confirm_(.+)/, async (ctx) => {
  const appointmentId = ctx.match[1];
  await ctx.answerCbQuery().catch(() => {});
  try {
    const apt = await Appointment.findById(appointmentId);
    if (!apt) {
      await ctx.reply("❌ Appointment not found.");
      return;
    }
    if (apt.status !== "confirmed") {
      await ctx.reply(
        `⚠️ Appointment already ${apt.status === "cancelled" ? "cancelled" : "modified"}.`,
      );
      return;
    }
    await ctx.reply(
      `✅ Thank you, ${apt.customerName}! See you on ${apt.date} at ${apt.exactTime}.`,
    );
  } catch (err) {
    console.error("Confirm reminder error:", err);
    await ctx.reply("❌ Error confirming.");
  }
});

bot.action(/^remind_cancel_(.+)/, async (ctx) => {
  const appointmentId = ctx.match[1];
  await ctx.answerCbQuery().catch(() => {});
  try {
    const apt = await Appointment.findById(appointmentId);
    if (!apt) {
      await ctx.reply("❌ Appointment not found.");
      return;
    }
    if (apt.status !== "confirmed") {
      await ctx.reply(
        `⚠️ Appointment already ${apt.status === "cancelled" ? "cancelled" : "inactive"}.`,
      );
      return;
    }
    apt.status = "cancelled";
    apt.cancellationReason = "Cancelled by client via reminder";
    await apt.save();
    await ctx.reply(
      `❌ Your booking on ${apt.date} at ${apt.exactTime} has been cancelled.`,
    );
    await bot.telegram.sendMessage(
      process.env.ADMIN_TG_ID,
      `❌ *Client cancelled*\n\n👤 ${apt.customerName}\n📅 ${apt.date} ${apt.exactTime}\n✂️ ${apt.service}\n📱 TG: @${apt.telegramUsername}\nReason: reminder button`,
      { parse_mode: "Markdown" },
    );
  } catch (err) {
    console.error("Cancel reminder error:", err);
    await ctx.reply("❌ Failed to cancel. Try later.");
  }
});

// ------------------- API: SLOTS -------------------
app.get("/api/slots", async (req, res) => {
  const { date } = req.query;
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: "Invalid date format" });
  }
  try {
    const possibleSlots = [];
    for (let hour = 8; hour <= 23; hour++) {
      possibleSlots.push(`${hour.toString().padStart(2, "0")}:00`);
    }
    const confirmed = await Appointment.find({
      date,
      status: "confirmed",
      exactTime: { $in: possibleSlots },
    }).select("exactTime -_id");
    const bookedTimes = confirmed.map((a) => a.exactTime);
    const slots = possibleSlots.map((time) => ({
      time,
      isBooked: bookedTimes.includes(time),
    }));
    res.json({ slots });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

// ------------------- PING ENDPOINT -------------------
app.get("/ping", (req, res) => {
  res.status(200).send("ok");
});

// ------------------- API: BOOK (исправлена проверка даты) -------------------
app.post(
  "/api/book",
  [
    body("name").trim().isLength({ min: 2, max: 50 }),
    body("phone").matches(/^[+\d\s()\-]{7,20}$/),
    body("service").notEmpty(),
    body("date").isISO8601(),
    body("exactTime").matches(/^([0-1]?[0-9]|2[0-3]):00$/),
    body("telegramUsername").optional().isString().trim(),
  ],
  async (req, res) => {
    console.log("📨 Request received:", req.body);
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    try {
      const { name, phone, service, date, exactTime, telegramUsername } =
        req.body;
      const today = moment.tz(SYSTEM_TIMEZONE).format("YYYY-MM-DD");
      if (date < today) {
        return res
          .status(400)
          .json({ error: "Cannot book a date in the past" });
      }
      const appointment = await Appointment.create({
        customerName: name,
        customerPhone: phone,
        telegramUsername: telegramUsername || "",
        service,
        date,
        exactTime,
        status: "pending",
      });
      await bot.telegram.sendMessage(
        process.env.ADMIN_TG_ID,
        `✂️ *New Booking Request!*\n\n👤 *Name:* ${name}\n📞 *Phone:* ${phone}\n🔥 *Service:* ${service}\n📅 *Date:* ${date}\n⏰ *Time:* ${exactTime}\n🆔 *ID:* ${appointment._id}\n${telegramUsername ? `📱 *TG:* @${telegramUsername}` : ""}`,
        {
          parse_mode: "Markdown",
          ...Markup.inlineKeyboard([
            [
              Markup.button.callback("✅ Confirm", `c_${appointment._id}`),
              Markup.button.callback("❌ Decline", `d_${appointment._id}`),
            ],
          ]),
        },
      );
      res.status(200).json({ success: true, appointmentId: appointment._id });
    } catch (err) {
      console.error("Booking error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  },
);

// ------------------- CONFIRM (ADMIN) + GOOGLE CALENDAR BUTTON FOR BOTH -------------------
bot.action(/^c_(.+)/, async (ctx) => {
  const appointmentId = ctx.match[1];
  try {
    await ctx.answerCbQuery().catch(() => {});
    const appointment = await Appointment.findById(appointmentId);
    if (!appointment) {
      await ctx.reply("❌ Appointment not found.");
      return;
    }
    if (appointment.status !== "pending") {
      await ctx.reply(`⚠️ Already processed (status: ${appointment.status}).`);
      return;
    }
    if (!appointment.exactTime) {
      await ctx.reply("❌ Old format appointment. Please rebook.");
      return;
    }

    appointment.status = "confirmed";
    await appointment.save();

    // Отклоняем дубликаты на тот же слот
    const duplicates = await Appointment.find({
      _id: { $ne: appointmentId },
      date: appointment.date,
      exactTime: appointment.exactTime,
      status: "pending",
    });
    for (const dup of duplicates) {
      dup.status = "cancelled";
      dup.cancellationReason = "Time slot was taken by another client.";
      await dup.save();
      if (dup.telegramUsername && dup.telegramUsername.trim() !== "") {
        const message = `❌ *Appointment Cancelled*\n\nHello ${dup.customerName}, your booking on ${dup.date} at ${dup.exactTime} has been declined because: ${dup.cancellationReason}\nPlease choose another time.`;
        await sendOrStoreNotification(dup.telegramUsername, message);
      }
    }

    // 1. Отправляем клиенту подтверждение + кнопку Google Calendar
    if (
      appointment.telegramUsername &&
      appointment.telegramUsername.trim() !== ""
    ) {
      const confirmMessage = `✅ *Appointment Confirmed!*\n\nDear ${appointment.customerName}, your booking on ${appointment.date} at ${appointment.exactTime} is confirmed.\nWe look forward to seeing you.`;
      const calendarUrl = generateGoogleCalendarUrl(appointment);
      const user = await TelegramUser.findOne({
        username: appointment.telegramUsername.toLowerCase(),
      });
      if (user && user.chatId) {
        await bot.telegram.sendMessage(user.chatId, confirmMessage, {
          parse_mode: "Markdown",
          ...Markup.inlineKeyboard([
            Markup.button.url("➕ Add to Google Calendar", calendarUrl),
          ]),
        });
        console.log(
          `✅ Confirmation + Google Calendar button sent to @${appointment.telegramUsername}`,
        );
      } else {
        await sendOrStoreNotification(
          appointment.telegramUsername,
          confirmMessage,
        );
      }
    }

    // 2. Отправляем админу кнопку Google Calendar для этой записи
    const adminCalendarUrl = generateGoogleCalendarUrl(appointment);
    await bot.telegram.sendMessage(
      process.env.ADMIN_TG_ID,
      `📅 *Add to Calendar* for #${appointmentId}\n👤 ${appointment.customerName}\n📅 ${appointment.date} at ${appointment.exactTime}\n✂️ ${appointment.service}`,
      {
        parse_mode: "Markdown",
        ...Markup.inlineKeyboard([
          Markup.button.url("➕ Add to Google Calendar", adminCalendarUrl),
        ]),
      },
    );

    // Редактируем исходное сообщение админа (убираем кнопки Confirm/Decline)
    await ctx.editMessageText(
      `✅ *Confirmed* #${appointmentId}\n\n👤 ${appointment.customerName}\n📅 ${appointment.date} ${appointment.exactTime}\n\n${duplicates.length} duplicate(s) declined.`,
      { parse_mode: "Markdown" },
    );
  } catch (err) {
    console.error("Confirmation error:", err);
    await ctx.reply(`❌ Error confirming: ${err.message}`);
  }
});

// ------------------- DECLINE (ADMIN) -------------------
bot.action(/^d_(.+)/, async (ctx) => {
  const appointmentId = ctx.match[1];
  const chatId = ctx.chat.id;
  if (declineProcess.has(chatId)) {
    await ctx
      .answerCbQuery({ text: "Menu already open", show_alert: false })
      .catch(() => {});
    return;
  }
  declineProcess.set(chatId, { appointmentId, createdAt: Date.now() });
  try {
    await ctx.answerCbQuery().catch(() => {});
    await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(() => {});
    await ctx.reply(
      "Select a reason for declining:",
      Markup.inlineKeyboard([
        [
          Markup.button.callback(
            "⏰ Time slot already taken",
            `dt_${appointmentId}`,
          ),
        ],
        [
          Markup.button.callback(
            "🔄 Please choose another time",
            `da_${appointmentId}`,
          ),
        ],
        [
          Markup.button.callback(
            "🔧 Service temporarily unavailable",
            `du_${appointmentId}`,
          ),
        ],
        [Markup.button.callback("✏️ Custom reason", `dc_${appointmentId}`)],
      ]),
    );
  } catch (err) {
    console.error("Decline menu error:", err);
    await ctx.reply("Failed to open menu. Try again.");
    declineProcess.delete(chatId);
  }
});

bot.action(/^dt_(.+)/, async (ctx) =>
  finalizeDecline(ctx, ctx.match[1], "Time slot already taken."),
);
bot.action(/^da_(.+)/, async (ctx) =>
  finalizeDecline(ctx, ctx.match[1], "Please choose another time."),
);
bot.action(/^du_(.+)/, async (ctx) =>
  finalizeDecline(ctx, ctx.match[1], "Service temporarily unavailable."),
);
bot.action(/^dc_(.+)/, async (ctx) => {
  const appointmentId = ctx.match[1];
  const chatId = ctx.chat.id;
  const step = declineProcess.get(chatId);
  if (step && step.appointmentId === appointmentId) {
    step.awaitingCustom = true;
    declineProcess.set(chatId, step);
    await ctx.answerCbQuery().catch(() => {});
    await ctx.reply("✏️ Please type your custom reason:");
  } else {
    await ctx.reply("❌ Session expired. Press Decline again.");
  }
});

bot.on("text", async (ctx) => {
  const chatId = ctx.chat.id;
  const step = declineProcess.get(chatId);
  if (step && step.awaitingCustom) {
    await finalizeDecline(ctx, step.appointmentId, ctx.message.text);
    declineProcess.delete(chatId);
  }
});

async function finalizeDecline(ctx, appointmentId, reason) {
  try {
    await ctx.answerCbQuery().catch(() => {});
    const appointment = await Appointment.findById(appointmentId);
    if (!appointment) {
      await ctx.reply("❌ Appointment not found.");
      return;
    }
    if (appointment.status !== "pending") {
      await ctx.reply(`⚠️ Already processed (status: ${appointment.status}).`);
      return;
    }
    appointment.status = "cancelled";
    appointment.cancellationReason = reason;
    await appointment.save();
    if (
      appointment.telegramUsername &&
      appointment.telegramUsername.trim() !== ""
    ) {
      const message = `❌ *Appointment Declined*\n\nHello ${appointment.customerName},\nYour booking on ${appointment.date} at ${appointment.exactTime} has been declined.\nReason: ${reason}\n\nPlease book again.`;
      await sendOrStoreNotification(appointment.telegramUsername, message);
    }
    await ctx.reply(
      `✅ Appointment #${appointmentId} declined. Reason: ${reason}`,
    );
    await bot.telegram
      .sendMessage(
        process.env.ADMIN_TG_ID,
        `❌ *Declined* #${appointmentId}\nReason: ${reason}`,
        { parse_mode: "Markdown" },
      )
      .catch(() => {});
  } catch (err) {
    console.error("Decline finalize error:", err);
    await ctx.reply(`❌ Error declining: ${err.message}`);
  }
}

// ------------------- HEALTH (для Render) -------------------
app.get("/health", (req, res) => {
  res.status(200).send("ok");
});

// ------------------- START REMINDERS & SERVER -------------------
setInterval(
  () => sendReminders().catch((err) => console.error("Reminder error:", err)),
  5 * 60 * 1000,
);

setTimeout(
  () =>
    sendReminders().catch((err) =>
      console.error("Initial reminder error:", err),
    ),
  10000,
);

bot.launch().catch((err) => console.error("Bot launch error:", err));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});

process.on("SIGINT", () => {
  bot.stop("SIGINT");
  mongoose.connection.close();
  process.exit(0);
});
process.on("SIGTERM", () => {
  bot.stop("SIGTERM");
  mongoose.connection.close();
  process.exit(0);
});
