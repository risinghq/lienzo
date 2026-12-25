export type Order = {
  number: number;
  name: string;
  print: string;
  size: string;
  state: "To print" | "Drying" | "Packed";
};

export const orders: Order[] = [
  { number: 1184, name: "Inés Vidal", print: "shower", size: "A3", state: "To print" },
  { number: 1183, name: "Tom Okafor", print: "eagle", size: "A2", state: "To print" },
  { number: 1182, name: "Marta Lindqvist", print: "plum", size: "A3", state: "Drying" },
  { number: 1181, name: "Jun Watanabe", print: "poppies", size: "A2", state: "Drying" },
  { number: 1180, name: "Clara Benítez", print: "temple", size: "A3", state: "Packed" },
];

export const week = [
  { day: "Mon", printed: 14 },
  { day: "Tue", printed: 22 },
  { day: "Wed", printed: 18 },
  { day: "Thu", printed: 31 },
  { day: "Fri", printed: 26 },
  { day: "Sat", printed: 9 },
];
