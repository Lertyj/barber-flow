require("dotenv").config();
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

// ------------------- СХЕМЫ БД -------------------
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
  },
  { timestamps: true },
);
const Appointment = mongoose.model("Appointment", appointmentSchema);

// Хранение chat_id пользователей Telegram, которые написали /start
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

// Очередь отложенных уведомлений для пользователей, которые ещё не написали /start
const pendingNotificationSchema = new mongoose.Schema({
  username: { type: String, required: true, lowercase: true, trim: true },
  message: { type: String, required: true },
  createdAt: { type: Date, default: Date.now, expires: 86400 }, // удалять через 24 часа (опционально)
});
const PendingNotification = mongoose.model(
  "PendingNotification",
  pendingNotificationSchema,
);

const bot = new Telegraf(process.env.BOT_TOKEN);

// Хранилище для процесса отклонения (предотвращает множественные меню)
const declineProcess = new Map(); // key: chatId, value: appointmentId

// Автоочистка через 5 минут
setInterval(() => {
  const now = Date.now();
  for (const [chatId, data] of declineProcess.entries()) {
    if (data.createdAt && now - data.createdAt > 5 * 60 * 1000) {
      declineProcess.delete(chatId);
    }
  }
}, 60 * 1000);

// ------------------- ФУНКЦИЯ ОТПРАВКИ ИЛИ СОХРАНЕНИЯ УВЕДОМЛЕНИЯ -------------------
async function sendOrStoreNotification(username, message) {
  if (!username) return false;
  const cleanUsername = username.replace(/^@/, "").toLowerCase();
  const user = await TelegramUser.findOne({ username: cleanUsername });

  if (user && user.chatId) {
    try {
      await bot.telegram.sendMessage(user.chatId, message, {
        parse_mode: "Markdown",
      });
      console.log(`✅ Уведомление отправлено @${cleanUsername}`);
      return true;
    } catch (e) {
      console.error(`❌ Ошибка отправки @${cleanUsername}:`, e.message);
      // При ошибке (например, пользователь заблокировал бота) тоже сохраняем в очередь
      await PendingNotification.create({ username: cleanUsername, message });
      return false;
    }
  } else {
    // Пользователь ещё не написал /start – сохраняем в очередь
    console.log(
      `⏳ Пользователь @${cleanUsername} не зарегистрирован. Сохраняем уведомление в очередь.`,
    );
    await PendingNotification.create({ username: cleanUsername, message });
    return false;
  }
}

// ------------------- ОБРАБОТЧИК /start (с отправкой накопленных уведомлений) -------------------
bot.start(async (ctx) => {
  const chatId = ctx.chat.id;
  const username = ctx.from.username;

  if (!username) {
    return ctx.reply(
      "❌ Пожалуйста, установите username в настройках Telegram, чтобы получать уведомления о записях.",
    );
  }

  try {
    // Регистрируем пользователя
    await TelegramUser.findOneAndUpdate(
      { username: username.toLowerCase() },
      { chatId, updatedAt: new Date() },
      { upsert: true },
    );

    // Забираем все отложенные уведомления для этого пользователя
    const pending = await PendingNotification.find({
      username: username.toLowerCase(),
    });
    if (pending.length > 0) {
      await ctx.reply(
        `📬 У вас есть ${pending.length} неотправленных уведомлений. Отправляю...`,
      );
      for (const notif of pending) {
        try {
          await ctx.telegram.sendMessage(chatId, notif.message, {
            parse_mode: "Markdown",
          });
          console.log(`✅ Отложенное уведомление отправлено @${username}`);
        } catch (e) {
          console.error(
            `❌ Ошибка при отправке отложенного уведомления: ${e.message}`,
          );
        }
      }
      await PendingNotification.deleteMany({
        username: username.toLowerCase(),
      });
    } else {
      await ctx.reply(
        "✅ Вы успешно зарегистрированы! Теперь вы будете получать уведомления о статусе ваших записей.\n\n💡 Если вы уже сделали бронирование, уведомление придёт автоматически.",
      );
    }
  } catch (err) {
    console.error("Start command error:", err);
    ctx.reply("❌ Произошла ошибка. Пожалуйста, попробуйте позже.");
  }
});

// ------------------- API: слоты -------------------
app.get("/api/slots", async (req, res) => {
  const { date } = req.query;
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: "Invalid date format" });
  }
  try {
    const possibleSlots = [];
    for (let hour = 8; hour <= 19; hour++) {
      const timeStr = `${hour.toString().padStart(2, "0")}:00`;
      possibleSlots.push(timeStr);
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

// ------------------- API: бронирование -------------------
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
      const today = new Date().toISOString().split("T")[0];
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
        `✂️ *New Booking Request!*\n\n` +
          `👤 *Name:* ${name}\n📞 *Phone:* ${phone}\n🔥 *Service:* ${service}\n` +
          `📅 *Date:* ${date}\n⏰ *Time:* ${exactTime}\n🆔 *ID:* ${appointment._id}\n` +
          (telegramUsername ? `📱 *TG:* @${telegramUsername}` : ""),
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

// ------------------- CONFIRM -------------------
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

    // Найти дубликаты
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

    if (
      appointment.telegramUsername &&
      appointment.telegramUsername.trim() !== ""
    ) {
      const message = `✅ *Appointment Confirmed!*\n\nDear ${appointment.customerName}, your booking on ${appointment.date} at ${appointment.exactTime} is confirmed.\nWe look forward to seeing you.`;
      await sendOrStoreNotification(appointment.telegramUsername, message);
    }

    await ctx.editMessageText(
      `✅ *Confirmed* #${appointmentId}\n\n👤 ${appointment.customerName}\n📅 ${appointment.date} ${appointment.exactTime}\n\n${duplicates.length} duplicate(s) declined.`,
      { parse_mode: "Markdown" },
    );
  } catch (err) {
    console.error("Confirmation error:", err);
    await ctx.reply(`❌ Error confirming: ${err.message}`);
  }
});

// ------------------- DECLINE (открыть меню причин) -------------------
bot.action(/^d_(.+)/, async (ctx) => {
  const appointmentId = ctx.match[1];
  const chatId = ctx.chat.id;

  if (declineProcess.has(chatId)) {
    await ctx
      .answerCbQuery({ text: "Меню уже открыто", show_alert: false })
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
        [
          Markup.button.callback(
            "✏️ Custom reason (type yourself)",
            `dc_${appointmentId}`,
          ),
        ],
      ]),
    );
  } catch (err) {
    console.error("Decline menu error:", err);
    await ctx.reply("Failed to open decline menu. Please try again.");
    declineProcess.delete(chatId);
  }
});

// ------------------- Обработка выбора причины -------------------
bot.action(/^dt_(.+)/, async (ctx) => {
  const appointmentId = ctx.match[1];
  await finalizeDecline(ctx, appointmentId, "Time slot already taken.");
});

bot.action(/^da_(.+)/, async (ctx) => {
  const appointmentId = ctx.match[1];
  await finalizeDecline(ctx, appointmentId, "Please choose another time.");
});

bot.action(/^du_(.+)/, async (ctx) => {
  const appointmentId = ctx.match[1];
  await finalizeDecline(ctx, appointmentId, "Service temporarily unavailable.");
});

bot.action(/^dc_(.+)/, async (ctx) => {
  const appointmentId = ctx.match[1];
  const chatId = ctx.chat.id;
  const step = declineProcess.get(chatId);
  if (step && step.appointmentId === appointmentId) {
    step.awaitingCustom = true;
    declineProcess.set(chatId, step);
    await ctx.answerCbQuery().catch(() => {});
    await ctx.reply("✏️ Please type your custom reason as a text message:");
  } else {
    await ctx.reply("❌ Session expired, please press Decline again.");
  }
});

// Обработчик текста для кастомной причины
bot.on("text", async (ctx) => {
  const chatId = ctx.chat.id;
  const step = declineProcess.get(chatId);
  if (step && step.awaitingCustom) {
    const reason = ctx.message.text;
    await finalizeDecline(ctx, step.appointmentId, reason);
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
      const message = `❌ *Appointment Declined*\n\nHello ${appointment.customerName},\nYour booking on ${appointment.date} at ${appointment.exactTime} has been declined.\nReason: ${reason}\n\nPlease book again with a different time.`;
      await sendOrStoreNotification(appointment.telegramUsername, message);
    }

    await ctx.reply(
      `✅ Appointment #${appointmentId} declined. Reason: ${reason}`,
    );
    try {
      await ctx.telegram.sendMessage(
        process.env.ADMIN_TG_ID,
        `❌ *Declined* #${appointmentId}\nReason: ${reason}`,
        { parse_mode: "Markdown" },
      );
    } catch (e) {}
  } catch (err) {
    console.error("Decline finalize error:", err);
    await ctx.reply(`❌ Error declining: ${err.message}`);
  }
}

// ------------------- ЗАПУСК -------------------
bot.launch().catch((err) => console.error("Bot launch error:", err));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));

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
