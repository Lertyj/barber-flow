import dotenv from "dotenv";
dotenv.config();

import moment from "moment-timezone";
import express, { Request, Response, NextFunction } from "express";
import mongoose, { Document, Schema } from "mongoose";
import cors from "cors";
import { Telegraf, Markup, Context } from "telegraf";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { body, validationResult } from "express-validator";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";

const SYSTEM_TIMEZONE = process.env.TIMEZONE || "UTC";
console.log(`🕒 System timezone: ${SYSTEM_TIMEZONE}`);

const normalizePhone = (p: string) => p.replace(/[^\d]/g, "");

const requiredEnv = ["MONGO_URI", "BOT_TOKEN", "ADMIN_TG_ID", "JWT_SECRET", "ADMIN_PASSWORD"];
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
  "http://localhost:5174",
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
    methods: ["POST", "GET", "PUT", "DELETE"],
    credentials: true,
  })
);
app.use(express.json());

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: { error: "Too many requests, please try again later." },
});
app.use("/api/", limiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { error: "Too many authentication attempts, please try again later." },
});

const bookingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: "Too many booking attempts, please try again later." },
});

mongoose
  .connect(process.env.MONGO_URI!)
  .then(async () => {
    console.log("✅ MongoDB Connected");
    await seedData();
  })
  .catch((err) => console.error("❌ DB Error:", err));

// ------------------- SCHEMAS & INTERFACES -------------------
interface IAppointment extends Document {
  customerName: string;
  customerPhone: string;
  telegramUsername: string;
  service: string;
  date: string;
  exactTime: string;
  comment: string;
  status: "pending" | "confirmed" | "cancelled" | "completed" | "no_show";
  cancellationReason: string;
  reminder24hSent: boolean;
  reminder6hSent: boolean;
  reminder1hSent: boolean;
  reminder15minSent: boolean;
  masterId: mongoose.Types.ObjectId | null;
  paymentStatus: "unpaid" | "deposit_paid" | "fully_paid";
  depositAmount: number;
  createdAt: Date;
  updatedAt: Date;
}

const appointmentSchema = new Schema<IAppointment>(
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
    comment: { type: String, trim: true, maxlength: 500, default: "" },
    status: {
      type: String,
      default: "pending",
      enum: ["pending", "confirmed", "cancelled", "completed", "no_show"],
    },
    cancellationReason: { type: String, default: "" },
    reminder24hSent: { type: Boolean, default: false },
    reminder6hSent: { type: Boolean, default: false },
    reminder1hSent: { type: Boolean, default: false },
    reminder15minSent: { type: Boolean, default: false },
    masterId: { type: Schema.Types.ObjectId, ref: "Master", default: null },
    paymentStatus: {
      type: String,
      default: "unpaid",
      enum: ["unpaid", "deposit_paid", "fully_paid"],
    },
    depositAmount: { type: Number, default: 0 },
  },
);

appointmentSchema.post("save", async function(doc) {
  try {
    const cleanPhone = normalizePhone(doc.customerPhone);
    if (cleanPhone) {
      const appointments = await mongoose.model("Appointment").find({
        customerPhone: cleanPhone
      });
      const completed = appointments.filter((a: any) => a.status === "completed");
      const noShows = appointments.filter((a: any) => a.status === "no_show");

      let totalSpent = 0;
      for (const apt of completed) {
        totalSpent += servicePricesCache[apt.service] || 1000;
      }

      await mongoose.model("ClientProfile").findOneAndUpdate(
        { phone: cleanPhone },
        {
          name: doc.customerName,
          phone: cleanPhone,
          telegramUsername: doc.telegramUsername || "",
          visitsCount: completed.length,
          noShowsCount: noShows.length,
          totalSpent,
        },
        { upsert: true, new: true }
      );
    }
  } catch (err) {
    console.error("Error in appointment post-save hook:", err);
  }
});

const Appointment = mongoose.model<IAppointment>("Appointment", appointmentSchema);

interface ITelegramUser extends Document {
  username: string;
  chatId: number;
  createdAt: Date;
  updatedAt: Date;
}

const telegramUserSchema = new Schema<ITelegramUser>({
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
const TelegramUser = mongoose.model<ITelegramUser>("TelegramUser", telegramUserSchema);

interface IPendingNotification extends Document {
  username: string;
  message: string;
  createdAt: Date;
}

const pendingNotificationSchema = new Schema<IPendingNotification>({
  username: { type: String, required: true, lowercase: true, trim: true },
  message: { type: String, required: true },
  createdAt: { type: Date, default: Date.now, expires: 86400 },
});
const PendingNotification = mongoose.model<IPendingNotification>(
  "PendingNotification",
  pendingNotificationSchema
);

// ------------------- NEW SCHEMAS (BUSINESS SCALING) -------------------
interface IMaster extends Document {
  name: string;
  role: string;
  avatar: string;
  services: string[];
  workingHours: {
    start: string;
    end: string;
  };
  daysOff: number[];
}

const masterSchema = new Schema<IMaster>({
  name: { type: String, required: true, trim: true },
  role: { type: String, required: true, trim: true },
  avatar: { type: String, default: "" },
  services: [{ type: String, trim: true }],
  workingHours: {
    start: { type: String, default: "09:00" },
    end: { type: String, default: "21:00" },
  },
  daysOff: [{ type: Number }],
});

const Master = mongoose.model<IMaster>("Master", masterSchema);

interface IService extends Document {
  name: string;
  duration: number;
  price: number;
  category: "barber" | "beauty" | "tattoo";
}

const serviceSchema = new Schema<IService>({
  name: { type: String, required: true, unique: true, trim: true },
  duration: { type: Number, required: true },
  price: { type: Number, required: true },
  category: { type: String, required: true, enum: ["barber", "beauty", "tattoo"] },
});

const Service = mongoose.model<IService>("Service", serviceSchema);

interface IBreak extends Document {
  masterId: mongoose.Types.ObjectId;
  date: string;
  startTime: string;
  endTime: string;
  type: "lunch" | "break" | "sick" | "personal";
}

const breakSchema = new Schema<IBreak>({
  masterId: { type: Schema.Types.ObjectId, ref: "Master", required: true },
  date: { type: String, required: true },
  startTime: { type: String, required: true },
  endTime: { type: String, required: true },
  type: { type: String, default: "break", enum: ["lunch", "break", "sick", "personal"] },
});

const Break = mongoose.model<IBreak>("Break", breakSchema);

interface IClientProfile extends Document {
  name: string;
  phone: string;
  telegramUsername: string;
  notes: string;
  visitsCount: number;
  noShowsCount: number;
  totalSpent: number;
  isBlacklisted: boolean;
}

const clientProfileSchema = new Schema<IClientProfile>({
  name: { type: String, required: true, trim: true },
  phone: { type: String, required: true, unique: true, trim: true },
  telegramUsername: { type: String, default: "", trim: true },
  notes: { type: String, default: "", trim: true },
  visitsCount: { type: Number, default: 0 },
  noShowsCount: { type: Number, default: 0 },
  totalSpent: { type: Number, default: 0 },
  isBlacklisted: { type: Boolean, default: false },
});

const ClientProfile = mongoose.model<IClientProfile>("ClientProfile", clientProfileSchema);

interface IOtp extends Document {
  phone: string;
  code: string;
  createdAt: Date;
}

const otpSchema = new Schema<IOtp>({
  phone: { type: String, required: true },
  code: { type: String, required: true },
  createdAt: { type: Date, default: Date.now, expires: 300 },
});

const Otp = mongoose.model<IOtp>("Otp", otpSchema);

interface IAdmin extends Document {
  email: string;
  password: string;
  status: "pending" | "approved" | "rejected";
  createdAt: Date;
  updatedAt: Date;
}

const adminSchema = new Schema<IAdmin>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  },
  { timestamps: true }
);

const Admin = mongoose.model<IAdmin>("Admin", adminSchema);

async function seedData() {
  try {
    const defaultEmail = "admin123@gmail.com";
    const existingAdmin = await Admin.findOne({ email: defaultEmail });
    if (!existingAdmin) {
      console.log("🌱 Seeding default admin...");
      const hashedPassword = await bcrypt.hash(process.env.ADMIN_PASSWORD!, 10);
      await Admin.create({
        email: defaultEmail,
        password: hashedPassword,
        status: "approved",
      });
      console.log("🌱 Default admin created.");
    }

    const serviceCount = await Service.countDocuments();
    if (serviceCount === 0) {
      console.log("🌱 Seeding default services...");
      const defaultServices = [
        { name: "Classic Haircut", duration: 45, price: 1500, category: "barber" },
        { name: "Beard Sculpting", duration: 30, price: 1000, category: "barber" },
        { name: "The Royal Combo", duration: 75, price: 2200, category: "barber" },
        { name: "Manicure & Gel Polish", duration: 60, price: 1800, category: "beauty" },
        { name: "Lash Lift & Tint", duration: 45, price: 2000, category: "beauty" },
        { name: "Full Brow Shaping", duration: 30, price: 1200, category: "beauty" },
        { name: "Custom Tattoo Session", duration: 60, price: 4000, category: "tattoo" },
        { name: "Flash Tattoo Design", duration: 90, price: 5000, category: "tattoo" },
        { name: "Consultation & Sketch", duration: 45, price: 1500, category: "tattoo" }
      ];
      await Service.insertMany(defaultServices);
      console.log("🌱 Services seeded successfully.");
    }

    const masterCount = await Master.countDocuments();
    if (masterCount === 0) {
      console.log("🌱 Seeding default masters...");
      const defaultMasters = [
        {
          name: "Алексей Иванов",
          role: "Старший Барбер",
          avatar: "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=300&auto=format&fit=crop&q=80",
          services: ["Classic Haircut", "Beard Sculpting", "The Royal Combo"],
          workingHours: { start: "09:00", end: "21:00" },
          daysOff: [0, 6],
        },
        {
          name: "Дмитрий Смирнов",
          role: "Топ-Барбер / Стилист",
          avatar: "https://images.unsplash.com/photo-1607990283143-e81e7a2c93ab?w=300&auto=format&fit=crop&q=80",
          services: ["Classic Haircut", "Beard Sculpting", "The Royal Combo", "Manicure & Gel Polish"],
          workingHours: { start: "10:00", end: "22:00" },
          daysOff: [1, 2],
        },
        {
          name: "Елена Петрова",
          role: "Мастер Маникюра & Бровист",
          avatar: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=300&auto=format&fit=crop&q=80",
          services: ["Manicure & Gel Polish", "Lash Lift & Tint", "Full Brow Shaping"],
          workingHours: { start: "09:00", end: "19:00" },
          daysOff: [0, 3],
        },
        {
          name: "Максим Котов",
          role: "Тату-Художник",
          avatar: "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=300&auto=format&fit=crop&q=80",
          services: ["Custom Tattoo Session", "Flash Tattoo Design", "Consultation & Sketch"],
          workingHours: { start: "11:00", end: "21:00" },
          daysOff: [1, 4],
        },
      ];
      await Master.insertMany(defaultMasters);
      console.log("🌱 Masters seeded successfully.");
    }
    // Load/reload cache after seeding or checking
    await reloadServiceCache();
  } catch (err) {
    console.error("❌ Error seeding data:", err);
  }
}

const bot = new Telegraf(process.env.BOT_TOKEN!);

interface DeclineSession {
  appointmentId: string;
  createdAt: number;
  awaitingCustom?: boolean;
}

const declineProcess = new Map<number, DeclineSession>();

setInterval(() => {
  const now = Date.now();
  for (const [chatId, data] of declineProcess.entries()) {
    if (data.createdAt && now - data.createdAt > 5 * 60 * 1000) {
      declineProcess.delete(chatId);
    }
  }
}, 60 * 1000);

// ------------------- UTILS -------------------
function generateGoogleCalendarUrl(apt: IAppointment): string {
  const [year, month, day] = apt.date.split("-");
  const [hour, minute] = apt.exactTime.split(":");
  const start = `${year}${month}${day}T${hour}${minute}00`;
  const endHour = (Number(hour) + 1).toString().padStart(2, "0");
  const end = `${year}${month}${day}T${endHour}${minute}00`;

  const title = encodeURIComponent(`Barber: ${apt.service}`);
  const details = encodeURIComponent(
    `Customer: ${apt.customerName}\nPhone: ${apt.customerPhone}\nService: ${apt.service}\n${
      apt.comment ? `Comment: ${apt.comment}\n` : ""
    }Booking ID: ${apt._id}`
  );
  const location = encodeURIComponent("Barber Shop");
  return `https://www.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${start}/${end}&details=${details}&location=${location}&sf=true&output=xml`;
}

async function sendOrStoreNotification(username: string | undefined, phone: string | undefined, message: string): Promise<boolean> {
  let isSilent = false;
  const nowHour = moment.tz(SYSTEM_TIMEZONE).hour();
  if (nowHour >= 22 || nowHour < 9) {
    isSilent = true;
  }

  let tgSent = false;
  if (username) {
    const cleanUsername = username.replace(/^@/, "").toLowerCase();
    const user = await TelegramUser.findOne({ username: cleanUsername });
    if (user && user.chatId) {
      try {
        await bot.telegram.sendMessage(user.chatId, message, {
          parse_mode: "Markdown",
          disable_notification: isSilent,
        });
        console.log(`✅ Notification sent to @${cleanUsername} (silent: ${isSilent})`);
        tgSent = true;
      } catch (e: unknown) {
        const error = e as Error;
        console.error(`❌ Error sending to @${cleanUsername}:`, error.message);
        await PendingNotification.create({ username: cleanUsername, message });
      }
    } else {
      console.log(`⏳ User @${cleanUsername} not registered. Storing in queue.`);
      await PendingNotification.create({ username: cleanUsername, message });
    }
  }

  if (!tgSent && phone) {
    // Mock SMS / WhatsApp gateway
    console.log(`[SMS/WhatsApp Gateway] (Silent: ${isSilent}) Sending to ${phone}: ${message.replace(/\n/g, " ")}`);
  }

  return tgSent;
}

// ------------------- REMINDERS -------------------
async function sendReminders(): Promise<void> {
  const now = moment.tz(SYSTEM_TIMEZONE);
  console.log(`🕒 Checking reminders at ${now.format()}`);

  const todayStr = now.format("YYYY-MM-DD");
  const appointments = await Appointment.find({
    status: "confirmed",
    date: { $gte: todayStr },
  });

  for (const apt of appointments) {
    const aptDateTime = moment.tz(`${apt.date} ${apt.exactTime}`, SYSTEM_TIMEZONE);
    const diffMinutes = aptDateTime.diff(now, "minutes");
    if (diffMinutes < 0) {
      if (apt.status === "confirmed") {
        apt.status = "completed";
        await apt.save();
        console.log(`📅 #${apt._id} marked as completed (past appointment)`);
      }
      continue;
    }

    console.log(`📅 #${apt._id} ${apt.date} ${apt.exactTime} → diff = ${diffMinutes.toFixed(1)} min`);

    const sendWithButtons = async (message: string, type: string): Promise<void> => {
      const username = apt.telegramUsername?.replace(/^@/, "").toLowerCase();
      const user = username ? await TelegramUser.findOne({ username }) : null;
      if (user && user.chatId) {
        let isSilent = false;
        const nowHour = moment.tz(SYSTEM_TIMEZONE).hour();
        if (nowHour >= 22 || nowHour < 9) isSilent = true;
        await bot.telegram.sendMessage(user.chatId, message, {
          parse_mode: "Markdown",
          disable_notification: isSilent,
          ...Markup.inlineKeyboard([
            [
              Markup.button.callback("✅ Я приду", `remind_confirm_${apt._id}`),
              Markup.button.callback("❌ Отменить запись", `remind_cancel_${apt._id}`),
            ],
          ]),
        });
        console.log(`✅ ${type} reminder sent to @${username} for ${apt.date} ${apt.exactTime} (silent: ${isSilent})`);
      } else {
        await sendOrStoreNotification(apt.telegramUsername, apt.customerPhone, message);
      }
    };

    if (diffMinutes >= 1320 && diffMinutes <= 1560) {
      if (!apt.reminder24hSent) {
        const message = `⏰ *Напоминание (за 24 часа)*\n\nЗдравствуйте, ${apt.customerName}!\nНапоминаем, что вы записаны на завтра в ${apt.exactTime}.\n✂️ *Услуга:* ${apt.service}\n${
          apt.comment ? `💬 *Ваш комментарий:* ${apt.comment}\n` : ""
        }\nЖдем вас!`;
        await sendWithButtons(message, "24h");
        apt.reminder24hSent = true;
        await apt.save();
      }
    } else if (diffMinutes >= 45 && diffMinutes <= 75) {
      if (!apt.reminder1hSent) {
        const message = `⏰ *Напоминание (за 1 час)*\n\nЗдравствуйте, ${apt.customerName}!\nНапоминаем, что вы записаны на сегодня в ${apt.exactTime}.\n✂️ *Услуга:* ${apt.service}\n${
          apt.comment ? `💬 *Ваш комментарий:* ${apt.comment}\n` : ""
        }\nЖдем вас!`;
        await sendWithButtons(message, "1h");
        apt.reminder1hSent = true;
        await apt.save();
      }
    } else if (diffMinutes >= 5 && diffMinutes <= 25) {
      if (!apt.reminder15minSent) {
        const message = `⏰ *Напоминание (за 15 минут)*\n\nЗдравствуйте, ${apt.customerName}!\nВаш сеанс начнется через 15 минут (в ${apt.exactTime}).\n✂️ *Услуга:* ${apt.service}\n${
          apt.comment ? `💬 *Ваш комментарий:* ${apt.comment}\n` : ""
        }\nДо встречи!`;
        await sendWithButtons(message, "15min");
        apt.reminder15minSent = true;
        await apt.save();
      }
    }
  }
}

// ------------------- /start HANDLER -------------------
bot.start(async (ctx) => {
  const chatId = ctx.chat?.id;
  const username = ctx.from?.username;
  if (!chatId) return;
  if (!username) {
    await ctx.reply("❌ Please set a Telegram username to receive booking notifications.");
    return;
  }
  try {
    await TelegramUser.findOneAndUpdate(
      { username: username.toLowerCase() },
      { chatId, updatedAt: new Date() },
      { upsert: true }
    );
    const pending = await PendingNotification.find({
      username: username.toLowerCase(),
    });
    if (pending.length > 0) {
      await ctx.reply(`📬 You have ${pending.length} pending notification(s). Sending now...`);
      for (const notif of pending) {
        try {
          await ctx.telegram.sendMessage(chatId, notif.message, {
            parse_mode: "Markdown",
          });
        } catch (e: unknown) {
          const error = e as Error;
          console.error(`❌ Error sending pending: ${error.message}`);
        }
      }
      await PendingNotification.deleteMany({
        username: username.toLowerCase(),
      });
    } else {
      await ctx.reply(
        "✅ Registered! You'll receive notifications about your bookings.\n\n💡 If you already made a booking, a notification will arrive automatically."
      );
    }
  } catch (err) {
    console.error("Start error:", err);
    await ctx.reply("❌ Error. Try again later.");
  }
});

// ------------------- REMINDER BUTTON HANDLERS -------------------
interface RegExpActionContext extends Context {
  match: RegExpExecArray;
}

bot.action(/^remind_confirm_(.+)/, async (ctx) => {
  const regCtx = ctx as RegExpActionContext;
  const appointmentId = regCtx.match[1];
  await regCtx.answerCbQuery().catch(() => {});
  try {
    const apt = await Appointment.findById(appointmentId);
    if (!apt) {
      await regCtx.reply("❌ Appointment not found.");
      return;
    }
    if (apt.status !== "confirmed") {
      await regCtx.reply(`⚠️ Appointment already ${apt.status === "cancelled" ? "cancelled" : "modified"}.`);
      return;
    }
    await regCtx.reply(`✅ Thank you, ${apt.customerName}! See you on ${apt.date} at ${apt.exactTime}.`);
  } catch (err) {
    console.error("Confirm reminder error:", err);
    await regCtx.reply("❌ Error confirming.");
  }
});

bot.action(/^remind_cancel_(.+)/, async (ctx) => {
  const regCtx = ctx as RegExpActionContext;
  const appointmentId = regCtx.match[1];
  await regCtx.answerCbQuery().catch(() => {});
  try {
    const apt = await Appointment.findById(appointmentId);
    if (!apt) {
      await regCtx.reply("❌ Appointment not found.");
      return;
    }
    if (apt.status !== "confirmed") {
      await regCtx.reply(`⚠️ Appointment already ${apt.status === "cancelled" ? "cancelled" : "inactive"}.`);
      return;
    }
    apt.status = "cancelled";
    apt.cancellationReason = "Cancelled by client via reminder";
    await apt.save();
    await regCtx.reply(`❌ Your booking on ${apt.date} at ${apt.exactTime} has been cancelled.`);
    await bot.telegram.sendMessage(
      process.env.ADMIN_TG_ID!,
      `❌ *Client cancelled*\n\n👤 ${apt.customerName}\n📅 ${apt.date} ${apt.exactTime}\n✂️ ${apt.service}\n${
        apt.comment ? `💬 ${apt.comment}\n` : ""
      }📱 TG: @${apt.telegramUsername}\nReason: reminder button`,
      { parse_mode: "Markdown" }
    );
  } catch (err) {
    console.error("Cancel reminder error:", err);
    await regCtx.reply("❌ Failed to cancel. Try later.");
  }
});

// Cached services data for fast synchronous lookup
let serviceDurationsCache: Record<string, number> = {
  "Classic Haircut": 45,
  "Beard Sculpting": 30,
  "The Royal Combo": 75,
  "Manicure & Gel Polish": 60,
  "Lash Lift & Tint": 45,
  "Full Brow Shaping": 30,
  "Custom Tattoo Session": 60,
  "Flash Tattoo Design": 90,
  "Consultation & Sketch": 45,
};

let servicePricesCache: Record<string, number> = {
  "Classic Haircut": 1500,
  "Beard Sculpting": 1000,
  "The Royal Combo": 2200,
  "Manicure & Gel Polish": 1800,
  "Lash Lift & Tint": 2000,
  "Full Brow Shaping": 1200,
  "Custom Tattoo Session": 4000,
  "Flash Tattoo Design": 5000,
  "Consultation & Sketch": 1500,
};

async function reloadServiceCache() {
  try {
    const dbServices = await Service.find({});
    if (dbServices.length > 0) {
      const newDurations: Record<string, number> = {};
      const newPrices: Record<string, number> = {};
      for (const s of dbServices) {
        newDurations[s.name] = s.duration;
        newPrices[s.name] = s.price;
      }
      serviceDurationsCache = newDurations;
      servicePricesCache = newPrices;
      console.log("🔄 Services cache reloaded successfully.");
    }
  } catch (err) {
    console.error("Error reloading service cache:", err);
  }
}

// Helper to get service duration in minutes
const getServiceDuration = (serviceName: string): number => {
  return serviceDurationsCache[serviceName] || 60;
};

// Helper to get service price in rubles
const getServicePrice = (serviceName: string): number => {
  return servicePricesCache[serviceName] || 1000;
};

// Helper to convert time string HH:MM to minutes
const timeToMinutes = (timeStr: string): number => {
  const [h, m] = timeStr.split(":").map(Number);
  return h * 60 + (m || 0);
};

// ------------------- API: SLOTS -------------------
app.get("/api/slots", async (req: Request, res: Response): Promise<void> => {
  const { date, service, masterId } = req.query;
  if (!date || typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: "Invalid date format" });
    return;
  }
  
  const requestedService = typeof service === "string" ? service : "";
  const requestedDuration = getServiceDuration(requestedService);
  const targetMasterId = typeof masterId === "string" ? masterId : "";

  try {
    const parsedDate = new Date(date);
    const dayOfWeek = parsedDate.getDay();

    let eligibleMasters: IMaster[] = [];
    if (targetMasterId && targetMasterId !== "any" && mongoose.Types.ObjectId.isValid(targetMasterId)) {
      const m = await Master.findById(targetMasterId);
      if (m) eligibleMasters.push(m);
    } else {
      eligibleMasters = await Master.find({ services: requestedService });
    }

    const possibleSlots: string[] = [];
    for (let hour = 8; hour <= 23; hour++) {
      possibleSlots.push(`${hour.toString().padStart(2, "0")}:00`);
      if (hour < 23) {
        possibleSlots.push(`${hour.toString().padStart(2, "0")}:30`);
      }
    }

    const masterIds = eligibleMasters.map(m => m._id);
    
    const confirmedAppointments = await Appointment.find({
      date,
      status: "confirmed",
      masterId: { $in: masterIds }
    });

    const breaks = await Break.find({
      date,
      masterId: { $in: masterIds }
    });

    const slots = possibleSlots.map((time) => {
      const requestedStart = timeToMinutes(time);
      const requestedEnd = requestedStart + requestedDuration;

      const isBooked = eligibleMasters.length === 0 || eligibleMasters.every((master) => {
        if (master.daysOff.includes(dayOfWeek)) {
          return true;
        }
        
        const mStart = timeToMinutes(master.workingHours.start);
        const mEnd = timeToMinutes(master.workingHours.end);
        if (requestedStart < mStart || requestedEnd > mEnd) {
          return true;
        }

        const masterBreaks = breaks.filter(b => b.masterId.toString() === master._id.toString());
        const hasBreak = masterBreaks.some((b) => {
          const bStart = timeToMinutes(b.startTime);
          const bEnd = timeToMinutes(b.endTime);
          return requestedStart < bEnd && bStart < requestedEnd;
        });
        if (hasBreak) {
          return true;
        }

        const masterAppointments = confirmedAppointments.filter(a => a.masterId && a.masterId.toString() === master._id.toString());
        const hasOverlap = masterAppointments.some((appt) => {
          const start = timeToMinutes(appt.exactTime);
          const end = start + getServiceDuration(appt.service);
          return requestedStart < end && start < requestedEnd;
        });
        if (hasOverlap) {
          return true;
        }

        return false;
      });

      return {
        time,
        isBooked,
      };
    });

    res.json({ slots });
  } catch (err) {
    console.error("Fetch slots error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ------------------- PING ENDPOINT -------------------
app.get("/ping", (_req: Request, res: Response) => {
  res.status(200).send("ok");
});

// ------------------- API: BOOK -------------------
app.post(
  "/api/book",
  bookingLimiter,
  [
    body("name").trim().isLength({ min: 2, max: 50 }),
    body("phone").matches(/^[+\d\s()\-]{7,20}$/),
    body("service").notEmpty(),
    body("date").isISO8601(),
    body("exactTime").matches(/^([0-1]?[0-9]|2[0-3]):(00|30)$/),
    body("telegramUsername").optional().isString().trim(),
    body("comment").optional().isString().trim().isLength({ max: 500 }),
    body("masterId").optional().isString().trim(),
  ],
  async (req: Request, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ errors: errors.array() });
      return;
    }
    try {
      const { name, phone, service, date, exactTime, telegramUsername, comment, masterId } = req.body as {
        name: string;
        phone: string;
        service: string;
        date: string;
        exactTime: string;
        telegramUsername?: string;
        comment?: string;
        masterId?: string;
      };

      const today = moment.tz(SYSTEM_TIMEZONE).format("YYYY-MM-DD");
      if (date < today) {
        res.status(400).json({ error: "Cannot book a date in the past" });
        return;
      }

      const cleanPhone = phone.replace(/[^\d+]/g, "");
      const clientProfile = await ClientProfile.findOne({ phone: cleanPhone });
      if (clientProfile && clientProfile.isBlacklisted) {
        res.status(400).json({ error: "Бронирование для данного номера телефона заблокировано администратором." });
        return;
      }

      const requestedDuration = getServiceDuration(service);
      const requestedStart = timeToMinutes(exactTime);
      const requestedEnd = requestedStart + requestedDuration;
      const parsedDate = new Date(date);
      const dayOfWeek = parsedDate.getDay();

      let eligibleMasters: IMaster[] = [];
      if (masterId && masterId !== "any" && mongoose.Types.ObjectId.isValid(masterId)) {
        const m = await Master.findById(masterId);
        if (m) eligibleMasters.push(m);
      } else {
        eligibleMasters = await Master.find({ services: service });
      }

      if (eligibleMasters.length === 0) {
        res.status(400).json({ error: "Нет доступных мастеров для данной услуги." });
        return;
      }

      let selectedMaster: IMaster | null = null;
      for (const master of eligibleMasters) {
        if (master.daysOff.includes(dayOfWeek)) continue;
        
        const mStart = timeToMinutes(master.workingHours.start);
        const mEnd = timeToMinutes(master.workingHours.end);
        if (requestedStart < mStart || requestedEnd > mEnd) continue;

        const breaks = await Break.find({ date, masterId: master._id });
        const hasBreak = breaks.some((b) => {
          const bStart = timeToMinutes(b.startTime);
          const bEnd = timeToMinutes(b.endTime);
          return requestedStart < bEnd && bStart < requestedEnd;
        });
        if (hasBreak) continue;

        const confirmed = await Appointment.find({ date, status: "confirmed", masterId: master._id });
        const hasOverlap = confirmed.some((appt) => {
          const start = timeToMinutes(appt.exactTime);
          const end = start + getServiceDuration(appt.service);
          return requestedStart < end && start < requestedEnd;
        });
        if (hasOverlap) continue;

        selectedMaster = master;
        break;
      }

      if (!selectedMaster) {
        res.status(400).json({ error: "Выбранное время уже занято у всех доступных мастеров." });
        return;
      }

      const appointment = await Appointment.create({
        customerName: name,
        customerPhone: normalizePhone(phone),
        telegramUsername: telegramUsername || "",
        service,
        date,
        exactTime,
        comment: comment || "",
        status: "pending",
        masterId: selectedMaster._id,
        paymentStatus: "unpaid",
        depositAmount: 0,
      });

      const masterName = selectedMaster.name;
      await bot.telegram.sendMessage(
        process.env.ADMIN_TG_ID!,
        `✂️ *Новая заявка на бронирование!*\n\n` +
        `👤 *Имя:* ${name}\n` +
        `📞 *Телефон:* ${phone}\n` +
        `🔥 *Услуга:* ${service}\n` +
        `📅 *Дата:* ${date}\n` +
        `⏰ *Время:* ${exactTime}\n` +
        `👤 *Мастер:* ${masterName}\n` +
        `${comment ? `💬 *Комментарий:* ${comment.substring(0, 200)}\n` : ""}` +
        `🆔 *ID:* ${appointment._id}\n` +
        `${telegramUsername ? `📱 *TG:* @${telegramUsername}` : ""}`,
        {
          parse_mode: "Markdown",
          ...Markup.inlineKeyboard([
            [
              Markup.button.callback("✅ Одобрить", `c_${appointment._id}`),
              Markup.button.callback("❌ Отклонить", `d_${appointment._id}`),
            ],
          ]),
        }
      );

      res.status(200).json({ success: true, appointmentId: appointment._id });
    } catch (err) {
      console.error("Booking error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  }
);

// ------------------- CONFIRM (ADMIN) -------------------
bot.action(/^c_(.+)/, async (ctx) => {
  const regCtx = ctx as RegExpActionContext;
  const appointmentId = regCtx.match[1];
  try {
    await regCtx.answerCbQuery().catch(() => {});
    const appointment = await Appointment.findById(appointmentId);
    if (!appointment) {
      await regCtx.reply("❌ Appointment not found.");
      return;
    }
    if (appointment.status !== "pending") {
      await regCtx.reply(`⚠️ Already processed (status: ${appointment.status}).`);
      return;
    }
    if (!appointment.exactTime) {
      await regCtx.reply("❌ Old format appointment. Please rebook.");
      return;
    }

    appointment.status = "confirmed";
    await appointment.save();

    const apptStart = timeToMinutes(appointment.exactTime);
    const apptEnd = apptStart + getServiceDuration(appointment.service);

    const pendingOnSameDate = await Appointment.find({
      _id: { $ne: appointmentId },
      date: appointment.date,
      status: "pending",
    });

    let declinedCount = 0;
    for (const dup of pendingOnSameDate) {
      const dupStart = timeToMinutes(dup.exactTime);
      const dupEnd = dupStart + getServiceDuration(dup.service);
      const overlaps = apptStart < dupEnd && dupStart < apptEnd;
      if (overlaps) {
        dup.status = "cancelled";
        dup.cancellationReason = "Время занято другой записью.";
        await dup.save();
        declinedCount++;
        if (dup.telegramUsername && dup.telegramUsername.trim() !== "" || dup.customerPhone) {
          const message = `❌ *Запись отменена*\n\nЗдравствуйте, ${dup.customerName}.\nВаша запись на ${dup.date} в ${dup.exactTime} была отменена.\nПричина: Ваша запись отменена из-за другой записи.\n\nПожалуйста, выберите другое время.`;
          await sendOrStoreNotification(dup.telegramUsername, dup.customerPhone, message);
        }
      }
    }

    if (appointment.telegramUsername && appointment.telegramUsername.trim() !== "" || appointment.customerPhone) {
      const confirmMessage = `✅ *Appointment Confirmed!*\n\nDear ${appointment.customerName}, your booking on ${
        appointment.date
      } at ${appointment.exactTime} is confirmed.\nService: ${appointment.service}\n${
        appointment.comment ? `\n*Your comment:* ${appointment.comment}\n` : ""
      }\nWe look forward to seeing you.`;
      const calendarUrl = generateGoogleCalendarUrl(appointment);
      const user = appointment.telegramUsername ? await TelegramUser.findOne({
        username: appointment.telegramUsername.toLowerCase(),
      }) : null;
      if (user && user.chatId) {
        let isSilent = false;
        const nowHour = moment.tz(SYSTEM_TIMEZONE).hour();
        if (nowHour >= 22 || nowHour < 9) isSilent = true;
        await bot.telegram.sendMessage(user.chatId, confirmMessage, {
          parse_mode: "Markdown",
          disable_notification: isSilent,
          ...Markup.inlineKeyboard([[Markup.button.url("➕ Add to Google Calendar", calendarUrl)]]),
        });
        console.log(`✅ Confirmation + Google Calendar button sent to @${appointment.telegramUsername}`);
      } else {
        await sendOrStoreNotification(appointment.telegramUsername, appointment.customerPhone, confirmMessage);
      }
    }

    const adminCalendarUrl = generateGoogleCalendarUrl(appointment);
    await bot.telegram.sendMessage(
      process.env.ADMIN_TG_ID!,
      `📅 *Add to Calendar* for #${appointmentId}\n👤 ${appointment.customerName}\n📅 ${appointment.date} at ${
        appointment.exactTime
      }\n✂️ ${appointment.service}\n${appointment.comment ? `💬 ${appointment.comment}\n` : ""}`,
      {
        parse_mode: "Markdown",
        ...Markup.inlineKeyboard([[Markup.button.url("➕ Add to Google Calendar", adminCalendarUrl)]]),
      }
    );

    await regCtx.editMessageText(
      `✅ *Confirmed* #${appointmentId}\n\n👤 ${appointment.customerName}\n📅 ${appointment.date} ${
        appointment.exactTime
      }\n${appointment.comment ? `💬 ${appointment.comment}\n` : ""}\n${declinedCount} duplicate(s) declined.`,
      { parse_mode: "Markdown" }
    );
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Confirmation error:", error);
    await regCtx.reply(`❌ Error confirming: ${error.message}`);
  }
});

// ------------------- DECLINE (ADMIN) -------------------
bot.action(/^d_(.+)/, async (ctx) => {
  const regCtx = ctx as RegExpActionContext;
  const appointmentId = regCtx.match[1];
  const chatId = regCtx.chat?.id;
  if (!chatId) return;
  if (declineProcess.has(chatId)) {
    await regCtx.answerCbQuery("Menu already open", { show_alert: false }).catch(() => {});
    return;
  }
  declineProcess.set(chatId, { appointmentId, createdAt: Date.now() });
  try {
    await regCtx.answerCbQuery().catch(() => {});
    await regCtx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(() => {});
    await regCtx.reply(
      "Select a reason for declining:",
      Markup.inlineKeyboard([
        [Markup.button.callback("⏰ Time slot already taken", `dt_${appointmentId}`)],
        [Markup.button.callback("🔄 Please choose another time", `da_${appointmentId}`)],
        [Markup.button.callback("🔧 Service temporarily unavailable", `du_${appointmentId}`)],
        [Markup.button.callback("✏️ Custom reason", `dc_${appointmentId}`)],
      ])
    );
  } catch (err) {
    console.error("Decline menu error:", err);
    await regCtx.reply("Failed to open menu. Try again.");
    declineProcess.delete(chatId);
  }
});

bot.action(/^dt_(.+)/, async (ctx) => {
  const regCtx = ctx as RegExpActionContext;
  return finalizeDecline(regCtx, regCtx.match[1], "Time slot already taken.");
});
bot.action(/^da_(.+)/, async (ctx) => {
  const regCtx = ctx as RegExpActionContext;
  return finalizeDecline(regCtx, regCtx.match[1], "Please choose another time.");
});
bot.action(/^du_(.+)/, async (ctx) => {
  const regCtx = ctx as RegExpActionContext;
  return finalizeDecline(regCtx, regCtx.match[1], "Service temporarily unavailable.");
});
bot.action(/^dc_(.+)/, async (ctx) => {
  const regCtx = ctx as RegExpActionContext;
  const appointmentId = regCtx.match[1];
  const chatId = regCtx.chat?.id;
  if (!chatId) return;
  const step = declineProcess.get(chatId);
  if (step && step.appointmentId === appointmentId) {
    step.awaitingCustom = true;
    declineProcess.set(chatId, step);
    await regCtx.answerCbQuery().catch(() => {});
    await regCtx.reply("✏️ Please type your custom reason:");
  } else {
    await regCtx.reply("❌ Session expired. Press Decline again.");
  }
});

interface TextMessageContext extends Context {
  message: Context["message"] & { text: string };
}

bot.on("text", async (ctx) => {
  const textCtx = ctx as TextMessageContext;
  const chatId = textCtx.chat?.id;
  if (!chatId) return;
  const step = declineProcess.get(chatId);
  if (step && step.awaitingCustom) {
    await finalizeDecline(textCtx, step.appointmentId, textCtx.message.text);
    declineProcess.delete(chatId);
  }
});

async function finalizeDecline(ctx: Context, appointmentId: string, reason: string): Promise<void> {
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
    if (appointment.telegramUsername && appointment.telegramUsername.trim() !== "" || appointment.customerPhone) {
      const message = `❌ *Appointment Declined*\n\nHello ${appointment.customerName},\nYour booking on ${appointment.date} at ${appointment.exactTime} has been declined.\nReason: ${reason}\n\nPlease book again.`;
      await sendOrStoreNotification(appointment.telegramUsername, appointment.customerPhone, message);
    }
    await ctx.reply(`✅ Appointment #${appointmentId} declined. Reason: ${reason}`);
    await bot.telegram
      .sendMessage(process.env.ADMIN_TG_ID!, `❌ *Declined* #${appointmentId}\nReason: ${reason}`, {
        parse_mode: "Markdown",
      })
      .catch(() => {});
  } catch (err: unknown) {
    const error = err as Error;
    console.error("Decline finalize error:", error);
    await ctx.reply(`❌ Error declining: ${error.message}`);
  }
}

// ------------------- BOT ADMIN ACTIONS -------------------
bot.action(/^approve_adm_(.+)/, async (ctx) => {
  try {
    const adminId = (ctx as any).match[1];
    const admin = await Admin.findById(adminId);
    if (!admin) {
      await ctx.answerCbQuery("Admin not found").catch(() => {});
      return;
    }
    admin.status = "approved";
    await admin.save();
    await ctx.answerCbQuery("Admin approved!").catch(() => {});
    await ctx.editMessageText(`✅ Admin *${admin.email}* has been APPROVED.`, { parse_mode: "Markdown" });
  } catch (err) {
    console.error("Approve admin error:", err);
    await ctx.reply("Error approving admin.");
  }
});

bot.action(/^reject_adm_(.+)/, async (ctx) => {
  try {
    const adminId = (ctx as any).match[1];
    const admin = await Admin.findById(adminId);
    if (!admin) {
      await ctx.answerCbQuery("Admin not found").catch(() => {});
      return;
    }
    admin.status = "rejected";
    await admin.save();
    await ctx.answerCbQuery("Admin rejected.").catch(() => {});
    await ctx.editMessageText(`❌ Admin *${admin.email}* has been REJECTED.`, { parse_mode: "Markdown" });
  } catch (err) {
    console.error("Reject admin error:", err);
    await ctx.reply("Error rejecting admin.");
  }
});

// ------------------- ADMIN PANEL BACKEND -------------------
const JWT_SECRET = process.env.JWT_SECRET!;

interface AuthenticatedRequest extends Request {
  admin?: { adminId: string; authenticated: boolean };
}

const adminAuth = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Unauthorized: Missing token" });
    return;
  }
  const token = authHeader.split(" ")[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { adminId: string; authenticated: boolean };
    if (decoded && decoded.authenticated) {
      const admin = await Admin.findById(decoded.adminId);
      if (!admin || admin.status !== "approved") {
        res.status(401).json({ error: "Unauthorized: Account not approved or not found" });
        return;
      }
      req.admin = decoded;
      next();
    } else {
      res.status(401).json({ error: "Unauthorized: Invalid token" });
    }
  } catch (err) {
    res.status(401).json({ error: "Unauthorized: Invalid or expired token" });
  }
};

app.post("/api/admin/login", authLimiter, async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) {
    res.status(400).json({ error: "Email and password are required" });
    return;
  }

  try {
    const admin = await Admin.findOne({ email: email.toLowerCase() });
    if (!admin) {
      res.status(401).json({ error: "Invalid credentials" });
      return;
    }

    if (admin.status === "pending") {
      res.status(401).json({ error: "Your account is awaiting approval by an administrator." });
      return;
    }
    if (admin.status === "rejected") {
      res.status(401).json({ error: "Your registration request was rejected." });
      return;
    }

    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch) {
      res.status(401).json({ error: "Invalid credentials" });
      return;
    }

    const token = jwt.sign({ adminId: admin._id, authenticated: true }, JWT_SECRET, { expiresIn: "1d" });
    res.json({ success: true, token });
  } catch (err) {
    console.error("Admin login error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.get("/api/admin/appointments", adminAuth, async (_req: Request, res: Response): Promise<void> => {
  try {
    const appointments = await Appointment.find({}).sort({ date: -1, exactTime: -1 });
    res.json({ appointments });
  } catch (err) {
    console.error("Fetch appointments error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.put("/api/admin/appointments/:id/status", adminAuth, async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const { status, cancellationReason } = req.body as {
    status: "pending" | "confirmed" | "cancelled" | "completed" | "no_show";
    cancellationReason?: string;
  };

  if (!["pending", "confirmed", "cancelled", "completed", "no_show"].includes(status)) {
    res.status(400).json({ error: "Invalid status" });
    return;
  }

  try {
    const appointment = await Appointment.findById(id);
    if (!appointment) {
      res.status(404).json({ error: "Appointment not found" });
      return;
    }

    const oldStatus = appointment.status;
    appointment.status = status;
    if (status === "cancelled" && cancellationReason) {
      appointment.cancellationReason = cancellationReason;
    }
    await appointment.save();

    // If status changed to confirmed, cancel other overlapping bookings
    if (status === "confirmed" && oldStatus !== "confirmed") {
      const apptStart = timeToMinutes(appointment.exactTime);
      const apptEnd = apptStart + getServiceDuration(appointment.service);

      const pendingOnSameDate = await Appointment.find({
        _id: { $ne: appointment._id },
        date: appointment.date,
        status: "pending",
      });

      for (const dup of pendingOnSameDate) {
        const dupStart = timeToMinutes(dup.exactTime);
        const dupEnd = dupStart + getServiceDuration(dup.service);
        const overlaps = apptStart < dupEnd && dupStart < apptEnd;
        if (overlaps) {
          dup.status = "cancelled";
          dup.cancellationReason = "Время занято другой записью.";
          await dup.save();
          if (dup.telegramUsername && dup.telegramUsername.trim() !== "") {
            const cancelMsg = `❌ *Запись отменена*\n\nЗдравствуйте, ${dup.customerName}.\nВаша запись на ${dup.date} в ${dup.exactTime} была отменена.\nПричина: Ваша запись отменена из-за другой записи.\n\nПожалуйста, выберите другое время.`;
            await sendOrStoreNotification(dup.telegramUsername, dup.customerPhone, cancelMsg);
          }
        }
      }
    }

    // Send notifications to client if status changed
    if (oldStatus !== status && appointment.telegramUsername && appointment.telegramUsername.trim() !== "") {
      let message = "";
      if (status === "confirmed") {
        message = `✅ *Appointment Confirmed!*\n\nDear ${appointment.customerName}, your booking on ${appointment.date} at ${appointment.exactTime} is confirmed.\nService: ${appointment.service}\n${appointment.comment ? `\n*Your comment:* ${appointment.comment}\n` : ""}\nWe look forward to seeing you.`;
        const calendarUrl = generateGoogleCalendarUrl(appointment);
        const user = await TelegramUser.findOne({
          username: appointment.telegramUsername.toLowerCase(),
        });
        if (user && user.chatId) {
          await bot.telegram.sendMessage(user.chatId, message, {
            parse_mode: "Markdown",
            ...Markup.inlineKeyboard([[Markup.button.url("➕ Add to Google Calendar", calendarUrl)]]),
          }).catch((err) => console.error("Error sending message to user:", err));
        } else {
          await sendOrStoreNotification(appointment.telegramUsername, appointment.customerPhone, message);
        }
      } else if (status === "cancelled" || status === "no_show") {
        message = `❌ *Запись отменена (${status === "no_show" ? "Неявка" : "Отклонена"})*\n\nЗдравствуйте, ${appointment.customerName}.\nВаша запись на ${appointment.date} в ${appointment.exactTime} была отменена.\n${status === "no_show" ? "Причина: Неявка на сеанс." : `Причина: ${cancellationReason || "Не указана"}`}\n\nВы можете записаться на другое время.`;
        await sendOrStoreNotification(appointment.telegramUsername, appointment.customerPhone, message);
      }
    }

    res.json({ success: true, appointment });
  } catch (err) {
    console.error("Update status error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.put("/api/admin/appointments/:id/reschedule", adminAuth, async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const { date, exactTime } = req.body as { date: string; exactTime: string };

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: "Invalid date format" });
    return;
  }
  if (!exactTime || !/^([0-1]?[0-9]|2[0-3]):(00|30)$/.test(exactTime)) {
    res.status(400).json({ error: "Invalid time format" });
    return;
  }

  try {
    const appointment = await Appointment.findById(id);
    if (!appointment) {
      res.status(404).json({ error: "Appointment not found" });
      return;
    }

    const duration = getServiceDuration(appointment.service);
    const requestedStart = timeToMinutes(exactTime);
    const requestedEnd = requestedStart + duration;

    const confirmed = await Appointment.find({
      _id: { $ne: id },
      date,
      status: "confirmed",
    });

    const hasOverlap = confirmed.some((appt) => {
      const start = timeToMinutes(appt.exactTime);
      const end = start + getServiceDuration(appt.service);
      return requestedStart < end && start < requestedEnd;
    });

    if (hasOverlap) {
      res.status(400).json({ error: "Этот временной слот уже занят другой подтвержденной записью." });
      return;
    }

    const oldDate = appointment.date;
    const oldTime = appointment.exactTime;
    
    appointment.date = date;
    appointment.exactTime = exactTime;
    await appointment.save();

    if (appointment.telegramUsername && appointment.telegramUsername.trim() !== "") {
      const message = `🔄 *Запись перенесена*\n\nЗдравствуйте, ${appointment.customerName}.\nМастер перенёс вашу запись на другую дату/время:\n\n📅 *Новая дата:* ${date}\n⏰ *Новое время:* ${exactTime}\n✂️ *Услуга:* ${appointment.service}\n\n_(Прежнее время: ${oldDate} в ${oldTime})_`;
      await sendOrStoreNotification(appointment.telegramUsername, appointment.customerPhone, message);
    }

    res.json({ success: true, appointment });
  } catch (err) {
    console.error("Reschedule error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Client Auth Middleware
interface ClientAuthenticatedRequest extends Request {
  client?: { phone: string };
}

const clientAuth = (req: ClientAuthenticatedRequest, res: Response, next: NextFunction): void => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Unauthorized: Missing token" });
    return;
  }
  const token = authHeader.split(" ")[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { phone: string };
    if (decoded && decoded.phone) {
      req.client = decoded;
      next();
    } else {
      res.status(401).json({ error: "Unauthorized: Invalid token" });
    }
  } catch (err) {
    res.status(401).json({ error: "Unauthorized: Invalid or expired token" });
  }
};

// ------------------- API: SERVICES (CRUD) -------------------
app.get("/api/services", async (_req: Request, res: Response) => {
  try {
    const services = await Service.find({});
    res.json({ services });
  } catch (err) {
    console.error("Fetch services error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.post("/api/admin/services", adminAuth, async (req: Request, res: Response): Promise<void> => {
  const { name, duration, price, category } = req.body as {
    name: string;
    duration: number;
    price: number;
    category: "barber" | "beauty" | "tattoo";
  };
  if (!name || !duration || !price || !category) {
    res.status(400).json({ error: "Missing required fields" });
    return;
  }
  try {
    const service = await Service.create({
      name,
      duration,
      price,
      category,
    });
    await reloadServiceCache();
    res.json({ success: true, service });
  } catch (err) {
    console.error("Create service error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.put("/api/admin/services/:id", adminAuth, async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const { name, duration, price, category } = req.body as {
    name: string;
    duration: number;
    price: number;
    category: "barber" | "beauty" | "tattoo";
  };
  try {
    const service = await Service.findByIdAndUpdate(
      id,
      {
        name,
        duration,
        price,
        category,
      },
      { new: true }
    );
    if (!service) {
      res.status(404).json({ error: "Service not found" });
      return;
    }
    await reloadServiceCache();
    res.json({ success: true, service });
  } catch (err) {
    console.error("Update service error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.delete("/api/admin/services/:id", adminAuth, async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  try {
    const service = await Service.findByIdAndDelete(id);
    if (!service) {
      res.status(404).json({ error: "Service not found" });
      return;
    }
    await reloadServiceCache();
    res.json({ success: true });
  } catch (err) {
    console.error("Delete service error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});


// Reviews endpoint removed (feature was removed from the schema)

// ------------------- API: MASTERS & BREAKS -------------------
app.get("/api/masters", async (_req: Request, res: Response) => {
  try {
    const masters = await Master.find({});
    res.json({ masters });
  } catch (err) {
    console.error("Fetch masters error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.post("/api/admin/masters", adminAuth, async (req: Request, res: Response): Promise<void> => {
  const { name, role, avatar, services, workingHours, daysOff } = req.body as {
    name: string;
    role: string;
    avatar?: string;
    services: string[];
    workingHours: { start: string; end: string };
    daysOff: number[];
  };
  if (!name || !role || !services) {
    res.status(400).json({ error: "Missing required fields" });
    return;
  }
  try {
    const master = await Master.create({ name, role, avatar, services, workingHours, daysOff });
    res.json({ success: true, master });
  } catch (err) {
    console.error("Create master error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.put("/api/admin/masters/:id", adminAuth, async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const { name, role, avatar, services, workingHours, daysOff } = req.body as {
    name: string;
    role: string;
    avatar?: string;
    services: string[];
    workingHours: { start: string; end: string };
    daysOff: number[];
  };
  try {
    const master = await Master.findByIdAndUpdate(
      id,
      { name, role, avatar, services, workingHours, daysOff },
      { new: true }
    );
    if (!master) {
      res.status(404).json({ error: "Master not found" });
      return;
    }
    res.json({ success: true, master });
  } catch (err) {
    console.error("Update master error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.delete("/api/admin/masters/:id", adminAuth, async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  try {
    const master = await Master.findByIdAndDelete(id);
    if (!master) {
      res.status(404).json({ error: "Master not found" });
      return;
    }
    await Break.deleteMany({ masterId: id });
    res.json({ success: true });
  } catch (err) {
    console.error("Delete master error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Breaks API
app.get("/api/admin/breaks", adminAuth, async (req: Request, res: Response) => {
  const { date } = req.query;
  try {
    const filter: Record<string, any> = {};
    if (typeof date === "string") {
      filter.date = date;
    }
    const breaks = await Break.find(filter).populate("masterId", "name");
    res.json({ breaks });
  } catch (err) {
    console.error("Fetch breaks error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.post("/api/admin/breaks", adminAuth, async (req: Request, res: Response): Promise<void> => {
  const { masterId, date, startTime, endTime, type } = req.body as {
    masterId: string;
    date: string;
    startTime: string;
    endTime: string;
    type: "lunch" | "break" | "sick" | "personal";
  };
  if (!masterId || !date || !startTime || !endTime) {
    res.status(400).json({ error: "Missing required fields" });
    return;
  }
  try {
    const newBreak = await Break.create({ masterId, date, startTime, endTime, type });
    res.json({ success: true, break: newBreak });
  } catch (err) {
    console.error("Create break error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.delete("/api/admin/breaks/:id", adminAuth, async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  try {
    const b = await Break.findByIdAndDelete(id);
    if (!b) {
      res.status(404).json({ error: "Break not found" });
      return;
    }
    res.json({ success: true });
  } catch (err) {
    console.error("Delete break error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.post("/api/admin/register", authLimiter, async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) {
    res.status(400).json({ error: "Email and password are required" });
    return;
  }

  try {
    const existing = await Admin.findOne({ email: email.toLowerCase() });
    if (existing) {
      res.status(400).json({ error: "User already exists" });
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newAdmin = await Admin.create({
      email: email.toLowerCase(),
      password: hashedPassword,
      status: "pending",
    });

    await bot.telegram.sendMessage(
      process.env.ADMIN_TG_ID!,
      `🆕 *Request for Admin Registration*\n\n` +
      `📧 *Email:* ${newAdmin.email}\n` +
      `🆔 *ID:* ${newAdmin._id}\n\n` +
      `Please approve or reject this request.`,
      {
        parse_mode: "Markdown",
        ...Markup.inlineKeyboard([
          [
            Markup.button.callback("✅ Approve", `approve_adm_${newAdmin._id}`),
            Markup.button.callback("❌ Reject", `reject_adm_${newAdmin._id}`),
          ],
        ]),
      }
    );

    res.json({ success: true, message: "Registration request sent. Please wait for administrator approval." });
  } catch (err) {
    console.error("Admin registration error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ------------------- API: CLIENT PORTAL & OTP -------------------
app.post("/api/auth/send-code", authLimiter, async (req: Request, res: Response): Promise<void> => {
  const { phone } = req.body as { phone: string };
  if (!phone) {
    res.status(400).json({ error: "Phone number is required" });
    return;
  }

  const cleanPhone = phone.replace(/[^\d+]/g, "");
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  
  try {
    await Otp.deleteMany({ phone: cleanPhone });
    await Otp.create({ phone: cleanPhone, code });

    // Try to send via Telegram Bot
    const apt = await Appointment.findOne({ customerPhone: phone }).sort({ createdAt: -1 });
    let sentToTg = false;
    let tgUsername = "";

    if (apt && apt.telegramUsername) {
      tgUsername = apt.telegramUsername.replace(/^@/, "").toLowerCase();
      const user = await TelegramUser.findOne({ username: tgUsername });
      if (user && user.chatId) {
        const message = `🔑 *Код для входа в личный кабинет Barber Flow:*\n\n` +
          `*${code}*\n\n` +
          `Никому не сообщайте этот код! Действителен 5 минут.`;
        try {
          await bot.telegram.sendMessage(user.chatId, message, { parse_mode: "Markdown" });
          sentToTg = true;
        } catch (err) {
          console.error("Error sending OTP to telegram:", err);
        }
      }
    }

    res.json({
      success: true,
      sentToTg,
      message: sentToTg 
        ? "Код отправлен в ваш Telegram-бот." 
        : "Код сгенерирован. Пожалуйста, проверьте способ получения (в рабочей версии это SMS или Telegram)."
    });
  } catch (err) {
    console.error("OTP generation error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.post("/api/auth/verify-code", authLimiter, async (req: Request, res: Response): Promise<void> => {
  const { phone, code } = req.body as { phone: string; code: string };
  if (!phone || !code) {
    res.status(400).json({ error: "Phone and code are required" });
    return;
  }
  const cleanPhone = phone.replace(/[^\d+]/g, "");

  try {
    const otp = await Otp.findOne({ phone: cleanPhone, code });
    if (!otp) {
      res.status(400).json({ error: "Неверный или просроченный код." });
      return;
    }

    await Otp.deleteOne({ _id: otp._id });

    const token = jwt.sign({ phone: cleanPhone }, JWT_SECRET, { expiresIn: "30d" });
    
    const prevApt = await Appointment.findOne({ customerPhone: phone }).sort({ createdAt: -1 });
    const clientName = prevApt ? prevApt.customerName : "Клиент";

    res.json({ success: true, token, clientName });
  } catch (err) {
    console.error("OTP verification error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.get("/api/client/appointments", clientAuth, async (req: ClientAuthenticatedRequest, res: Response): Promise<void> => {
  const phone = req.client?.phone;
  if (!phone) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  try {
    const cleanPhone = normalizePhone(phone);
    
    const appointments = await Appointment.find({
      customerPhone: cleanPhone
    }).populate("masterId", "name role").sort({ date: -1, exactTime: -1 });

    res.json({ appointments });
  } catch (err) {
    console.error("Fetch client appointments error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.put("/api/client/appointments/:id/cancel", clientAuth, async (req: ClientAuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const phone = req.client?.phone;
  try {
    const appointment = await Appointment.findById(id);
    if (!appointment) {
      res.status(404).json({ error: "Appointment not found" });
      return;
    }

    const aptPhoneClean = appointment.customerPhone.replace(/[^\d]/g, "");
    const clientPhoneClean = phone!.replace(/[^\d]/g, "");
    if (aptPhoneClean !== clientPhoneClean) {
      res.status(403).json({ error: "Forbidden: You do not own this appointment" });
      return;
    }

    if (appointment.status === "cancelled" || appointment.status === "completed") {
      res.status(400).json({ error: `Cannot cancel appointment in status ${appointment.status}` });
      return;
    }

    appointment.status = "cancelled";
    appointment.cancellationReason = "Отменено клиентом в личном кабинете.";
    await appointment.save();

    await bot.telegram.sendMessage(
      process.env.ADMIN_TG_ID!,
      `❌ *Клиент отменил запись*\n\n` +
      `👤 *Имя:* ${appointment.customerName}\n` +
      `📅 *Дата:* ${appointment.date} в ${appointment.exactTime}\n` +
      `✂️ *Услуга:* ${appointment.service}\n` +
      `💬 *Причина:* Отменено самостоятельно в ЛК.`,
      { parse_mode: "Markdown" }
    ).catch((err) => console.error("Error notifying admin of cancellation:", err));

    res.json({ success: true, appointment });
  } catch (err) {
    console.error("Cancel client appointment error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ------------------- API: CRM CLIENTS -------------------
app.get("/api/admin/clients", adminAuth, async (_req: Request, res: Response) => {
  try {
    const clients = await ClientProfile.find({}).sort({ visitsCount: -1 });
    res.json({ clients });
  } catch (err) {
    console.error("Fetch CRM clients error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.put("/api/admin/clients/:id/notes", adminAuth, async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const { notes } = req.body as { notes: string };
  try {
    const client = await ClientProfile.findByIdAndUpdate(id, { notes }, { new: true });
    if (!client) {
      res.status(404).json({ error: "Client not found" });
      return;
    }
    res.json({ success: true, client });
  } catch (err) {
    console.error("Update CRM client notes error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.put("/api/admin/clients/:id/blacklist", adminAuth, async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const { isBlacklisted } = req.body as { isBlacklisted: boolean };
  try {
    const client = await ClientProfile.findByIdAndUpdate(id, { isBlacklisted }, { new: true });
    if (!client) {
      res.status(404).json({ error: "Client not found" });
      return;
    }
    res.json({ success: true, client });
  } catch (err) {
    console.error("Blacklist CRM client error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ------------------- API: EXPORT REPORTS (CSV) -------------------
app.get("/api/admin/export/csv", adminAuth, async (req: Request, res: Response): Promise<void> => {
  const { startDate, endDate } = req.query as { startDate?: string; endDate?: string };
  try {
    const filter: Record<string, any> = {};
    if (startDate || endDate) {
      filter.date = {};
      if (startDate) filter.date.$gte = startDate;
      if (endDate) filter.date.$lte = endDate;
    }

    const appointments = await Appointment.find(filter).populate("masterId", "name").sort({ date: 1, exactTime: 1 });

    let csv = "ID,Customer Name,Phone,Telegram,Service,Date,Time,Status,Payment Status,Deposit,Master,Comment\n";
    for (const apt of appointments) {
      const masterName = apt.masterId ? (apt.masterId as any).name : "Any";
      const cleanComment = (apt.comment || "").replace(/,/g, " ").replace(/\n/g, " ");
      const row = [
        apt._id,
        `"${apt.customerName}"`,
        `"${apt.customerPhone}"`,
        `"${apt.telegramUsername || ""}"`,
        `"${apt.service}"`,
        apt.date,
        apt.exactTime,
        apt.status,
        apt.paymentStatus,
        apt.depositAmount,
        `"${masterName}"`,
        `"${cleanComment}"`
      ].join(",");
      csv += row + "\n";
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename=appointments_report_${startDate || "all"}_to_${endDate || "all"}.csv`);
    res.status(200).send(Buffer.from("\uFEFF" + csv, "utf-8"));
  } catch (err) {
    console.error("Export CSV error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ------------------- API: SIMULATED PREPAYMENT -------------------
app.post("/api/book/:id/pay-deposit", async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  try {
    const appointment = await Appointment.findById(id);
    if (!appointment) {
      res.status(404).json({ error: "Appointment not found" });
      return;
    }
    appointment.paymentStatus = "deposit_paid";
    appointment.depositAmount = 500;
    appointment.status = "confirmed"; // Auto-confirm on payment
    await appointment.save();

    await bot.telegram.sendMessage(
      process.env.ADMIN_TG_ID!,
      `💳 *Оплата предоплаты!*\n\n` +
      `👤 *Клиент:* ${appointment.customerName}\n` +
      `📅 *Запись:* ${appointment.date} в ${appointment.exactTime}\n` +
      `✂️ *Услуга:* ${appointment.service}\n` +
      `💰 *Сумма:* 500₽ (Депозит оплачен)\n` +
      `✅ Статус записи автоматически изменен на *Подтверждено*.`,
      { parse_mode: "Markdown" }
    ).catch(err => console.error("Error sending payment TG message:", err));

    if (appointment.telegramUsername && appointment.telegramUsername.trim() !== "") {
      const confirmMessage = `✅ *Предоплата получена!*\n\nЗдравствуйте, ${appointment.customerName}.\n` +
        `Ваша запись на ${appointment.date} в ${appointment.exactTime} успешно оплачена (депозит 500₽) и *подтверждена*.\n` +
        `✂️ *Услуга:* ${appointment.service}\n\nЖдем вас!`;
      await sendOrStoreNotification(appointment.telegramUsername, appointment.customerPhone, confirmMessage);
    }

    res.json({ success: true, appointment });
  } catch (err) {
    console.error("Pay deposit error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ------------------- HEALTH -------------------
app.get("/health", (_req: Request, res: Response) => {
  res.status(200).send("ok");
});

// ------------------- START REMINDERS & SERVER -------------------
setInterval(() => sendReminders().catch((err) => console.error("Reminder error:", err)), 5 * 60 * 1000);

setTimeout(() => sendReminders().catch((err) => console.error("Initial reminder error:", err)), 10000);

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
