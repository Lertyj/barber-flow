# BarberFlow: Elite Grooming Booking System

**BarberFlow** is a high-performance booking automation system designed for premium barbershops. It eliminates lead loss from social media DMs and streamlines appointment management directly through Telegram.

## 🚀 Why BarberFlow?

- **Zero-Loss Booking:** Clients book via a sleek landing page -> The barber instantly receives a notification in Telegram with interactive buttons.
- **Professional UI/UX:** Built with a modern, high-conversion stack (React + Tailwind CSS v4) for a premium brand image.
- **Instant CRM:** Confirm or cancel appointments with a single tap directly in your messaging app.

## 🛠 Tech Stack

- **Frontend:** React, TypeScript, Tailwind CSS v4.
- **Backend:** Node.js, Express, MongoDB.
- **Integration:** Telegram Bot API (Telegraf).
- **Infrastructure:** Optimized for Render & Netlify deployment.

## ⚙️ Quick Start

### 1. Prerequisites

- Node.js (v24+)
- MongoDB Atlas account
- Telegram Bot Token (obtained from @BotFather)

### 2. Environment Setup

Create a `.env` file in the `/server` directory:

```env
PORT=5000
MONGO_URI=your_mongodb_connection_string
BOT_TOKEN=your_telegram_bot_token
ADMIN_TG_ID=your_personal_tg_id

```

### 3. Installation

```bash
# Clone the repository
git clone https://github.com/yourusername/barber-flow.git

# Install server dependencies
cd server && npm install

# Install client dependencies
cd ../client && npm install

```

### 4. Running the Project

```bash
# Start Server
cd server && npm start

# Start Client
cd client && npm run dev

```

## 📈 Business Integration

BarberFlow is designed as a **white-label-ready solution**. It is built for scalability, allowing you to deploy branded booking systems for local businesses rapidly.
