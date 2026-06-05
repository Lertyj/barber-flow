export interface NicheConfig {
  title: string;
  subtitle: string;
  titleGradient: string;
  bgColor: string;
  textColor: string;
  subTextColor: string;
  cardBg: string;
  inputStyle: string;
  btnStyle: string;
  buttonText: string;
  backLinkColor: string;
  services: { name: string; price: number; duration: string }[];
}

export type Config = NicheConfig;

export const NETLIFY_NICHES: Record<string, Config> = {
  barber: {
    title: "BARBERFLOW",
    subtitle: "Elite Grooming Systems",
    titleGradient:
      "bg-linear-to-r from-amber-200 via-amber-400 to-amber-600 bg-clip-text text-transparent",
    bgColor: "bg-zinc-950",
    textColor: "text-zinc-100",
    subTextColor: "text-zinc-500",
    cardBg: "bg-zinc-900 border border-zinc-800/50",
    inputStyle:
      "bg-zinc-800/50 border border-zinc-700 text-zinc-100 focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500",
    btnStyle:
      "bg-linear-to-b from-amber-400 to-amber-600 hover:from-amber-300 hover:to-amber-500 text-black shadow-[0_10px_20px_rgba(245,158,11,0.2)]",
    buttonText: "Confirm Booking",
    backLinkColor: "text-zinc-500 hover:text-amber-400",
    services: [
      { name: "Classic Haircut", price: 35, duration: "45 min" },
      { name: "Beard Sculpting", price: 25, duration: "30 min" },
      { name: "The Royal Combo", price: 55, duration: "75 min" },
    ],
  },
  beauty: {
    title: "GLOWFLOW",
    subtitle: "Aesthetic Lash & Nail Tech",
    titleGradient:
      "bg-linear-to-r from-pink-400 via-rose-400 to-pink-600 bg-clip-text text-transparent",
    bgColor: "bg-rose-50/40",
    textColor: "text-zinc-800",
    subTextColor: "text-rose-400/80 font-semibold",
    cardBg: "bg-white border border-rose-100 shadow-xl shadow-rose-100/40",
    inputStyle:
      "bg-rose-50/30 border border-rose-200 text-zinc-800 focus:ring-2 focus:ring-pink-400/40 focus:border-pink-400",
    btnStyle:
      "bg-linear-to-b from-pink-400 to-rose-500 hover:from-pink-300 hover:to-rose-400 text-white shadow-[0_10px_20px_rgba(244,63,94,0.2)]",
    buttonText: "Book Appointment",
    backLinkColor: "text-zinc-400 hover:text-pink-500",
    services: [
      { name: "Manicure & Gel Polish", price: 45, duration: "60 min" },
      { name: "Lash Lift & Tint", price: 60, duration: "45 min" },
      { name: "Full Brow Shaping", price: 35, duration: "30 min" },
    ],
  },
  tattoo: {
    title: "INKFLOW",
    subtitle: "Private Tattoo & Piercing",
    titleGradient:
      "bg-linear-to-r from-neutral-100 to-neutral-400 bg-clip-text text-transparent",
    bgColor: "bg-black",
    textColor: "text-neutral-100",
    subTextColor: "text-neutral-600",
    cardBg: "bg-neutral-950 border border-neutral-900",
    inputStyle:
      "bg-neutral-900 border border-neutral-800 text-neutral-100 focus:ring-2 focus:ring-neutral-500/50 focus:border-neutral-100",
    btnStyle:
      "bg-white hover:bg-neutral-200 text-black shadow-[0_10px_20px_rgba(255,255,255,0.05)]",
    buttonText: "Request Session",
    backLinkColor: "text-neutral-600 hover:text-white",
    services: [
      { name: "Custom Tattoo Session", price: 100, duration: "60 min" },
      { name: "Flash Tattoo Design", price: 120, duration: "90 min" },
      { name: "Consultation & Sketch", price: 30, duration: "45 min" },
    ],
  },
};
