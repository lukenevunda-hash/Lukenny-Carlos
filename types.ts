
export interface Product {
  id: string;
  name: string;
  category: string;
  quantity: number;
  price: number;
  minStock: number;
  imageUrl?: string;
}

export interface Transaction {
  id: string;
  type: 'sale' | 'purchase' | 'manual_update';
  productId: string;
  productName: string;
  quantity: number;
  totalValue: number;
  timestamp: string;
}

export interface Inventory {
  id: string;
  name: string;
  products: Product[];
  transactions: Transaction[];
  createdAt: string;
}

export interface AppData {
  inventories: Inventory[];
  activeInventoryId: string;
}

export type ImageSize = '1K' | '2K' | '4K';
