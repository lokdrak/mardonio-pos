/**
 * Catálogo inicial y configuración por defecto para Mardonio POS.
 */
export const STORE_INFO = {
  brandName: 'Mardonio Chicharronería Café',
  shortName: 'Mardonio POS',
  address: 'Av. Óscar R. Benavides 2847, Callao',
  phone: '935 846 404',
  currency: 'S/',
};

export const DEFAULT_SETTINGS = {
  printerMode: 'rawbt',
  kitchenPrinterHost: '192.168.1.200',
  kitchenPrinterPort: 9100,
  kitchenPaperWidth: 80,
  receiptPrinterHost: '192.168.1.201',
  receiptPrinterPort: 9100,
  receiptPaperWidth: 80,
  tableCount: 8,
  warnWaitMinutes: 3,
  warnKitchenMinutes: 12,
  soundEnabled: true,
  autoCut: true,
  theme: 'light',
};

export const OPTION_PRESETS = {
  'sanguche-chicharron': [
    { id: 'salsa', label: 'Salsa criolla', choices: ['Con salsa', 'Salsa aparte', 'Sin salsa'], default: 'Con salsa' },
    { id: 'camote', label: 'Camote', choices: ['Con camote', 'Camote aparte', 'Sin camote'], default: 'Con camote' },
    { id: 'aji', label: 'Ají', choices: ['Ají aparte', 'Con ají', 'Sin ají'], default: 'Ají aparte' },
  ],
  'sanguche-clasico': [
    { id: 'salsa', label: 'Salsa criolla', choices: ['Con salsa', 'Salsa aparte', 'Sin salsa'], default: 'Con salsa' },
    { id: 'aji', label: 'Ají', choices: ['Ají aparte', 'Con ají', 'Sin ají'], default: 'Ají aparte' },
  ],
  'cafe-caliente': [
    { id: 'azucar', label: 'Azúcar', choices: ['Sin azúcar', 'Poco azúcar', 'Azúcar aparte', 'Con azúcar'], default: 'Sin azúcar' },
    { id: 'temp', label: 'Temperatura', choices: ['Normal', 'Bien caliente'], default: 'Normal' },
  ],
  'cafe-frio': [
    { id: 'dulzor', label: 'Dulzor', choices: ['Normal', 'Poco dulce', 'Sin azúcar'], default: 'Normal' },
    { id: 'hielo', label: 'Hielo', choices: ['Normal', 'Poco hielo'], default: 'Normal' },
  ],
  jugos: [
    { id: 'azucar', label: 'Azúcar', choices: ['Con azúcar', 'Poco azúcar', 'Sin azúcar'], default: 'Con azúcar' },
    { id: 'hielo', label: 'Hielo', choices: ['Sin hielo', 'Poco hielo', 'Con hielo'], default: 'Sin hielo' },
  ],
};

export const MENU_CATEGORIES = [
  { id: 'todos', label: 'Todos' },
  { id: 'promos', label: 'Promos' },
  { id: 'sanguches', label: 'Sánguches' },
  { id: 'cafes', label: 'Cafés' },
  { id: 'jugos', label: 'Jugos 16 oz' },
];

export const MENU_ITEMS = [
  {
    id: 'combo-mardonio',
    category: 'promos',
    name: 'Pan con Chicharrón + Café',
    price: 20.0,
    available: true,
    optionGroup: 'sanguche-chicharron',
  },
  {
    id: 'pan-chicharron',
    category: 'sanguches',
    name: 'Pan con Chicharrón',
    price: 20.0,
    available: true,
    optionGroup: 'sanguche-chicharron',
  },
  {
    id: 'pan-asado',
    category: 'sanguches',
    name: 'Pan con Asado',
    price: 20.0,
    available: true,
    optionGroup: 'sanguche-clasico',
  },
  {
    id: 'pan-jamon-pais',
    category: 'sanguches',
    name: 'Pan con Jamón del País',
    price: 20.0,
    available: true,
    optionGroup: 'sanguche-clasico',
  },
  {
    id: 'cafe-expreso',
    category: 'cafes',
    name: 'Café Expreso Especialidad',
    price: 10.0,
    available: true,
    optionGroup: 'cafe-caliente',
  },
  {
    id: 'cafe-americano',
    category: 'cafes',
    name: 'Café Americano Especialidad',
    price: 10.0,
    available: true,
    optionGroup: 'cafe-caliente',
  },
  {
    id: 'capuchino',
    category: 'cafes',
    name: 'Capuchino Especialidad',
    price: 15.0,
    available: true,
    optionGroup: 'cafe-caliente',
  },
  {
    id: 'frappe-cafe',
    category: 'cafes',
    name: 'Frappe Café Especialidad',
    price: 15.0,
    available: true,
    optionGroup: 'cafe-frio',
  },
  {
    id: 'frappe-cafe-comercial',
    category: 'cafes',
    name: 'Frappe Café Comercial',
    price: 12.0,
    available: true,
    optionGroup: 'cafe-frio',
  },
  {
    id: 'jugo-papaya',
    category: 'jugos',
    name: 'Jugo de Papaya (16 oz)',
    price: 10.0,
    available: true,
    optionGroup: 'jugos',
  },
  {
    id: 'jugo-pina',
    category: 'jugos',
    name: 'Jugo de Piña (16 oz)',
    price: 10.0,
    available: true,
    optionGroup: 'jugos',
  },
  {
    id: 'jugo-surtido',
    category: 'jugos',
    name: 'Jugo Surtido (16 oz)',
    price: 10.0,
    available: true,
    optionGroup: 'jugos',
  },
  {
    id: 'jugo-especial',
    category: 'jugos',
    name: 'Jugo Especial (16 oz)',
    price: 10.0,
    available: true,
    optionGroup: 'jugos',
  },
];
