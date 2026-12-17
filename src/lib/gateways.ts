/**
 * Payment gateway registry — the three requested Iranian gateways:
 *  - saderat      → درگاه بانک صادرات (Shetab / Saderat Bank)
 *  - aqaypardakht → درگاه آقای پرداخت
 *  - mellat       → درگاه بانک ملت (Beh Pardakht)
 */
export interface Gateway {
  id: string;
  name: string;
  bank: string;
  desc: string;
  color: string;        // brand primary
  colorDark: string;    // gradient end
  logoText: string;     // short latin label
  fee: string;          // display fee
  latency: number;      // simulated redirect delay (ms)
}

export const GATEWAYS: Gateway[] = [
  {
    id: "saderat",
    name: "بانک صادرات",
    bank: "درگاه پرداخت اینترنتی بانک صادرات ایران",
    desc: "پرداخت امن با کارت‌های عضو شتاب از طریق درگاه مستقیم بانک صادرات",
    color: "#1e7f5c",
    colorDark: "#0f5e41",
    logoText: "SADERAT",
    fee: "رایگان",
    latency: 900,
  },
  {
    id: "aqaypardakht",
    name: "آقای پرداخت",
    bank: "درگاه پرداخت آقای پرداخت (AqayPardakht)",
    desc: "پرداخت سریع و مطمئن با درگاه آقای پرداخت — پشتیبانی ۲۴ ساعته",
    color: "#e8590c",
    colorDark: "#c2410c",
    logoText: "AQAYPARDAKHT",
    fee: "رایگان",
    latency: 700,
  },
  {
    id: "mellat",
    name: "بانک ملت",
    bank: "درگاه پرداخت اینترنتی به‌پرداخت ملت",
    desc: "پرداخت با تمام کارت‌های عضو شتاب از طریق درگاه به‌پرداخت بانک ملت",
    color: "#d6336c",
    colorDark: "#a61e4d",
    logoText: "BEHPARDAKHT",
    fee: "رایگان",
    latency: 1100,
  },
];

export const getGateway = (id: string | null | undefined) =>
  GATEWAYS.find((g) => g.id === id) || null;
