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

export const APP_VERSION = '1.1.14';
export const UPDATE_REPO = 'lokdrak/mardonio-pos';

export const DEFAULT_SETTINGS = {
  kitchenPrinterHost: '192.168.1.200',
  kitchenPrinterPort: 9100,
  kitchenPaperWidth: 80,
  receiptPrinterHost: '192.168.1.201',
  receiptPrinterPort: 9100,
  receiptPaperWidth: 80,
  tableCount: 10,
  warnWaitMinutes: 3,
  warnKitchenMinutes: 12,
  soundEnabled: true,
  autoCut: true,
  theme: 'light',
  catalogVersion: 13,
  salonVersion: 2,
  kitchenTicketSeq: 0,
  culqiFeePct: 0,
  cartaBaseUrl: 'https://lokdrak.github.io/mardonio-cafe/',
};

export const OPTION_PRESETS = {
  'sanguche-chicharron': [
    { id: 'camote', label: 'Camote', choices: ['Con camote', 'Camote aparte', 'Sin camote'], default: 'Con camote' },
    {
      id: 'extra-salsa-criolla',
      type: 'addon',
      label: 'Adicional opcional',
      choiceLabel: 'Cebolla / Salsa criolla',
      extraPrice: 2.0,
      defaultSelected: false,
    },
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
  frozen: [
    { id: 'dulzor', label: 'Dulzor', choices: ['Normal', 'Poco dulce', 'Sin azúcar'], default: 'Normal' },
  ],
  frappe: [
    { id: 'dulzor', label: 'Dulzor', choices: ['Normal', 'Poco dulce', 'Sin azúcar'], default: 'Normal' },
    {
      id: 'extra-leche',
      type: 'addon',
      label: 'Adicional opcional',
      choiceLabel: 'Leche',
      extraPrice: 3.0,
      defaultSelected: false,
    },
    {
      id: 'extra-leche-condensada',
      type: 'addon',
      label: 'Adicional opcional',
      choiceLabel: 'Leche condensada',
      extraPrice: 5.0,
      defaultSelected: false,
    },
  ],
};

export const PACKAGING_ADDONS = {
  taper: {
    id: 'extra-taper-llevar',
    type: 'addon',
    label: 'Envase para llevar',
    choiceLabel: 'Táper para llevar',
    extraPrice: 2.0,
    defaultSelected: false,
    autoSelectOnTakeaway: true,
  },
  vaso: {
    id: 'extra-vaso-llevar',
    type: 'addon',
    label: 'Envase para llevar',
    choiceLabel: 'Vaso para llevar',
    extraPrice: 2.0,
    defaultSelected: false,
    autoSelectOnTakeaway: true,
  },
};

export function getPackagingAddonsForCategory(category) {
  if (category === 'sanguches' || category === 'kilos') return [PACKAGING_ADDONS.taper];
  if (['cafes', 'frappes', 'tes', 'jugos', 'cremoladas'].includes(category)) return [PACKAGING_ADDONS.vaso];
  if (category === 'promos') return [PACKAGING_ADDONS.taper, PACKAGING_ADDONS.vaso];
  return [];
}

export const MENU_CATEGORIES = [
  { id: 'todos', label: 'Todos' },
  { id: 'promos', label: 'Promos' },
  { id: 'sanguches', label: 'Sánguches' },
  { id: 'kilos', label: 'Porciones' },
  { id: 'cafes', label: 'Cafés' },
  { id: 'frappes', label: 'Frappes' },
  { id: 'tes', label: 'Tés e Infusiones' },
  { id: 'jugos', label: 'Jugos' },
  { id: 'cremoladas', label: 'Cremoladas' },
  { id: 'adicionales', label: 'Adicionales' },
];

export const MENU_ITEMS = [
  { id: 'combo-mardonio', category: 'promos', name: 'Pan con Chicharrón + Café', price: 20.0, available: true, optionGroup: 'sanguche-chicharron' },
  { id: 'pan-chicharron', category: 'sanguches', name: 'Pan con Chicharrón', price: 20.0, available: true, optionGroup: 'sanguche-chicharron' },
  { id: 'pan-jamon-casa', category: 'sanguches', name: 'Pan con Jamón de la Casa', price: 22.0, available: true, optionGroup: 'sanguche-clasico' },
  { id: 'pan-jamon-pais', category: 'sanguches', name: 'Pan con Jamón del País', price: 25.0, available: true, optionGroup: 'sanguche-clasico' },
  { id: 'pan-asado', category: 'sanguches', name: 'Pan con Asado', price: 25.0, available: true, optionGroup: 'sanguche-clasico' },
  { id: 'chicharron-1kg', category: 'kilos', name: 'Chicharrón (1 Kg)', price: 100.0, available: true, optionGroup: '' },
  { id: 'chicharron-medio-kg', category: 'kilos', name: 'Chicharrón (1/2 Kg)', price: 55.0, available: true, optionGroup: '' },
  { id: 'chicharron-cuarto-kg', category: 'kilos', name: 'Chicharrón (1/4 Kg)', price: 30.0, available: true, optionGroup: '' },
  { id: 'jamon-casa-1kg', category: 'kilos', name: 'Jamón de la Casa (1 Kg)', price: 120.0, available: true, optionGroup: '' },
  { id: 'jamon-casa-medio-kg', category: 'kilos', name: 'Jamón de la Casa (1/2 Kg)', price: 65.0, available: true, optionGroup: '' },
  { id: 'jamon-casa-cuarto-kg', category: 'kilos', name: 'Jamón de la Casa (1/4 Kg)', price: 35.0, available: true, optionGroup: '' },
  { id: 'jamon-pais-1kg', category: 'kilos', name: 'Jamón del País (1 Kg)', price: 130.0, available: true, optionGroup: '' },
  { id: 'jamon-pais-medio-kg', category: 'kilos', name: 'Jamón del País (1/2 Kg)', price: 70.0, available: true, optionGroup: '' },
  { id: 'jamon-pais-cuarto-kg', category: 'kilos', name: 'Jamón del País (1/4 Kg)', price: 35.0, available: true, optionGroup: '' },
  { id: 'asado-1kg', category: 'kilos', name: 'Asado (1 Kg)', price: 140.0, available: true, optionGroup: '' },
  { id: 'asado-medio-kg', category: 'kilos', name: 'Asado (1/2 Kg)', price: 75.0, available: true, optionGroup: '' },
  { id: 'asado-cuarto-kg', category: 'kilos', name: 'Asado (1/4 Kg)', price: 40.0, available: true, optionGroup: '' },
  { id: 'sarsa-criolla-200g', category: 'kilos', name: 'Sarsa Criolla (200 g)', price: 5.0, available: true, optionGroup: '' },
  { id: 'sarsa-criolla-400g', category: 'kilos', name: 'Sarsa Criolla (400 g)', price: 10.0, available: true, optionGroup: '' },
  { id: 'cafe-convencional', category: 'cafes', name: 'Café Pasado', price: 5.0, available: true, optionGroup: 'cafe-caliente' },
  { id: 'cafe-expreso', category: 'cafes', name: 'Expreso', price: 10.0, available: true, optionGroup: 'cafe-caliente' },
  { id: 'cafe-americano', category: 'cafes', name: 'Americano', price: 10.0, available: true, optionGroup: 'cafe-caliente' },
  { id: 'cafe-americano-frio', category: 'cafes', name: 'Americano Frío', price: 12.0, available: true, optionGroup: 'cafe-frio' },
  { id: 'capuchino', category: 'cafes', name: 'Capuchino', price: 15.0, available: true, optionGroup: 'cafe-caliente' },
  { id: 'frappe-cafe-comercial', category: 'frappes', name: 'Frappe', price: 12.0, available: true, optionGroup: 'frappe' },
  { id: 'pasion-coffee', category: 'frappes', name: 'Passion Coffee', price: 15.0, available: true, optionGroup: 'frappe' },
  { id: 'frappe-cafe', category: 'frappes', name: 'Frappe Especialidad', price: 15.0, available: true, optionGroup: 'frappe' },
  { id: 'frappe-passion-especialidad', category: 'frappes', name: 'Frappe Passion Coffee', price: 20.0, available: true, optionGroup: 'frappe' },
  { id: 'jarrita-te', category: 'tes', name: 'Jarrita de Té', price: 12.0, available: true, optionGroup: 'cafe-caliente' },
  { id: 'te-helado', category: 'tes', name: 'Té Helado', price: 12.0, available: true, optionGroup: 'cafe-frio' },
  { id: 'te-frozen', category: 'tes', name: 'Té Frozen', price: 12.0, available: true, optionGroup: 'frozen' },
  { id: 'jugo-surtido', category: 'jugos', name: 'Jugo Surtido (14 oz)', price: 10.0, available: true, optionGroup: 'jugos' },
  { id: 'jugo-papaya', category: 'jugos', name: 'Jugo de Papaya (14 oz)', price: 10.0, available: true, optionGroup: 'jugos' },
  { id: 'jugo-pina', category: 'jugos', name: 'Jugo de Piña (14 oz)', price: 10.0, available: true, optionGroup: 'jugos' },
  { id: 'jugo-fresa', category: 'jugos', name: 'Jugo de Fresa (14 oz)', price: 15.0, available: true, optionGroup: 'jugos' },
  { id: 'jugo-fresa-leche', category: 'jugos', name: 'Jugo de Fresa con Leche (14 oz)', price: 20.0, available: true, optionGroup: 'jugos' },
  { id: 'jugo-especial', category: 'jugos', name: 'Jugo Especial (14 oz)', price: 20.0, available: true, optionGroup: 'jugos' },
  { id: 'cremolada-surtido', category: 'cremoladas', name: 'Cremolada Surtido', price: 12.0, available: true, optionGroup: 'frozen' },
  { id: 'cremolada-maracuya', category: 'cremoladas', name: 'Cremolada de Maracuyá', price: 12.0, available: true, optionGroup: 'frozen' },
  { id: 'cremolada-pina', category: 'cremoladas', name: 'Cremolada de Piña', price: 14.0, available: true, optionGroup: 'frozen' },
  { id: 'cremolada-fresa', category: 'cremoladas', name: 'Cremolada de Fresa', price: 18.0, available: true, optionGroup: 'frozen' },
  { id: 'cremolada-fresa-leche', category: 'cremoladas', name: 'Cremolada de Fresa con Leche', price: 20.0, available: true, optionGroup: 'frozen' },
  { id: 'maracuya-medio-litro', category: 'jugos', name: 'Maracuyá (1/2 Litro)', price: 8.0, available: true, optionGroup: 'jugos' },
  { id: 'maracuya-1l', category: 'jugos', name: 'Maracuyá (1 Litro)', price: 15.0, available: true, optionGroup: 'jugos' },
  { id: 'frozen-maracuya-medio-litro', category: 'jugos', name: 'Frozen de Maracuyá (1/2 Litro)', price: 12.0, available: true, optionGroup: 'frozen' },
  { id: 'frozen-maracuya-1l', category: 'jugos', name: 'Frozen de Maracuyá (1 Litro)', price: 19.0, available: true, optionGroup: 'frozen' },
  { id: 'extra-salsa-criolla', category: 'adicionales', name: 'Cebolla / Salsa criolla', price: 2.0, available: true, optionGroup: '' },
  { id: 'taper-para-llevar', category: 'adicionales', name: 'Táper para llevar', price: 2.0, available: true, optionGroup: '' },
  { id: 'vaso-para-llevar', category: 'adicionales', name: 'Vaso para llevar', price: 2.0, available: true, optionGroup: '' },
];
