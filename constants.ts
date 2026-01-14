
export const CURRENCY = 'Kz';
export const LOCALE = 'pt-AO';
export const FLASH_MODEL = 'gemini-3-flash-preview';
export const PRO_IMAGE_MODEL = 'gemini-3-pro-image-preview';
export const STORAGE_KEY = 'smart_inventory_data_kz';

export const INITIAL_APP_DATA = {
  inventories: [
    {
      id: 'inv-default',
      name: 'Loja Principal',
      products: [],
      transactions: [],
      createdAt: new Date().toISOString()
    }
  ],
  activeInventoryId: 'inv-default'
};
