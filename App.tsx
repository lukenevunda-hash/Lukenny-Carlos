
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  LayoutDashboard, 
  Package, 
  History, 
  Plus, 
  Settings, 
  Search, 
  Bell, 
  TrendingUp, 
  DollarSign, 
  ArrowUpRight, 
  ArrowDownRight,
  MessageSquare,
  X,
  Send,
  Loader2,
  Trash2,
  Edit2,
  Image as ImageIcon,
  FolderOpen
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  LineChart,
  Line
} from 'recharts';
import { AppData, Inventory, Product, Transaction, ImageSize } from './types';
import { STORAGE_KEY, INITIAL_APP_DATA, CURRENCY, LOCALE } from './constants';
import { processInventoryCommand, generateProductImage } from './services/geminiService';

const App: React.FC = () => {
  const [appData, setAppData] = useState<AppData>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : INITIAL_APP_DATA;
  });

  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatMessage, setChatMessage] = useState('');
  const [chatHistory, setChatHistory] = useState<{role: 'user' | 'ai', content: string}[]>([]);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'inventory' | 'history'>('dashboard');
  const [searchQuery, setSearchQuery] = useState('');
  const [imageGenModal, setImageGenModal] = useState<{isOpen: boolean, productId?: string, loading: boolean}>({ isOpen: false, loading: false });
  const [imagePrompt, setImagePrompt] = useState('');
  const [imageSize, setImageSize] = useState<ImageSize>('1K');

  // Persistence
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appData));
  }, [appData]);

  const activeInventory = useMemo(() => {
    return appData.inventories.find(inv => inv.id === appData.activeInventoryId) || appData.inventories[0];
  }, [appData]);

  // Actions
  const handleAddInventory = () => {
    const name = prompt('Nome do novo Inventário:');
    if (!name) return;
    const newInv: Inventory = {
      id: `inv-${Date.now()}`,
      name,
      products: [],
      transactions: [],
      createdAt: new Date().toISOString()
    };
    setAppData(prev => ({
      ...prev,
      inventories: [...prev.inventories, newInv],
      activeInventoryId: newInv.id
    }));
  };

  const handleRenameInventory = () => {
    const newName = prompt('Novo nome para o Inventário:', activeInventory.name);
    if (!newName) return;
    setAppData(prev => ({
      ...prev,
      inventories: prev.inventories.map(inv => 
        inv.id === prev.activeInventoryId ? { ...inv, name: newName } : inv
      )
    }));
  };

  const handleDeleteInventory = (id: string) => {
    if (appData.inventories.length <= 1) return alert('Você deve manter ao menos um inventário.');
    if (!confirm('Tem certeza que deseja apagar este inventário? Todos os dados serão perdidos.')) return;
    setAppData(prev => {
      const filtered = prev.inventories.filter(inv => inv.id !== id);
      return {
        ...prev,
        inventories: filtered,
        activeInventoryId: filtered[0].id
      };
    });
  };

  const addTransaction = useCallback((inventoryId: string, transaction: Omit<Transaction, 'id' | 'timestamp'>) => {
    setAppData(prev => ({
      ...prev,
      inventories: prev.inventories.map(inv => {
        if (inv.id === inventoryId) {
          return {
            ...inv,
            transactions: [
              { ...transaction, id: `tr-${Date.now()}`, timestamp: new Date().toISOString() },
              ...inv.transactions
            ]
          };
        }
        return inv;
      })
    }));
  }, []);

  const updateProductStock = useCallback((inventoryId: string, productName: string, qtyChange: number) => {
    setAppData(prev => ({
      ...prev,
      inventories: prev.inventories.map(inv => {
        if (inv.id === inventoryId) {
          const product = inv.products.find(p => p.name.toLowerCase().includes(productName.toLowerCase()));
          if (!product) return inv;
          
          const newProducts = inv.products.map(p => {
            if (p.id === product.id) {
              return { ...p, quantity: Math.max(0, p.quantity + qtyChange) };
            }
            return p;
          });

          return { ...inv, products: newProducts };
        }
        return inv;
      })
    }));
  }, []);

  const handleAiCommand = async () => {
    if (!chatMessage.trim() || isAiLoading) return;
    
    const userMsg = chatMessage;
    setChatMessage('');
    setChatHistory(prev => [...prev, { role: 'user', content: userMsg }]);
    setIsAiLoading(true);

    try {
      const response = await processInventoryCommand(userMsg, { activeInventoryName: activeInventory.name });
      const aiText = response.text || "Comando processado.";

      if (response.functionCalls) {
        for (const call of response.functionCalls) {
          const args: any = call.args;
          if (call.name === 'add_product') {
            const newProd: Product = {
              id: `p-${Date.now()}`,
              name: args.name,
              category: args.category || 'Geral',
              quantity: args.quantity,
              price: args.price,
              minStock: args.minStock || 5
            };
            setAppData(prev => ({
              ...prev,
              inventories: prev.inventories.map(inv => {
                if (inv.id === prev.activeInventoryId) {
                  const existing = inv.products.find(p => p.name.toLowerCase() === args.name.toLowerCase());
                  if (existing) {
                    return {
                      ...inv,
                      products: inv.products.map(p => p.id === existing.id ? { ...p, quantity: p.quantity + args.quantity } : p)
                    };
                  }
                  return { ...inv, products: [...inv.products, newProd] };
                }
                return inv;
              })
            }));
            addTransaction(activeInventory.id, {
              type: 'purchase',
              productId: newProd.id,
              productName: args.name,
              quantity: args.quantity,
              totalValue: args.price * args.quantity
            });
          } else if (call.name === 'record_sale') {
            const product = activeInventory.products.find(p => p.name.toLowerCase().includes(args.productName.toLowerCase()));
            if (product) {
              updateProductStock(activeInventory.id, args.productName, -args.quantity);
              addTransaction(activeInventory.id, {
                type: 'sale',
                productId: product.id,
                productName: product.name,
                quantity: args.quantity,
                totalValue: product.price * args.quantity
              });
            }
          }
        }
      }

      setChatHistory(prev => [...prev, { role: 'ai', content: aiText }]);
    } catch (error) {
      setChatHistory(prev => [...prev, { role: 'ai', content: "Desculpe, ocorreu um erro ao processar seu pedido. Tente novamente." }]);
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleGenerateImage = async () => {
    if (!imagePrompt.trim() || imageGenModal.loading) return;
    setImageGenModal(prev => ({ ...prev, loading: true }));
    try {
      const imageUrl = await generateProductImage(imagePrompt, imageSize);
      if (imageUrl && imageGenModal.productId) {
        setAppData(prev => ({
          ...prev,
          inventories: prev.inventories.map(inv => ({
            ...inv,
            products: inv.products.map(p => p.id === imageGenModal.productId ? { ...p, imageUrl } : p)
          }))
        }));
        setImageGenModal({ isOpen: false, loading: false });
      } else {
        alert("Falha ao gerar imagem.");
      }
    } catch (err) {
      alert("Erro na geração.");
    } finally {
      setImageGenModal(prev => ({ ...prev, loading: false }));
    }
  };

  // Stats
  const stats = useMemo(() => {
    const totalValue = activeInventory.products.reduce((acc, p) => acc + (p.price * p.quantity), 0);
    const lowStockCount = activeInventory.products.filter(p => p.quantity <= p.minStock).length;
    const monthlySales = activeInventory.transactions
      .filter(t => t.type === 'sale' && new Date(t.timestamp).getMonth() === new Date().getMonth())
      .reduce((acc, t) => acc + t.totalValue, 0);
    
    return { totalValue, lowStockCount, monthlySales };
  }, [activeInventory]);

  const chartData = useMemo(() => {
    return activeInventory.products.slice(0, 5).map(p => ({
      name: p.name,
      stock: p.quantity,
      value: p.price * p.quantity
    }));
  }, [activeInventory]);

  const filteredProducts = activeInventory.products.filter(p => 
    p.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    p.category.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="flex h-screen bg-gray-50 overflow-hidden">
      {/* Sidebar */}
      <aside className="w-64 bg-white border-r flex flex-col shadow-sm z-20">
        <div className="p-6 border-b flex items-center gap-3">
          <div className="bg-blue-600 p-2 rounded-lg">
            <Package className="text-white w-6 h-6" />
          </div>
          <h1 className="font-bold text-xl tracking-tight">SmartInventory</h1>
        </div>
        
        <nav className="flex-1 p-4 space-y-2 overflow-y-auto">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider px-2 mb-2">Visão Geral</p>
          <button 
            onClick={() => setActiveTab('dashboard')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all ${activeTab === 'dashboard' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-100'}`}
          >
            <LayoutDashboard size={20} /> <span className="font-medium">Dashboard</span>
          </button>
          <button 
            onClick={() => setActiveTab('inventory')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all ${activeTab === 'inventory' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-100'}`}
          >
            <Package size={20} /> <span className="font-medium">Produtos</span>
          </button>
          <button 
            onClick={() => setActiveTab('history')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all ${activeTab === 'history' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-100'}`}
          >
            <History size={20} /> <span className="font-medium">Histórico</span>
          </button>

          <div className="pt-6">
            <div className="flex items-center justify-between px-2 mb-2">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Inventários</p>
              <button onClick={handleAddInventory} className="text-blue-600 hover:text-blue-800"><Plus size={16} /></button>
            </div>
            {appData.inventories.map(inv => (
              <div 
                key={inv.id} 
                className={`group flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer mb-1 transition-all ${appData.activeInventoryId === inv.id ? 'bg-gray-100 text-gray-900' : 'text-gray-500 hover:bg-gray-50'}`}
                onClick={() => setAppData(p => ({ ...p, activeInventoryId: inv.id }))}
              >
                <div className="flex items-center gap-3">
                  <FolderOpen size={18} />
                  <span className="text-sm font-medium truncate max-w-[120px]">{inv.name}</span>
                </div>
                {appData.inventories.length > 1 && (
                  <button 
                    onClick={(e) => { e.stopPropagation(); handleDeleteInventory(inv.id); }}
                    className="opacity-0 group-hover:opacity-100 text-red-400 hover:text-red-600 transition-opacity"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </nav>

        <div className="p-4 border-t">
          <div className="bg-gray-50 rounded-xl p-3 flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-bold text-xs">AO</div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold truncate">Administrador</p>
              <p className="text-xs text-gray-500">Angola</p>
            </div>
            <Settings size={18} className="text-gray-400 cursor-pointer" />
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col relative bg-gray-50 overflow-hidden">
        {/* Header */}
        <header className="h-16 bg-white border-b px-8 flex items-center justify-between glass sticky top-0 z-10">
          <div className="flex items-center gap-4">
            <h2 className="text-xl font-bold text-gray-800">{activeInventory.name}</h2>
            <button onClick={handleRenameInventory} className="text-gray-400 hover:text-blue-600 transition-colors">
              <Edit2 size={18} />
            </button>
          </div>
          
          <div className="flex items-center gap-6">
            <div className="relative group">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-blue-500 transition-colors" size={18} />
              <input 
                type="text" 
                placeholder="Procurar produtos..." 
                className="pl-10 pr-4 py-2 bg-gray-100 border-transparent border focus:border-blue-500 focus:bg-white rounded-lg outline-none w-64 transition-all text-sm"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <div className="relative">
              <Bell className="text-gray-500 cursor-pointer hover:text-blue-600" size={20} />
              {stats.lowStockCount > 0 && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-red-500 border-2 border-white rounded-full"></span>}
            </div>
          </div>
        </header>

        {/* Dynamic Content */}
        <div className="flex-1 overflow-y-auto p-8">
          {activeTab === 'dashboard' && (
            <div className="space-y-8 animate-in fade-in duration-500">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
                  <div className="flex justify-between items-start mb-4">
                    <div className="p-3 bg-blue-50 text-blue-600 rounded-xl"><DollarSign size={24} /></div>
                    <span className="text-green-500 text-sm font-medium flex items-center bg-green-50 px-2 py-1 rounded-full"><ArrowUpRight size={14} /> +12%</span>
                  </div>
                  <p className="text-gray-500 text-sm font-medium">Valor Total em Stock</p>
                  <h3 className="text-2xl font-bold mt-1">{stats.totalValue.toLocaleString(LOCALE)} {CURRENCY}</h3>
                </div>
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
                  <div className="flex justify-between items-start mb-4">
                    <div className="p-3 bg-purple-50 text-purple-600 rounded-xl"><TrendingUp size={24} /></div>
                    <span className="text-blue-500 text-sm font-medium flex items-center bg-blue-50 px-2 py-1 rounded-full"><ArrowUpRight size={14} /> +8%</span>
                  </div>
                  <p className="text-gray-500 text-sm font-medium">Faturamento Mensal</p>
                  <h3 className="text-2xl font-bold mt-1">{stats.monthlySales.toLocaleString(LOCALE)} {CURRENCY}</h3>
                </div>
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
                  <div className="flex justify-between items-start mb-4">
                    <div className="p-3 bg-red-50 text-red-600 rounded-xl"><Bell size={24} /></div>
                    <span className="text-red-500 text-sm font-medium flex items-center bg-red-50 px-2 py-1 rounded-full"><ArrowDownRight size={14} /> Alert</span>
                  </div>
                  <p className="text-gray-500 text-sm font-medium">Produtos em Alerta</p>
                  <h3 className="text-2xl font-bold mt-1">{stats.lowStockCount} itens</h3>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
                  <h4 className="font-bold text-gray-800 mb-6">Stock por Produto (Top 5)</h4>
                  <div className="h-[300px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#9ca3af', fontSize: 12}} />
                        <YAxis axisLine={false} tickLine={false} tick={{fill: '#9ca3af', fontSize: 12}} />
                        <Tooltip 
                          contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                        />
                        <Bar dataKey="stock" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
                  <h4 className="font-bold text-gray-800 mb-6">Valor Monetário do Stock</h4>
                  <div className="h-[300px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#9ca3af', fontSize: 12}} />
                        <YAxis axisLine={false} tickLine={false} tick={{fill: '#9ca3af', fontSize: 12}} />
                        <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }} />
                        <Line type="monotone" dataKey="value" stroke="#8b5cf6" strokeWidth={3} dot={{ r: 4, fill: '#8b5cf6' }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'inventory' && (
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-500">
              <div className="p-6 border-b flex items-center justify-between">
                <h4 className="font-bold text-gray-800">Catálogo de Produtos</h4>
                <button 
                  onClick={() => setIsChatOpen(true)}
                  className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
                >
                  <Plus size={18} /> Novo Produto (IA)
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-gray-50 border-b">
                    <tr>
                      <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase">Imagem</th>
                      <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase">Produto</th>
                      <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase">Categoria</th>
                      <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase">Stock</th>
                      <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase">Preço Un.</th>
                      <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase">Valor Total</th>
                      <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredProducts.map(product => (
                      <tr key={product.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-6 py-4">
                          <div className="w-12 h-12 bg-gray-100 rounded-lg overflow-hidden flex items-center justify-center border group relative">
                            {product.imageUrl ? (
                              <img src={product.imageUrl} alt={product.name} className="w-full h-full object-cover" />
                            ) : (
                              <ImageIcon size={20} className="text-gray-400" />
                            )}
                            <button 
                              onClick={() => {
                                setImageGenModal({ isOpen: true, productId: product.id, loading: false });
                                setImagePrompt(product.name);
                              }}
                              className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
                            >
                              <ImageIcon size={16} className="text-white" />
                            </button>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <p className="font-semibold text-gray-900">{product.name}</p>
                          <p className="text-xs text-gray-500">ID: {product.id.slice(0, 8)}</p>
                        </td>
                        <td className="px-6 py-4">
                          <span className="px-2.5 py-1 bg-gray-100 text-gray-600 rounded-full text-xs font-medium uppercase">{product.category}</span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <span className={`font-bold ${product.quantity <= product.minStock ? 'text-red-500' : 'text-gray-900'}`}>{product.quantity}</span>
                            {product.quantity <= product.minStock && <Bell size={12} className="text-red-500 animate-pulse" />}
                          </div>
                        </td>
                        <td className="px-6 py-4 font-medium">{product.price.toLocaleString(LOCALE)} {CURRENCY}</td>
                        <td className="px-6 py-4 font-bold text-blue-600">{(product.price * product.quantity).toLocaleString(LOCALE)} {CURRENCY}</td>
                        <td className="px-6 py-4 text-right">
                          <button className="p-2 text-gray-400 hover:text-blue-600"><Edit2 size={18} /></button>
                          <button 
                            className="p-2 text-gray-400 hover:text-red-600"
                            onClick={() => {
                              if(confirm('Apagar produto?')) {
                                setAppData(prev => ({
                                  ...prev,
                                  inventories: prev.inventories.map(inv => inv.id === prev.activeInventoryId ? { ...inv, products: inv.products.filter(p => p.id !== product.id) } : inv)
                                }));
                              }
                            }}
                          ><Trash2 size={18} /></button>
                        </td>
                      </tr>
                    ))}
                    {filteredProducts.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-6 py-12 text-center text-gray-400 italic">Nenhum produto encontrado. Use o chat IA para adicionar novos produtos!</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'history' && (
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 animate-in fade-in slide-in-from-bottom-4 duration-500 overflow-hidden">
              <div className="p-6 border-b">
                <h4 className="font-bold text-gray-800">Histórico de Movimentações</h4>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-gray-50 border-b">
                    <tr>
                      <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase">Data/Hora</th>
                      <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase">Tipo</th>
                      <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase">Produto</th>
                      <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase text-center">Quant.</th>
                      <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase text-right">Valor Movimentado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {activeInventory.transactions.map(tr => (
                      <tr key={tr.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-6 py-4 text-sm text-gray-500">
                          {new Date(tr.timestamp).toLocaleString(LOCALE)}
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase ${
                            tr.type === 'sale' ? 'bg-green-100 text-green-700' : 
                            tr.type === 'purchase' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-700'
                          }`}>
                            {tr.type === 'sale' ? 'Venda' : tr.type === 'purchase' ? 'Compra' : 'Ajuste'}
                          </span>
                        </td>
                        <td className="px-6 py-4 font-medium text-gray-900">{tr.productName}</td>
                        <td className="px-6 py-4 text-center font-bold">{tr.quantity}</td>
                        <td className={`px-6 py-4 text-right font-bold ${tr.type === 'sale' ? 'text-green-600' : 'text-blue-600'}`}>
                          {tr.type === 'sale' ? '+' : '-'} {tr.totalValue.toLocaleString(LOCALE)} {CURRENCY}
                        </td>
                      </tr>
                    ))}
                    {activeInventory.transactions.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-6 py-12 text-center text-gray-400 italic">Nenhuma transação registrada.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Floating Chat Button */}
        {!isChatOpen && (
          <button 
            onClick={() => setIsChatOpen(true)}
            className="fixed bottom-8 right-8 w-16 h-16 bg-blue-600 text-white rounded-full shadow-2xl flex items-center justify-center hover:scale-110 transition-transform z-30 animate-bounce"
          >
            <MessageSquare size={28} />
          </button>
        )}

        {/* Chat Drawer */}
        <div className={`fixed inset-y-0 right-0 w-96 bg-white shadow-2xl z-40 transform transition-transform duration-300 ease-in-out flex flex-col ${isChatOpen ? 'translate-x-0' : 'translate-x-full'}`}>
          <div className="p-6 border-b flex items-center justify-between bg-blue-600 text-white">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-white/20 rounded-lg"><MessageSquare size={20} /></div>
              <div>
                <h3 className="font-bold">Assistente Smart</h3>
                <p className="text-xs text-blue-100 opacity-80">Online • Kz Edition</p>
              </div>
            </div>
            <button onClick={() => setIsChatOpen(false)} className="hover:bg-white/20 p-1 rounded-full transition-colors"><X size={20} /></button>
          </div>
          
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50">
            {chatHistory.length === 0 && (
              <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm text-sm text-gray-600 text-center">
                <p className="font-bold mb-2">👋 Como posso ajudar?</p>
                <p className="mb-4">Tente comandos como:</p>
                <ul className="space-y-2 text-xs text-left">
                  <li className="p-2 bg-gray-50 rounded cursor-pointer hover:bg-gray-100" onClick={() => setChatMessage("Adicionar 10 Arroz a 1200 Kz")}>"Adicionar 10 Arroz a 1200 Kz"</li>
                  <li className="p-2 bg-gray-50 rounded cursor-pointer hover:bg-gray-100" onClick={() => setChatMessage("Vendi 5 unidades de Feijão")}>"Vendi 5 unidades de Feijão"</li>
                  <li className="p-2 bg-gray-50 rounded cursor-pointer hover:bg-gray-100" onClick={() => setChatMessage("Como eu uso esse app?")}>"Como eu uso esse app?"</li>
                </ul>
              </div>
            )}
            {chatHistory.map((msg, idx) => (
              <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] p-3 rounded-2xl text-sm shadow-sm ${msg.role === 'user' ? 'bg-blue-600 text-white rounded-tr-none' : 'bg-white border text-gray-800 rounded-tl-none'}`}>
                  {msg.content}
                </div>
              </div>
            ))}
            {isAiLoading && (
              <div className="flex justify-start">
                <div className="bg-white border p-3 rounded-2xl rounded-tl-none shadow-sm flex items-center gap-2">
                  <Loader2 className="animate-spin text-blue-600" size={16} />
                  <span className="text-xs text-gray-500 font-medium">Pensando...</span>
                </div>
              </div>
            )}
          </div>

          <div className="p-4 border-t bg-white">
            <div className="flex items-center gap-2 bg-gray-100 rounded-xl px-4 py-2 focus-within:ring-2 focus-within:ring-blue-400 transition-all">
              <input 
                type="text" 
                placeholder="Diga o que deseja fazer..." 
                className="flex-1 bg-transparent outline-none text-sm py-2"
                value={chatMessage}
                onChange={(e) => setChatMessage(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAiCommand()}
              />
              <button 
                onClick={handleAiCommand}
                disabled={!chatMessage.trim() || isAiLoading}
                className="p-2 bg-blue-600 text-white rounded-lg disabled:opacity-50 hover:bg-blue-700 transition-colors"
              >
                <Send size={18} />
              </button>
            </div>
            <p className="text-[10px] text-gray-400 text-center mt-3">Powered by Gemini 3 Flash • Angola Edition</p>
          </div>
        </div>

        {/* Image Generation Modal */}
        {imageGenModal.isOpen && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
              <div className="p-6 border-b bg-blue-600 text-white flex justify-between items-center">
                <h3 className="font-bold">Gerar Imagem do Produto</h3>
                <button onClick={() => setImageGenModal({ isOpen: false, loading: false })}><X size={20} /></button>
              </div>
              <div className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Descrição para IA</label>
                  <textarea 
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none h-24"
                    placeholder="Descreva o produto com detalhes..."
                    value={imagePrompt}
                    onChange={(e) => setImagePrompt(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Qualidade (Tamanho)</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['1K', '2K', '4K'] as ImageSize[]).map(size => (
                      <button 
                        key={size}
                        onClick={() => setImageSize(size)}
                        className={`py-2 rounded-lg border font-bold text-sm transition-all ${imageSize === size ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200 hover:border-blue-400'}`}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                </div>
                <button 
                  onClick={handleGenerateImage}
                  disabled={imageGenModal.loading}
                  className="w-full py-3 bg-blue-600 text-white rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-blue-700 disabled:opacity-50 transition-colors mt-4"
                >
                  {imageGenModal.loading ? <Loader2 className="animate-spin" size={20} /> : <ImageIcon size={20} />}
                  {imageGenModal.loading ? 'Gerando Imagem...' : 'Gerar Foto Profissional'}
                </button>
              </div>
              <div className="px-6 pb-6 text-center">
                <p className="text-[10px] text-gray-400">Usa Gemini 3 Pro Vision para renderizar imagens realistas.</p>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
